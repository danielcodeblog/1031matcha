import 'dotenv/config';
import crypto from 'crypto';
import express, { Express, Request, Response } from 'express';
import { dbService, initDb } from '../db/index.js';
import { PRODUCTS, TEA_SET_COLLECTION_PRODUCT } from '../data/matchaData.js';

export interface PendingOrderRecord {
  reference: string;
  orderNumber: string;
  customerName: string;
  email: string;
  phone: string;
  state: string;
  cityArea: string;
  addressSummary: string;
  shippingLabel: string;
  estimatedArrival: string;
  subtotalNaira: number;
  shippingCostNaira: number;
  totalNaira: number;
  expectedAmountKobo: number;
  items: Array<{ productId: string; name: string; quantity: number; unitPriceNaira: number }>;
  status: 'pending' | 'paid';
  createdAt: number;
}

const NIGERIA_STATES = new Set([
  'Lagos',
  'Abuja (FCT)',
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
]);

const LAGOS_SHIPPING_FEE = 5000;
const OUTSIDE_LAGOS_SHIPPING_FEE = 6500;
const PAYSTACK_API_BASE = 'https://api.paystack.co';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REFERENCE_REGEX = /^[a-zA-Z0-9_-]{6,80}$/;

const pendingOrders = new Map<string, PendingOrderRecord>();

function getPaystackSecretKey(): string {
  return (process.env.PAYSTACK_SECRET_KEY ?? '').trim();
}

function resolveCallbackUrl(req: Request): string {
  const configuredAppUrl = (process.env.APP_URL ?? '').trim();
  if (configuredAppUrl.startsWith('https://') || configuredAppUrl.startsWith('http://')) {
    return configuredAppUrl.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto');
  const protocol = forwardedProto ? forwardedProto.split(',')[0].trim() : req.protocol;
  const host = req.get('x-forwarded-host') || req.get('host');
  if (host) {
    return `${protocol}://${host}`;
  }
  return 'http://localhost:3000';
}

function pruneStaleOrders(): void {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [key, order] of pendingOrders.entries()) {
    if (order.createdAt < cutoff) {
      pendingOrders.delete(key);
    }
  }
}

export function createApiApp(): Express {
  const dbReadyPromise = initDb().catch((err) => {
    console.warn('[Database] Initial background connection failed:', (err as Error).message);
  });

  const app = express();
  app.set('trust proxy', true);
  app.use('/api', async (_req, _res, next) => {
    await dbReadyPromise;
    next();
  });

  // Paystack webhook endpoint must read raw JSON body for HMAC-SHA512 verification
  app.post(
    '/api/paystack/webhook',
    express.raw({ type: 'application/json', limit: '128kb' }),
    async (req: Request, res: Response) => {
      const secretKey = getPaystackSecretKey();
      if (!secretKey) {
        return res.status(503).json({ error: 'Paystack is not configured.' });
      }

      const signatureHeader = req.get('x-paystack-signature') ?? '';
      if (!Buffer.isBuffer(req.body) || !signatureHeader) {
        return res.status(400).json({ error: 'Invalid webhook payload or signature.' });
      }

      const expectedSignature = crypto
        .createHmac('sha512', secretKey)
        .update(req.body)
        .digest('hex');

      const sigBuffer = Buffer.from(signatureHeader, 'utf8');
      const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
      if (
        sigBuffer.length !== expectedBuffer.length ||
        !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
      ) {
        return res.status(401).json({ error: 'Invalid Paystack signature.' });
      }

      try {
        const event = JSON.parse(req.body.toString('utf8')) as {
          event?: string;
          data?: { reference?: string; status?: string; amount?: number; currency?: string };
        };

        if (
          event.event === 'charge.success' &&
          event.data?.status === 'success' &&
          event.data?.currency === 'NGN' &&
          typeof event.data?.reference === 'string'
        ) {
          const reference = event.data.reference;
          const memOrder = pendingOrders.get(reference);
          let dbOrder = null;
          if (!memOrder && dbService.isConfigured()) {
            try {
              dbOrder = await dbService.getOrderByReference(reference);
            } catch {
              // ignore lookup failure and fall back to expected metadata
            }
          }

          const expectedKobo =
            memOrder?.expectedAmountKobo ?? (dbOrder ? Math.round(dbOrder.total * 100) : 0);

          if ((memOrder || dbOrder) && Number(event.data.amount) >= expectedKobo) {
            if (memOrder) {
              memOrder.status = 'paid';
            }
            if (dbService.isConfigured()) {
              try {
                const orderPayload = memOrder
                  ? {
                      orderNumber: memOrder.orderNumber,
                      paymentReference: memOrder.reference,
                      customerName: memOrder.customerName,
                      email: memOrder.email,
                      phone: memOrder.phone,
                      state: memOrder.state,
                      cityArea: memOrder.cityArea,
                      addressSummary: memOrder.addressSummary,
                      shippingLabel: memOrder.shippingLabel,
                      estimatedArrival: memOrder.estimatedArrival,
                      total: memOrder.totalNaira,
                      channel: 'webhook',
                      status: 'paid',
                      createdAt: memOrder.createdAt,
                    }
                  : {
                      orderNumber: dbOrder!.orderNumber,
                      paymentReference: dbOrder!.paymentReference,
                      customerName: dbOrder!.customerName,
                      email: dbOrder!.email,
                      phone: dbOrder!.phone,
                      state: dbOrder!.state,
                      cityArea: dbOrder!.cityArea,
                      addressSummary: dbOrder!.addressSummary,
                      shippingLabel: dbOrder!.shippingLabel,
                      estimatedArrival: dbOrder!.estimatedArrival,
                      total: dbOrder!.total,
                      channel: 'webhook',
                      status: 'paid',
                      createdAt: dbOrder!.createdAt,
                    };

                const itemsPayload = memOrder
                  ? memOrder.items
                  : (dbOrder?.items ?? []).map((it) => ({
                      productId: it.productId,
                      name: it.productName,
                      quantity: it.quantity,
                      unitPriceNaira: it.unitPrice,
                    }));

                await dbService.saveOrder(orderPayload, itemsPayload);
              } catch (dbErr) {
                console.error(
                  '[Paystack Webhook] Failed to persist order to database:',
                  (dbErr as Error).message
                );
              }
            }
          }
        }
      } catch {
        return res.status(400).json({ error: 'Malformed webhook JSON.' });
      }

      return res.status(200).json({ received: true });
    }
  );

  app.use(express.json({ limit: '64kb' }));

  // Database Connection Status & Reconnect Endpoints
  app.get('/api/db/status', (_req: Request, res: Response) => {
    return res.json({
      configured: dbService.isConfigured(),
      connected: dbService.isConnected(),
      provider: dbService.getProviderName(),
      issue: dbService.getConnectionIssue(),
      tables: dbService.getTableStatus(),
    });
  });

  app.post('/api/db/reconnect', async (_req: Request, res: Response) => {
    try {
      await dbService.reconnect();
      return res.json({
        configured: dbService.isConfigured(),
        connected: dbService.isConnected(),
        provider: dbService.getProviderName(),
        issue: dbService.getConnectionIssue(),
        tables: dbService.getTableStatus(),
      });
    } catch {
      return res.status(500).json({ error: 'Failed to reconnect database.' });
    }
  });

  // Orders REST API
  app.get('/api/orders', async (_req: Request, res: Response) => {
    if (!dbService.isConnected()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const orders = await dbService.getAllOrders();
      return res.json(orders);
    } catch (err) {
      return res.status(500).json({ error: (err as Error).message || 'Failed to retrieve orders.' });
    }
  });

  app.patch('/api/orders/:orderNumber', async (req: Request, res: Response) => {
    if (!dbService.isConnected()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const rawOrderNumber = req.params.orderNumber;
      const orderNumber = Array.isArray(rawOrderNumber) ? rawOrderNumber[0] : rawOrderNumber;
      const status = req.body?.status === 'pending' ? 'pending' : 'paid';
      const success = await dbService.updateOrderStatus(orderNumber, status);
      if (!success) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      return res.json({ success, status });
    } catch (err) {
      return res
        .status(500)
        .json({ error: (err as Error).message || 'Failed to update order status.' });
    }
  });

  app.delete('/api/orders/:orderNumber', async (req: Request, res: Response) => {
    if (!dbService.isConnected()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const rawOrderNumber = req.params.orderNumber;
      const orderNumber = Array.isArray(rawOrderNumber) ? rawOrderNumber[0] : rawOrderNumber;
      const success = await dbService.deleteOrder(orderNumber);
      if (!success) {
        return res.status(404).json({ error: 'Order not found.' });
      }
      return res.json({ success });
    } catch (err) {
      return res.status(500).json({ error: (err as Error).message || 'Failed to delete order.' });
    }
  });

  // Products REST API
  app.get('/api/products', async (_req: Request, res: Response) => {
    if (!dbService.isProductsReadable()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const products = await dbService.getAllProducts();
      return res.json(products);
    } catch (err) {
      return res
        .status(500)
        .json({ error: (err as Error).message || 'Failed to retrieve products.' });
    }
  });

  app.post('/api/products', async (req: Request, res: Response) => {
    if (!dbService.isProductsReadable()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const isSafeImageUrl = (raw: string): boolean => {
        if (raw.startsWith('/assets/') || raw.startsWith('/src/assets/')) return true;
        try {
          const parsed = new URL(raw);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
          return false;
        }
      };

      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const price = Math.round(Number(req.body?.price));
      const rawOriginalPrice = req.body?.originalPrice;
      const hasOriginalPrice =
        rawOriginalPrice !== null && rawOriginalPrice !== undefined && rawOriginalPrice !== '';
      const originalPrice = hasOriginalPrice ? Math.round(Number(rawOriginalPrice)) : null;
      const onSale = Boolean(req.body?.onSale);
      const weight = typeof req.body?.weight === 'string' ? req.body.weight.trim() : '';
      const origin = typeof req.body?.origin === 'string' ? req.body.origin.trim() : '';
      const description =
        typeof req.body?.description === 'string' ? req.body.description.trim() : '';
      const image = typeof req.body?.image === 'string' ? req.body.image.trim() : '';
      const rawBackImage = typeof req.body?.backImage === 'string' ? req.body.backImage.trim() : '';

      if (name.length < 2 || name.length > 120) {
        return res.status(400).json({ error: 'Product name must be between 2 and 120 characters.' });
      }
      if (!Number.isInteger(price) || price < 100 || price > 50_000_000) {
        return res.status(400).json({ error: 'Price must be an integer of at least ₦100.' });
      }
      if (
        originalPrice !== null &&
        (!Number.isInteger(originalPrice) || originalPrice <= price || originalPrice > 50_000_000)
      ) {
        return res
          .status(400)
          .json({ error: 'Original price must be greater than the selling price.' });
      }
      if (weight.length < 2 || weight.length > 80) {
        return res.status(400).json({ error: 'Weight or size must be 2 to 80 characters.' });
      }
      if (origin.length < 2 || origin.length > 100) {
        return res.status(400).json({ error: 'Origin must be 2 to 100 characters.' });
      }
      if (description.length < 5 || description.length > 1000) {
        return res
          .status(400)
          .json({ error: 'Description must be between 5 and 1000 characters.' });
      }
      if (!image || !isSafeImageUrl(image)) {
        return res
          .status(400)
          .json({ error: 'Please provide a valid http(s) or store asset image URL.' });
      }
      if (rawBackImage && !isSafeImageUrl(rawBackImage)) {
        return res
          .status(400)
          .json({ error: 'Back image must be a valid http(s) or store asset image URL.' });
      }

      const baseSlug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
      const slug = baseSlug.length >= 2 ? baseSlug : `matcha-product-${Date.now()}`;

      const existingProducts = await dbService.getAllProducts();
      const existingIds = new Set(existingProducts.map((p) => p.id));
      const finalId = existingIds.has(slug)
        ? `${slug}-${crypto.randomBytes(2).toString('hex')}`
        : slug;

      const created = await dbService.createProduct({
        id: finalId,
        name,
        price,
        originalPrice,
        onSale,
        weight,
        origin,
        description,
        image,
        backImage: rawBackImage || null,
      });

      return res.status(201).json({ product: created });
    } catch (err) {
      return res
        .status(500)
        .json({ error: (err as Error).message || 'Failed to create product.' });
    }
  });

  app.patch('/api/products/:id', async (req: Request, res: Response) => {
    if (!dbService.isProductsReadable()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const rawId = req.params.id;
      const id = Array.isArray(rawId) ? rawId[0] : rawId;
      const price = Number(req.body?.price);
      if (!Number.isInteger(price) || price < 100) {
        return res.status(400).json({ error: 'Invalid price value.' });
      }
      const success = await dbService.updateProductPrice(id, price);
      if (!success) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      const product = await dbService.getProductById(id);
      return res.json({ success, product });
    } catch (err) {
      return res
        .status(500)
        .json({ error: (err as Error).message || 'Failed to update product price.' });
    }
  });

  app.delete('/api/products/:id', async (req: Request, res: Response) => {
    if (!dbService.isProductsReadable()) {
      return res.status(503).json({
        error: dbService.getConnectionIssue() || 'Database is not connected.',
      });
    }
    try {
      const rawId = req.params.id;
      const id = typeof rawId === 'string' ? rawId.trim() : '';
      if (!/^[a-zA-Z0-9_-]{2,80}$/.test(id)) {
        return res.status(400).json({ error: 'Invalid product ID.' });
      }
      const success = await dbService.deleteProduct(id);
      if (!success) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.json({ success });
    } catch (err) {
      return res
        .status(500)
        .json({ error: (err as Error).message || 'Failed to delete product.' });
    }
  });

  // Admin Auth API
  app.post('/api/admin/login', async (req: Request, res: Response) => {
    try {
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
      const valid = await dbService.verifyAdminPasscode(passcode);
      if (valid) {
        return res.json({ authenticated: true });
      }
      return res.status(401).json({ authenticated: false, error: 'Incorrect admin passcode.' });
    } catch {
      return res.status(500).json({ error: 'Failed to process admin login.' });
    }
  });

  // Paystack Status
  app.get('/api/paystack/status', (_req: Request, res: Response) => {
    const secretKey = getPaystackSecretKey();
    const mode = !secretKey
      ? 'unconfigured'
      : secretKey.startsWith('sk_live_')
        ? 'live'
        : 'test';
    return res.json({
      configured: Boolean(secretKey),
      mode,
    });
  });

  // Paystack Initialize
  app.post('/api/paystack/initialize', async (req: Request, res: Response) => {
    try {
      const secretKey = getPaystackSecretKey();
      if (!secretKey) {
        return res.status(503).json({
          error:
            'Paystack is not configured yet. Add PAYSTACK_SECRET_KEY in environment variables to enable checkout.',
        });
      }

      const body = req.body as {
        items?: Array<{ productId?: unknown; quantity?: unknown }>;
        customer?: {
          fullName?: unknown;
          email?: unknown;
          phone?: unknown;
          state?: unknown;
          cityArea?: unknown;
          address?: unknown;
        };
      };

      if (!Array.isArray(body?.items) || body.items.length === 0 || body.items.length > 20) {
        return res.status(400).json({ error: 'Your shopping bag is empty or invalid.' });
      }

      const catalogSource = dbService.isProductsReadable()
        ? await dbService.getAllProducts()
        : [...PRODUCTS, TEA_SET_COLLECTION_PRODUCT];
      const liveCatalog = new Map<string, { id: string; name: string; priceNaira: number }>(
        [TEA_SET_COLLECTION_PRODUCT, ...catalogSource].map((p) => [
          p.id,
          { id: p.id, name: p.name, priceNaira: p.price },
        ])
      );

      const normalizedItems: PendingOrderRecord['items'] = [];
      let subtotalNaira = 0;

      for (const entry of body.items) {
        if (typeof entry?.productId !== 'string') {
          return res.status(400).json({ error: 'Invalid product selected.' });
        }
        const catalogItem = liveCatalog.get(entry.productId);
        if (!catalogItem) {
          return res.status(400).json({ error: 'Unknown product in bag.' });
        }
        const quantity = Number(entry.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
          return res.status(400).json({ error: 'Invalid product quantity.' });
        }

        subtotalNaira += catalogItem.priceNaira * quantity;
        normalizedItems.push({
          productId: catalogItem.id,
          name: catalogItem.name,
          quantity,
          unitPriceNaira: catalogItem.priceNaira,
        });
      }

      const fullName =
        typeof body?.customer?.fullName === 'string' ? body.customer.fullName.trim() : '';
      const email =
        typeof body?.customer?.email === 'string' ? body.customer.email.trim().toLowerCase() : '';
      const phone = typeof body?.customer?.phone === 'string' ? body.customer.phone.trim() : '';
      const state = typeof body?.customer?.state === 'string' ? body.customer.state.trim() : '';
      const cityArea =
        typeof body?.customer?.cityArea === 'string' ? body.customer.cityArea.trim() : '';
      const address =
        typeof body?.customer?.address === 'string' ? body.customer.address.trim() : '';

      if (
        fullName.length < 2 ||
        fullName.length > 120 ||
        !EMAIL_REGEX.test(email) ||
        email.length > 160 ||
        phone.length < 6 ||
        phone.length > 30 ||
        !NIGERIA_STATES.has(state) ||
        cityArea.length < 2 ||
        cityArea.length > 100 ||
        address.length < 4 ||
        address.length > 240
      ) {
        return res.status(400).json({
          error: 'Please enter valid Nigerian delivery details and a valid email address.',
        });
      }

      const isLagos = state === 'Lagos';
      const shippingCostNaira = isLagos ? LAGOS_SHIPPING_FEE : OUTSIDE_LAGOS_SHIPPING_FEE;
      const shippingLabel = isLagos
        ? 'Lagos Delivery (Everywhere in Lagos)'
        : `${state} Delivery (Outside Lagos)`;
      const estimatedArrival = isLagos ? 'Same day before 3:00 PM' : '1 to 2 business days';
      const totalNaira = subtotalNaira + shippingCostNaira;
      const expectedAmountKobo = Math.round(totalNaira * 100);

      const suffix = crypto.randomBytes(5).toString('hex').toUpperCase();
      const orderNumber = `1031-${suffix.slice(0, 6)}`;
      const reference = `1031-${Date.now()}-${suffix}`;
      const addressSummary = `${address}, ${cityArea}, ${state}, Nigeria`;

      const callbackUrl = resolveCallbackUrl(req);

      const paystackResponse = await fetch(`${PAYSTACK_API_BASE}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          amount: expectedAmountKobo,
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          channels: ['card', 'bank', 'ussd', 'bank_transfer'],
          metadata: {
            orderNumber,
            customerName: fullName,
            phone,
            state,
            cityArea,
            addressSummary,
            shippingLabel,
            estimatedArrival,
            subtotalNaira,
            shippingCostNaira,
            expectedTotalNaira: totalNaira,
            expectedAmountKobo,
            items: normalizedItems,
          },
        }),
      });

      const paystackPayload = (await paystackResponse.json()) as {
        status?: boolean;
        message?: string;
        data?: {
          authorization_url?: string;
          access_code?: string;
          reference?: string;
        };
      };

      if (
        !paystackResponse.ok ||
        !paystackPayload.status ||
        !paystackPayload.data?.access_code ||
        !paystackPayload.data?.reference
      ) {
        return res.status(502).json({
          error: paystackPayload.message || 'Unable to initialize Paystack transaction.',
        });
      }

      const now = Date.now();
      pruneStaleOrders();
      pendingOrders.set(paystackPayload.data.reference, {
        reference: paystackPayload.data.reference,
        orderNumber,
        customerName: fullName,
        email,
        phone,
        state,
        cityArea,
        addressSummary,
        shippingLabel,
        estimatedArrival,
        subtotalNaira,
        shippingCostNaira,
        totalNaira,
        expectedAmountKobo,
        items: normalizedItems,
        status: 'pending',
        createdAt: now,
      });

      try {
        await dbService.createOrderWithItems(
          {
            orderNumber,
            paymentReference: paystackPayload.data.reference,
            customerName: fullName,
            email,
            phone,
            state,
            cityArea,
            addressSummary,
            shippingLabel,
            estimatedArrival,
            total: totalNaira,
            channel: 'paystack',
            status: 'pending',
            createdAt: now,
          },
          normalizedItems
        );
      } catch (dbErr) {
        const dbMessage = (dbErr as Error).message || 'Database write failed.';
        console.error('[Paystack Initialize] Failed to save pending order/items to DB:', dbMessage);
        return res.status(503).json({
          error: `Unable to save order and order items to database: ${dbMessage}`,
        });
      }

      return res.json({
        accessCode: paystackPayload.data.access_code,
        authorizationUrl: paystackPayload.data.authorization_url,
        reference: paystackPayload.data.reference,
        orderNumber,
        savedToDatabase: true,
      });
    } catch (err) {
      console.error('[Paystack Initialize] Unexpected error:', (err as Error).message);
      return res.status(500).json({ error: 'Unable to start Paystack checkout right now.' });
    }
  });

  // Paystack Verify
  app.get('/api/paystack/verify/:reference', async (req: Request, res: Response) => {
    try {
      const secretKey = getPaystackSecretKey();
      if (!secretKey) {
        return res.status(503).json({
          error: 'Paystack is not configured on the server.',
        });
      }

      const rawRef = Array.isArray(req.params.reference)
        ? req.params.reference[0]
        : req.params.reference;
      const reference = typeof rawRef === 'string' ? rawRef.trim() : '';

      if (!REFERENCE_REGEX.test(reference)) {
        return res.status(400).json({ error: 'Invalid payment reference.' });
      }

      const verifyRes = await fetch(
        `${PAYSTACK_API_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${secretKey}`,
          },
        }
      );

      const verifyPayload = (await verifyRes.json()) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          reference?: string;
          amount?: number;
          currency?: string;
          channel?: string;
          paid_at?: string;
          customer?: { email?: string };
          metadata?: {
            orderNumber?: string;
            customerName?: string;
            phone?: string;
            state?: string;
            cityArea?: string;
            addressSummary?: string;
            shippingLabel?: string;
            estimatedArrival?: string;
            expectedAmountKobo?: number;
            expectedTotalNaira?: number;
            items?: Array<{ productId: string; name: string; quantity: number; unitPriceNaira: number }>;
          };
        };
      };

      if (!verifyRes.ok || !verifyPayload.status || !verifyPayload.data) {
        return res.status(502).json({
          error: verifyPayload.message || 'Unable to verify transaction with Paystack.',
        });
      }

      const tx = verifyPayload.data;
      if (tx.status !== 'success' || tx.currency !== 'NGN') {
        return res.status(402).json({
          verified: false,
          status: tx.status ?? 'failed',
          error: 'Payment has not been completed.',
        });
      }

      const pendingOrder = pendingOrders.get(reference);
      let storedOrder = null;
      if (!pendingOrder && dbService.isConfigured()) {
        try {
          storedOrder = await dbService.getOrderByReference(reference);
        } catch {
          // ignore lookup failure and fall back to Paystack metadata
        }
      }

      const expectedAmountKobo =
        pendingOrder?.expectedAmountKobo ??
        (storedOrder ? Math.round(storedOrder.total * 100) : Number(tx.metadata?.expectedAmountKobo ?? 0));

      if (expectedAmountKobo > 0 && Number(tx.amount) < expectedAmountKobo) {
        return res.status(400).json({
          verified: false,
          error: 'Verified amount does not match the order total.',
        });
      }

      if (pendingOrder) {
        pendingOrder.status = 'paid';
      }

      const paidAmountNaira = Math.round(Number(tx.amount ?? 0) / 100);
      const orderNumber =
        pendingOrder?.orderNumber ??
        storedOrder?.orderNumber ??
        tx.metadata?.orderNumber ??
        reference.slice(0, 12);
      const customerName =
        pendingOrder?.customerName ??
        storedOrder?.customerName ??
        tx.metadata?.customerName ??
        'Valued Customer';
      const email =
        pendingOrder?.email ?? storedOrder?.email ?? tx.customer?.email ?? '';
      const phone =
        pendingOrder?.phone ?? storedOrder?.phone ?? tx.metadata?.phone ?? '';
      const state =
        pendingOrder?.state ?? storedOrder?.state ?? tx.metadata?.state ?? 'Nigeria';
      const cityArea =
        pendingOrder?.cityArea ?? storedOrder?.cityArea ?? tx.metadata?.cityArea ?? '';
      const addressSummary =
        pendingOrder?.addressSummary ??
        storedOrder?.addressSummary ??
        tx.metadata?.addressSummary ??
        'Nigeria';
      const shippingLabel =
        pendingOrder?.shippingLabel ??
        storedOrder?.shippingLabel ??
        tx.metadata?.shippingLabel ??
        'Nigeria Delivery';
      const estimatedArrival =
        pendingOrder?.estimatedArrival ??
        storedOrder?.estimatedArrival ??
        tx.metadata?.estimatedArrival ??
        '1 to 2 business days';
      const total = pendingOrder?.totalNaira ?? storedOrder?.total ?? paidAmountNaira;
      const channel = tx.channel ?? 'online';
      const items =
        pendingOrder?.items ??
        (storedOrder?.items && storedOrder.items.length > 0
          ? storedOrder.items.map((it) => ({
              productId: it.productId,
              name: it.productName,
              quantity: it.quantity,
              unitPriceNaira: it.unitPrice,
            }))
          : tx.metadata?.items ?? []);

      // Persist verified paid order and order_items to database
      let savedToDatabase = false;
      let databaseError: string | undefined;
      if (dbService.isConfigured()) {
        try {
          await dbService.saveOrder(
            {
              orderNumber,
              paymentReference: tx.reference ?? reference,
              customerName,
              email,
              phone,
              state,
              cityArea,
              addressSummary,
              shippingLabel,
              estimatedArrival,
              total,
              channel,
              status: 'paid',
              createdAt: pendingOrder?.createdAt ?? storedOrder?.createdAt ?? Date.now(),
            },
            items
          );
          savedToDatabase = true;
        } catch (dbErr) {
          databaseError = (dbErr as Error).message || 'Failed to save order to database.';
          console.error('[Paystack Verify] Failed to save order to database:', databaseError);
        }
      }

      return res.json({
        verified: true,
        savedToDatabase,
        databaseError,
        reference: tx.reference ?? reference,
        orderNumber,
        customerName,
        email,
        addressSummary,
        shippingLabel,
        estimatedArrival,
        total,
        channel,
        items,
      });
    } catch (err) {
      console.error('[Paystack Verify] Unexpected error:', (err as Error).message);
      return res.status(500).json({ error: 'Failed to verify Paystack transaction.' });
    }
  });

  app.use('/api', (req: Request, res: Response) => {
    return res.status(404).json({
      error: `API route not found: ${req.method} ${req.originalUrl || req.url}`,
    });
  });

  return app;
}
