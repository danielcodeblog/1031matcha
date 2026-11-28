import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { asc, eq, desc } from 'drizzle-orm';
import {
  productsTable,
  ordersTable,
  orderItemsTable,
  adminUsersTable,
} from './schema.js';
import { PRODUCTS, STRAWBERRY_POUCH_FRONT } from '../data/matchaData.js';

export interface DbOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface DbOrder {
  id?: number;
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  email: string;
  phone?: string | null;
  state: string;
  cityArea: string;
  addressSummary: string;
  shippingLabel: string;
  estimatedArrival: string;
  total: number;
  channel: string;
  status: string;
  createdAt: number;
  items?: DbOrderItem[];
}

export interface DbProduct {
  id: string;
  name: string;
  price: number;
  originalPrice?: number | null;
  onSale: boolean;
  weight: string;
  origin: string;
  description: string;
  image: string;
  backImage?: string | null;
}

const INITIAL_PRODUCTS_SEED: DbProduct[] = PRODUCTS.map((p) => ({
  id: p.id,
  name: p.name,
  price: p.price,
  originalPrice: p.originalPrice ?? null,
  onSale: p.onSale ?? false,
  weight: p.weight,
  origin: p.origin,
  description: p.description,
  image: p.image,
  backImage: p.backImage ?? null,
}));

let dbClient: ReturnType<typeof drizzle> | null = null;
let supabaseClient: SupabaseClient | null = null;
let isInitialized = false;
let lastConnectionError: string | null = null;
let tableStatus = {
  products: false,
  orders: false,
  orderItems: false,
};

function getDatabaseUrl(): string {
  return (process.env.DATABASE_URL || '').trim();
}

function isPostgresConnectionString(url: string): boolean {
  return url.startsWith('postgres://') || url.startsWith('postgresql://');
}

function getSupabaseConfig(): { url: string; key: string } {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  return { url, key };
}

function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseConfig();
  return (
    url.startsWith('https://') &&
    !url.includes('placeholder.supabase.co') &&
    key.length > 20 &&
    !key.includes('placeholder')
  );
}

function getOrCreateSupabaseClient(): SupabaseClient | null {
  if (supabaseClient) return supabaseClient;
  if (!isSupabaseConfigured()) return null;
  const { url, key } = getSupabaseConfig();
  supabaseClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseClient;
}

function requireDatabaseConnection(): void {
  if (!dbClient && !supabaseClient) {
    throw new Error(
      lastConnectionError ||
        'Database is not connected. Configure valid PostgreSQL or Supabase credentials.'
    );
  }
}

export async function initDb(forceRetry = false) {
  if (isInitialized && !forceRetry) return;
  if (forceRetry) {
    dbClient = null;
    supabaseClient = null;
    isInitialized = false;
    lastConnectionError = null;
    tableStatus = { products: false, orders: false, orderItems: false };
  }

  const databaseUrl = getDatabaseUrl();
  if (databaseUrl && isPostgresConnectionString(databaseUrl)) {
    try {
      const client = postgres(databaseUrl, {
        max: 10,
        idle_timeout: 20,
        connect_timeout: 10,
        ssl:
          databaseUrl.includes('supabase') || databaseUrl.includes('sslmode=require')
            ? 'require'
            : undefined,
      });
      dbClient = drizzle(client);

      await client`
        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          price INTEGER NOT NULL,
          original_price INTEGER,
          on_sale BOOLEAN DEFAULT FALSE,
          weight TEXT NOT NULL,
          origin TEXT NOT NULL,
          description TEXT NOT NULL,
          image TEXT NOT NULL,
          back_image TEXT,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
      `;

      await client`
        CREATE TABLE IF NOT EXISTS orders (
          id SERIAL PRIMARY KEY,
          order_number TEXT NOT NULL UNIQUE,
          payment_reference TEXT NOT NULL UNIQUE,
          customer_name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT,
          state TEXT NOT NULL,
          city_area TEXT NOT NULL,
          address_summary TEXT NOT NULL,
          shipping_label TEXT NOT NULL,
          estimated_arrival TEXT NOT NULL,
          total INTEGER NOT NULL,
          channel TEXT NOT NULL,
          status TEXT DEFAULT 'paid' NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
      `;

      await client`
        CREATE TABLE IF NOT EXISTS order_items (
          id SERIAL PRIMARY KEY,
          order_number TEXT NOT NULL,
          product_id TEXT NOT NULL,
          product_name TEXT NOT NULL,
          quantity INTEGER NOT NULL,
          unit_price INTEGER NOT NULL
        );
      `;

      await client`
        CREATE TABLE IF NOT EXISTS admin_users (
          id SERIAL PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL
        );
      `;

      const existingProducts = await dbClient.select({ id: productsTable.id }).from(productsTable);
      if (existingProducts.length === 0) {
        for (const p of INITIAL_PRODUCTS_SEED) {
          await dbClient
            .insert(productsTable)
            .values({
              id: p.id,
              name: p.name,
              price: p.price,
              originalPrice: p.originalPrice ?? null,
              onSale: p.onSale,
              weight: p.weight,
              origin: p.origin,
              description: p.description,
              image: p.image,
              backImage: p.backImage ?? null,
            })
            .onConflictDoNothing();
        }
      } else {
        await dbClient
          .update(productsTable)
          .set({ image: STRAWBERRY_POUCH_FRONT })
          .where(eq(productsTable.id, 'strawberry-matcha-latte'));
      }

      tableStatus = { products: true, orders: true, orderItems: true };
      isInitialized = true;
      lastConnectionError = null;
      console.log('[Database] Connected to PostgreSQL via Drizzle.');
      return;
    } catch (err) {
      lastConnectionError = (err as Error).message;
      console.warn('[Database] PostgreSQL connection failed:', lastConnectionError);
      dbClient = null;
    }
  } else if (databaseUrl) {
    lastConnectionError = 'DATABASE_URL is not a postgres:// connection string.';
    console.warn('[Database]', lastConnectionError);
  }

  if (isSupabaseConfigured()) {
    try {
      const client = getOrCreateSupabaseClient()!;

      const [productsProbe, ordersProbe, orderItemsProbe] = await Promise.all([
        client.from('products').select('id').limit(50),
        client.from('orders').select('order_number').limit(1),
        client.from('order_items').select('id').limit(1),
      ]);

      tableStatus = {
        products: !productsProbe.error,
        orders: !ordersProbe.error,
        orderItems: !orderItemsProbe.error,
      };

      if (tableStatus.products) {
        await client
          .from('products')
          .update({ image: STRAWBERRY_POUCH_FRONT })
          .eq('id', 'strawberry-matcha-latte');

        const existingIds = new Set(
          ((productsProbe.data ?? []) as Array<{ id?: string }>).map((p) => String(p.id ?? ''))
        );
        if (existingIds.has('tea-set-collection')) {
          await client.from('products').delete().eq('id', 'tea-set-collection');
          existingIds.delete('tea-set-collection');
        }
        const missingRows = INITIAL_PRODUCTS_SEED.filter((p) => !existingIds.has(p.id)).map((p) => ({
          id: p.id,
          name: p.name,
          price: p.price,
          original_price: p.originalPrice ?? null,
          on_sale: p.onSale,
          weight: p.weight,
          origin: p.origin,
          description: p.description,
          image: p.image,
          back_image: p.backImage ?? null,
        }));
        if (missingRows.length > 0) {
          const { error: insertErr } = await client.from('products').insert(missingRows);
          if (insertErr) {
            console.info('[Database] Unable to seed missing products in Supabase:', insertErr.message);
          }
        }
      }

      if (tableStatus.products || tableStatus.orders || tableStatus.orderItems) {
        lastConnectionError = null;
        isInitialized = true;
        console.log('[Database] Connected to Supabase via HTTPS API.', tableStatus);
        return;
      }

      const firstError =
        ordersProbe.error?.message ||
        orderItemsProbe.error?.message ||
        productsProbe.error?.message ||
        'Permission denied for Supabase tables.';
      lastConnectionError = firstError;
      console.info(
        '[Database] Supabase awaiting permissions or SUPABASE_SERVICE_ROLE_KEY:',
        firstError
      );
    } catch (err) {
      lastConnectionError = (err as Error).message;
      console.info('[Database] Unable to initialize Supabase HTTPS client:', lastConnectionError);
      supabaseClient = null;
    }
  } else if (!lastConnectionError) {
    lastConnectionError = 'No database credentials configured.';
  }

  isInitialized = true;
}

function mapSupabaseProduct(row: Record<string, unknown>): DbProduct {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    price: Number(row.price ?? 0),
    originalPrice: row.original_price != null ? Number(row.original_price) : null,
    onSale: Boolean(row.on_sale),
    weight: String(row.weight ?? ''),
    origin: String(row.origin ?? ''),
    description: String(row.description ?? ''),
    image: String(row.image ?? ''),
    backImage: row.back_image != null ? String(row.back_image) : null,
  };
}

function mapSupabaseOrder(
  row: Record<string, unknown>,
  itemsByOrder: Map<string, DbOrderItem[]>
): DbOrder {
  const orderNumber = String(row.order_number ?? '');
  return {
    id: row.id != null ? Number(row.id) : undefined,
    orderNumber,
    paymentReference: String(row.payment_reference ?? ''),
    customerName: String(row.customer_name ?? ''),
    email: String(row.email ?? ''),
    phone: row.phone != null ? String(row.phone) : null,
    state: String(row.state ?? ''),
    cityArea: String(row.city_area ?? ''),
    addressSummary: String(row.address_summary ?? ''),
    shippingLabel: String(row.shipping_label ?? ''),
    estimatedArrival: String(row.estimated_arrival ?? ''),
    total: Number(row.total ?? 0),
    channel: String(row.channel ?? ''),
    status: String(row.status ?? 'paid'),
    createdAt: row.created_at ? new Date(String(row.created_at)).getTime() : Date.now(),
    items: itemsByOrder.get(orderNumber) ?? [],
  };
}

export const dbService = {
  isConfigured(): boolean {
    return isPostgresConnectionString(getDatabaseUrl()) || isSupabaseConfigured();
  },

  isConnected(): boolean {
    return Boolean(
      dbClient ||
        (supabaseClient && (tableStatus.products || tableStatus.orders || tableStatus.orderItems))
    );
  },

  isProductsReadable(): boolean {
    return Boolean(dbClient || tableStatus.products);
  },

  getTableStatus(): { products: boolean; orders: boolean; orderItems: boolean } {
    return { ...tableStatus };
  },

  getProviderName(): string {
    if (dbClient) return 'PostgreSQL (Drizzle)';
    if (this.isConnected()) return 'Supabase (HTTPS)';
    return 'Disconnected';
  },

  getConnectionIssue(): string | null {
    return lastConnectionError;
  },

  async reconnect(): Promise<boolean> {
    await initDb(true);
    return this.isConnected();
  },

  async getAllOrders(): Promise<DbOrder[]> {
    requireDatabaseConnection();

    if (dbClient) {
      const [rows, itemRows] = await Promise.all([
        dbClient.select().from(ordersTable).orderBy(desc(ordersTable.createdAt)),
        dbClient.select().from(orderItemsTable),
      ]);

      const itemsByOrder = new Map<string, DbOrderItem[]>();
      for (const item of itemRows) {
        const list = itemsByOrder.get(item.orderNumber) ?? [];
        list.push({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        });
        itemsByOrder.set(item.orderNumber, list);
      }

      return rows.map((r) => ({
        id: r.id,
        orderNumber: r.orderNumber,
        paymentReference: r.paymentReference,
        customerName: r.customerName,
        email: r.email,
        phone: r.phone,
        state: r.state,
        cityArea: r.cityArea,
        addressSummary: r.addressSummary,
        shippingLabel: r.shippingLabel,
        estimatedArrival: r.estimatedArrival,
        total: r.total,
        channel: r.channel,
        status: r.status,
        createdAt: r.createdAt ? new Date(r.createdAt).getTime() : Date.now(),
        items: itemsByOrder.get(r.orderNumber) ?? [],
      }));
    }

    const [{ data: orderRows, error: orderErr }, { data: itemRows, error: itemErr }] =
      await Promise.all([
        supabaseClient!.from('orders').select('*').order('created_at', { ascending: false }),
        supabaseClient!.from('order_items').select('*'),
      ]);

    if (orderErr) {
      throw new Error(orderErr.message);
    }

    const itemsByOrder = new Map<string, DbOrderItem[]>();
    if (!itemErr && Array.isArray(itemRows)) {
      for (const item of itemRows as Record<string, unknown>[]) {
        const orderNo = String(item.order_number ?? '');
        const list = itemsByOrder.get(orderNo) ?? [];
        list.push({
          productId: String(item.product_id ?? ''),
          productName: String(item.product_name ?? ''),
          quantity: Number(item.quantity ?? 0),
          unitPrice: Number(item.unit_price ?? 0),
        });
        itemsByOrder.set(orderNo, list);
      }
    }

    return ((orderRows ?? []) as Record<string, unknown>[]).map((r) =>
      mapSupabaseOrder(r, itemsByOrder)
    );
  },

  async getOrderByReference(paymentReference: string): Promise<DbOrder | null> {
    const client = dbClient ? null : getOrCreateSupabaseClient();
    if (!dbClient && !client) return null;

    if (dbClient) {
      const [orderRow] = await dbClient
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.paymentReference, paymentReference))
        .limit(1);
      if (!orderRow) return null;

      const itemRows = await dbClient
        .select()
        .from(orderItemsTable)
        .where(eq(orderItemsTable.orderNumber, orderRow.orderNumber));

      return {
        id: orderRow.id,
        orderNumber: orderRow.orderNumber,
        paymentReference: orderRow.paymentReference,
        customerName: orderRow.customerName,
        email: orderRow.email,
        phone: orderRow.phone,
        state: orderRow.state,
        cityArea: orderRow.cityArea,
        addressSummary: orderRow.addressSummary,
        shippingLabel: orderRow.shippingLabel,
        estimatedArrival: orderRow.estimatedArrival,
        total: orderRow.total,
        channel: orderRow.channel,
        status: orderRow.status,
        createdAt: orderRow.createdAt ? new Date(orderRow.createdAt).getTime() : Date.now(),
        items: itemRows.map((item) => ({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
      };
    }

    const { data: orderRows, error: orderErr } = await client!
      .from('orders')
      .select('*')
      .eq('payment_reference', paymentReference)
      .limit(1);

    if (orderErr || !Array.isArray(orderRows) || orderRows.length === 0) {
      return null;
    }

    const row = orderRows[0] as Record<string, unknown>;
    const orderNumber = String(row.order_number ?? '');
    const { data: itemRows } = await client!
      .from('order_items')
      .select('*')
      .eq('order_number', orderNumber);

    const itemsByOrder = new Map<string, DbOrderItem[]>();
    if (Array.isArray(itemRows)) {
      itemsByOrder.set(
        orderNumber,
        (itemRows as Record<string, unknown>[]).map((item) => ({
          productId: String(item.product_id ?? ''),
          productName: String(item.product_name ?? ''),
          quantity: Number(item.quantity ?? 0),
          unitPrice: Number(item.unit_price ?? 0),
        }))
      );
    }

    return mapSupabaseOrder(row, itemsByOrder);
  },

  async createOrderWithItems(
    order: Omit<DbOrder, 'id'>,
    items: Array<{ productId: string; name: string; quantity: number; unitPriceNaira: number }>
  ): Promise<DbOrder> {
    if (!dbClient && !getOrCreateSupabaseClient()) {
      requireDatabaseConnection();
    }

    if (dbClient) {
      await dbClient.transaction(async (tx) => {
        await tx
          .insert(ordersTable)
          .values({
            orderNumber: order.orderNumber,
            paymentReference: order.paymentReference,
            customerName: order.customerName,
            email: order.email,
            phone: order.phone ?? null,
            state: order.state,
            cityArea: order.cityArea,
            addressSummary: order.addressSummary,
            shippingLabel: order.shippingLabel,
            estimatedArrival: order.estimatedArrival,
            total: order.total,
            channel: order.channel,
            status: order.status,
          })
          .onConflictDoNothing({ target: ordersTable.orderNumber });

        if (items.length > 0) {
          const existingItems = await tx
            .select({ id: orderItemsTable.id })
            .from(orderItemsTable)
            .where(eq(orderItemsTable.orderNumber, order.orderNumber))
            .limit(1);

          if (existingItems.length === 0) {
            await tx.insert(orderItemsTable).values(
              items.map((it) => ({
                orderNumber: order.orderNumber,
                productId: it.productId,
                productName: it.name,
                quantity: it.quantity,
                unitPrice: it.unitPriceNaira,
              }))
            );
          }
        }
      });
    } else {
      const client = getOrCreateSupabaseClient()!;
      const { error: orderErr } = await client.from('orders').insert({
        order_number: order.orderNumber,
        payment_reference: order.paymentReference,
        customer_name: order.customerName,
        email: order.email,
        phone: order.phone ?? null,
        state: order.state,
        city_area: order.cityArea,
        address_summary: order.addressSummary,
        shipping_label: order.shippingLabel,
        estimated_arrival: order.estimatedArrival,
        total: order.total,
        channel: order.channel,
        status: order.status,
      });

      if (orderErr) {
        if (orderErr.code === '23505') {
          return this.saveOrder(order, items);
        }
        throw new Error(orderErr.message);
      }

      if (items.length > 0) {
        const { error: itemsErr } = await client.from('order_items').insert(
          items.map((it) => ({
            order_number: order.orderNumber,
            product_id: it.productId,
            product_name: it.name,
            quantity: it.quantity,
            unit_price: it.unitPriceNaira,
          }))
        );
        if (itemsErr) {
          throw new Error(itemsErr.message);
        }
      }

      tableStatus.orders = true;
      tableStatus.orderItems = true;
      lastConnectionError = null;
    }

    return {
      ...order,
      items: items.map((it) => ({
        productId: it.productId,
        productName: it.name,
        quantity: it.quantity,
        unitPrice: it.unitPriceNaira,
      })),
    };
  },

  async saveOrder(
    order: Omit<DbOrder, 'id'>,
    items: Array<{ productId: string; name: string; quantity: number; unitPriceNaira: number }>
  ): Promise<DbOrder> {
    if (!dbClient && !getOrCreateSupabaseClient()) {
      requireDatabaseConnection();
    }

    if (dbClient) {
      await dbClient.transaction(async (tx) => {
        await tx
          .insert(ordersTable)
          .values({
            orderNumber: order.orderNumber,
            paymentReference: order.paymentReference,
            customerName: order.customerName,
            email: order.email,
            phone: order.phone ?? null,
            state: order.state,
            cityArea: order.cityArea,
            addressSummary: order.addressSummary,
            shippingLabel: order.shippingLabel,
            estimatedArrival: order.estimatedArrival,
            total: order.total,
            channel: order.channel,
            status: order.status,
          })
          .onConflictDoUpdate({
            target: ordersTable.orderNumber,
            set: {
              status: order.status,
              total: order.total,
              channel: order.channel,
            },
          });

        if (items && items.length > 0) {
          const existingItems = await tx
            .select({ id: orderItemsTable.id })
            .from(orderItemsTable)
            .where(eq(orderItemsTable.orderNumber, order.orderNumber))
            .limit(1);

          if (existingItems.length === 0) {
            await tx.insert(orderItemsTable).values(
              items.map((it) => ({
                orderNumber: order.orderNumber,
                productId: it.productId,
                productName: it.name,
                quantity: it.quantity,
                unitPrice: it.unitPriceNaira,
              }))
            );
          }
        }
      });
    } else {
      const client = getOrCreateSupabaseClient()!;
      const { data: existingOrder, error: lookupErr } = await client
        .from('orders')
        .select('order_number')
        .eq('order_number', order.orderNumber)
        .limit(1);

      if (!lookupErr && Array.isArray(existingOrder) && existingOrder.length > 0) {
        const { error: updateErr } = await client
          .from('orders')
          .update({
            status: order.status,
            total: order.total,
            channel: order.channel,
          })
          .eq('order_number', order.orderNumber);
        if (updateErr) {
          throw new Error(updateErr.message);
        }
      } else {
        const { error: orderErr } = await client.from('orders').upsert(
          {
            order_number: order.orderNumber,
            payment_reference: order.paymentReference,
            customer_name: order.customerName,
            email: order.email,
            phone: order.phone ?? null,
            state: order.state,
            city_area: order.cityArea,
            address_summary: order.addressSummary,
            shipping_label: order.shippingLabel,
            estimated_arrival: order.estimatedArrival,
            total: order.total,
            channel: order.channel,
            status: order.status,
          },
          { onConflict: 'order_number' }
        );
        if (orderErr) {
          throw new Error(orderErr.message);
        }
      }

      if (items && items.length > 0) {
        const { data: existingItems } = await client
          .from('order_items')
          .select('id')
          .eq('order_number', order.orderNumber)
          .limit(1);

        if (!Array.isArray(existingItems) || existingItems.length === 0) {
          const { error: itemsErr } = await client.from('order_items').insert(
            items.map((it) => ({
              order_number: order.orderNumber,
              product_id: it.productId,
              product_name: it.name,
              quantity: it.quantity,
              unit_price: it.unitPriceNaira,
            }))
          );
          if (itemsErr) {
            throw new Error(itemsErr.message);
          }
        }
      }

      tableStatus.orders = true;
      tableStatus.orderItems = true;
      lastConnectionError = null;
    }

    return {
      ...order,
      items: items.map((it) => ({
        productId: it.productId,
        productName: it.name,
        quantity: it.quantity,
        unitPrice: it.unitPriceNaira,
      })),
    };
  },

  async updateOrderStatus(orderNumber: string, status: string): Promise<boolean> {
    requireDatabaseConnection();

    if (dbClient) {
      const res = await dbClient
        .update(ordersTable)
        .set({ status })
        .where(eq(ordersTable.orderNumber, orderNumber))
        .returning({ orderNumber: ordersTable.orderNumber });
      return res.length > 0;
    }

    const { data, error } = await supabaseClient!
      .from('orders')
      .update({ status })
      .eq('order_number', orderNumber)
      .select('order_number');
    if (error) {
      throw new Error(error.message);
    }
    return Array.isArray(data) && data.length > 0;
  },

  async deleteOrder(orderNumber: string): Promise<boolean> {
    requireDatabaseConnection();

    if (dbClient) {
      return await dbClient.transaction(async (tx) => {
        await tx
          .delete(orderItemsTable)
          .where(eq(orderItemsTable.orderNumber, orderNumber));
        const res = await tx
          .delete(ordersTable)
          .where(eq(ordersTable.orderNumber, orderNumber))
          .returning({ orderNumber: ordersTable.orderNumber });
        return res.length > 0;
      });
    }

    const { error: itemsErr } = await supabaseClient!
      .from('order_items')
      .delete()
      .eq('order_number', orderNumber);
    if (itemsErr) {
      throw new Error(itemsErr.message);
    }

    const { data, error } = await supabaseClient!
      .from('orders')
      .delete()
      .eq('order_number', orderNumber)
      .select('order_number');
    if (error) {
      throw new Error(error.message);
    }
    return Array.isArray(data) && data.length > 0;
  },

  async getAllProducts(): Promise<DbProduct[]> {
    requireDatabaseConnection();

    if (dbClient) {
      const rows = await dbClient
        .select()
        .from(productsTable)
        .orderBy(asc(productsTable.createdAt));
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        price: r.price,
        originalPrice: r.originalPrice,
        onSale: Boolean(r.onSale),
        weight: r.weight,
        origin: r.origin,
        description: r.description,
        image: r.image,
        backImage: r.backImage,
      }));
    }

    const { data, error } = await supabaseClient!
      .from('products')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) {
      throw new Error(error.message);
    }
    return ((data ?? []) as Record<string, unknown>[]).map(mapSupabaseProduct);
  },

  async getProductById(id: string): Promise<DbProduct | null> {
    const all = await this.getAllProducts();
    return all.find((p) => p.id === id) ?? null;
  },

  async createProduct(product: DbProduct): Promise<DbProduct> {
    requireDatabaseConnection();

    if (dbClient) {
      const [inserted] = await dbClient
        .insert(productsTable)
        .values({
          id: product.id,
          name: product.name,
          price: product.price,
          originalPrice: product.originalPrice ?? null,
          onSale: Boolean(product.onSale),
          weight: product.weight,
          origin: product.origin,
          description: product.description,
          image: product.image,
          backImage: product.backImage ?? null,
        })
        .returning();

      return {
        id: inserted.id,
        name: inserted.name,
        price: inserted.price,
        originalPrice: inserted.originalPrice,
        onSale: Boolean(inserted.onSale),
        weight: inserted.weight,
        origin: inserted.origin,
        description: inserted.description,
        image: inserted.image,
        backImage: inserted.backImage,
      };
    }

    const { data, error } = await supabaseClient!
      .from('products')
      .insert({
        id: product.id,
        name: product.name,
        price: product.price,
        original_price: product.originalPrice ?? null,
        on_sale: Boolean(product.onSale),
        weight: product.weight,
        origin: product.origin,
        description: product.description,
        image: product.image,
        back_image: product.backImage ?? null,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message);
    }

    return mapSupabaseProduct(data as Record<string, unknown>);
  },

  async updateProductPrice(id: string, price: number): Promise<boolean> {
    requireDatabaseConnection();

    if (dbClient) {
      const res = await dbClient
        .update(productsTable)
        .set({ price })
        .where(eq(productsTable.id, id))
        .returning({ id: productsTable.id });
      return res.length > 0;
    }

    const { data, error } = await supabaseClient!
      .from('products')
      .update({ price })
      .eq('id', id)
      .select('id');
    if (error) {
      throw new Error(error.message);
    }
    return Array.isArray(data) && data.length > 0;
  },

  async deleteProduct(id: string): Promise<boolean> {
    requireDatabaseConnection();

    if (dbClient) {
      const res = await dbClient
        .delete(productsTable)
        .where(eq(productsTable.id, id))
        .returning({ id: productsTable.id });
      return res.length > 0;
    }

    const { data, error } = await supabaseClient!
      .from('products')
      .delete()
      .eq('id', id)
      .select('id');
    if (error) {
      throw new Error(error.message);
    }
    return Array.isArray(data) && data.length > 0;
  },

  async verifyAdminPasscode(passcode: string): Promise<boolean> {
    const configuredPasscode = (process.env.ADMIN_PASSCODE || '1031admin').trim();
    if (passcode.trim() === configuredPasscode) {
      return true;
    }

    if (dbClient) {
      const adminUsers = await dbClient.select().from(adminUsersTable);
      for (const user of adminUsers) {
        if (user.passwordHash === passcode.trim()) {
          return true;
        }
      }
    } else if (supabaseClient) {
      const { data } = await supabaseClient.from('admin_users').select('password_hash');
      if (Array.isArray(data)) {
        for (const user of data as Array<{ password_hash?: string }>) {
          if (user.password_hash === passcode.trim()) {
            return true;
          }
        }
      }
    }

    return false;
  },
};
