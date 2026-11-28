import { useState, useEffect, FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  DollarSign,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DECOR_BOWL_IMAGE,
  DECOR_SPOON_IMAGE,
  formatNaira,
  GREEN_POUCH_FRONT,
  MatchaProduct,
  STRAWBERRY_POUCH_FRONT,
  TEA_SET_BANNER_IMAGE,
} from '../data/matchaData';
import { PageRoute, TopBar } from './TopBar';

const PRESET_PRODUCT_IMAGES = [
  { label: 'Green Matcha Pouch', url: GREEN_POUCH_FRONT },
  { label: 'Strawberry Latte Pouch', url: STRAWBERRY_POUCH_FRONT },
  { label: 'Tea Set Collection', url: TEA_SET_BANNER_IMAGE },
  { label: 'Matcha Ceramic Bowl', url: DECOR_BOWL_IMAGE },
  { label: 'Bamboo Matcha Spoon', url: DECOR_SPOON_IMAGE },
];

interface StoredOrderItem {
  productId: string;
  productName: string;
  quantity: number;
  unitPrice: number;
}

interface StoredOrder {
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  email: string;
  phone?: string;
  addressSummary: string;
  shippingLabel: string;
  estimatedArrival: string;
  total: number;
  channel: string;
  status: 'paid' | 'pending';
  createdAt: number;
  items?: StoredOrderItem[];
}

interface AdminPageProps {
  activePage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  cartCount: number;
  onOpenCart: () => void;
  products?: MatchaProduct[];
  onProductsUpdated?: () => void;
}

export function AdminPage({
  activePage,
  onNavigate,
  cartCount,
  onOpenCart,
  products,
  onProductsUpdated,
}: AdminPageProps) {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return sessionStorage.getItem('1031_admin_auth') === 'true';
  });
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [orders, setOrders] = useState<StoredOrder[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<string | null>(null);
  const [mutatingOrderNumber, setMutatingOrderNumber] = useState<string | null>(null);
  const [savingProductId, setSavingProductId] = useState<string | null>(null);

  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [productsError, setProductsError] = useState<string | null>(null);

  const [catalogProducts, setCatalogProducts] = useState<MatchaProduct[]>([]);
  const [productPrices, setProductPrices] = useState<Record<string, number>>({});

  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('15000');
  const [newOriginalPrice, setNewOriginalPrice] = useState('');
  const [newOnSale, setNewOnSale] = useState(false);
  const [newWeight, setNewWeight] = useState('150g Resealable Pouch');
  const [newOrigin, setNewOrigin] = useState('Harvested in Uji, Japan');
  const [newImage, setNewImage] = useState(GREEN_POUCH_FRONT);
  const [newBackImage, setNewBackImage] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [isCreatingProduct, setIsCreatingProduct] = useState(false);
  const [createProductError, setCreateProductError] = useState<string | null>(null);
  const [confirmDeleteProduct, setConfirmDeleteProduct] = useState<string | null>(null);
  const [deletingProductId, setDeletingProductId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadProducts = async () => {
    try {
      const statusRes = await fetch('/api/db/status');
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as { connected?: boolean; issue?: string | null };
        if (!statusData.connected) {
          setCatalogProducts([]);
          setProductPrices({});
          setProductsError(
            statusData.issue ||
              'Database is not connected. Add SUPABASE_SERVICE_ROLE_KEY or grant anon table permissions.'
          );
          return;
        }
      }

      const res = await fetch('/api/products');
      const data = await res.json();
      if (!res.ok) {
        setCatalogProducts([]);
        setProductPrices({});
        setProductsError(data?.error || 'Unable to load products from database.');
        return;
      }
      const list: MatchaProduct[] = (Array.isArray(data) ? data : []).filter(
        (p: MatchaProduct) => p.id !== 'tea-set-collection'
      );
      setCatalogProducts(list);
      const nextPrices: Record<string, number> = {};
      list.forEach((p) => {
        nextPrices[p.id] = p.price;
      });
      setProductPrices(nextPrices);
      setProductsError(null);
    } catch {
      setCatalogProducts([]);
      setProductPrices({});
      setProductsError('Unable to reach database for products.');
    }
  };

  const loadOrders = async () => {
    setIsLoading(true);
    try {
      const statusRes = await fetch('/api/db/status');
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as { connected?: boolean; issue?: string | null };
        if (!statusData.connected) {
          setOrders([]);
          setOrdersError(
            statusData.issue ||
              'Database is not connected. Add SUPABASE_SERVICE_ROLE_KEY or grant anon table permissions.'
          );
          setIsLoading(false);
          return;
        }
      }

      const res = await fetch('/api/orders');
      const data = await res.json();
      if (!res.ok) {
        setOrders([]);
        setOrdersError(data?.error || 'Unable to load orders from database.');
        setIsLoading(false);
        return;
      }
      setOrders(Array.isArray(data) ? data : []);
      setOrdersError(null);
    } catch {
      setOrders([]);
      setOrdersError('Unable to reach database for orders.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    void loadOrders();
    void loadProducts();
  }, [isAuthenticated]);

  useEffect(() => {
    if (!toastMessage) return;
    const t = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const rawText = await res.text();
      let data: { authenticated?: boolean; error?: string } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        setAuthError(
          `Authentication API returned HTTP ${res.status}. Ensure /api routes are deployed.`
        );
        return;
      }
      if (res.ok && data.authenticated) {
        setIsAuthenticated(true);
        sessionStorage.setItem('1031_admin_auth', 'true');
        setAuthError(null);
        return;
      }
      setAuthError(data?.error || 'Incorrect admin passcode.');
    } catch {
      setAuthError('Unable to reach authentication server.');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    sessionStorage.removeItem('1031_admin_auth');
  };

  const handleDeleteOrder = async (orderNumber: string) => {
    setMutatingOrderNumber(orderNumber);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setToastMessage(`Failed to delete order #${orderNumber} from database`);
        return;
      }
      setConfirmDeleteOrder(null);
      await loadOrders();
      setToastMessage(`Deleted order #${orderNumber} from database`);
    } catch {
      setToastMessage('Unable to reach database to delete order');
    } finally {
      setMutatingOrderNumber(null);
    }
  };

  const handleToggleStatus = async (orderNumber: string) => {
    const target = orders.find((o) => o.orderNumber === orderNumber);
    if (!target) return;
    const nextStatus: 'paid' | 'pending' = target.status === 'paid' ? 'pending' : 'paid';
    setMutatingOrderNumber(orderNumber);

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        setToastMessage(`Failed to update order #${orderNumber} in database`);
        return;
      }
      await loadOrders();
      setToastMessage(`Updated order #${orderNumber} status to ${nextStatus}`);
    } catch {
      setToastMessage('Unable to reach database to update order');
    } finally {
      setMutatingOrderNumber(null);
    }
  };

  const handlePriceDraftChange = (productId: string, val: string) => {
    const num = Math.round(Number(val));
    if (isNaN(num)) return;
    setProductPrices((prev) => ({ ...prev, [productId]: num }));
  };

  const handleSaveProductPrice = async (productId: string) => {
    const num = Math.round(Number(productPrices[productId]));
    if (isNaN(num) || num < 100) {
      setToastMessage('Please enter a valid price of at least ₦100');
      return;
    }

    setSavingProductId(productId);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ price: num }),
      });
      if (!res.ok) {
        setToastMessage('Failed to save product price to database');
        return;
      }
      await loadProducts();
      onProductsUpdated?.();
      setToastMessage('Saved updated product price to database');
    } catch {
      setToastMessage('Unable to reach database to save product price');
    } finally {
      setSavingProductId(null);
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (isCreatingProduct) return;

    const priceNum = Math.round(Number(newPrice));
    const origNum = newOriginalPrice.trim() ? Math.round(Number(newOriginalPrice)) : null;

    if (!newName.trim() || newName.trim().length < 2) {
      setCreateProductError('Please enter a product name (at least 2 characters).');
      return;
    }
    if (isNaN(priceNum) || priceNum < 100) {
      setCreateProductError('Please enter a valid price of at least ₦100.');
      return;
    }
    if (origNum !== null && (isNaN(origNum) || origNum <= priceNum)) {
      setCreateProductError('Original price must be higher than the selling price.');
      return;
    }
    if (!newWeight.trim() || !newOrigin.trim() || newDescription.trim().length < 5) {
      setCreateProductError('Please fill in weight, origin, and a description (5+ characters).');
      return;
    }
    if (!newImage.trim()) {
      setCreateProductError('Please provide a product image URL or choose a studio preset.');
      return;
    }

    setCreateProductError(null);
    setIsCreatingProduct(true);
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          price: priceNum,
          originalPrice: origNum,
          onSale: newOnSale,
          weight: newWeight.trim(),
          origin: newOrigin.trim(),
          description: newDescription.trim(),
          image: newImage.trim(),
          backImage: newBackImage.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCreateProductError(data?.error || 'Failed to add product to database.');
        return;
      }

      setNewName('');
      setNewPrice('15000');
      setNewOriginalPrice('');
      setNewOnSale(false);
      setNewWeight('150g Resealable Pouch');
      setNewOrigin('Harvested in Uji, Japan');
      setNewImage(GREEN_POUCH_FRONT);
      setNewBackImage('');
      setNewDescription('');
      setIsAddProductOpen(false);
      await loadProducts();
      onProductsUpdated?.();
      setToastMessage(`Added "${data?.product?.name || 'product'}" to database`);
    } catch {
      setCreateProductError('Unable to reach database to add product.');
    } finally {
      setIsCreatingProduct(false);
    }
  };

  const handleDeleteProduct = async (productId: string, productName: string) => {
    setDeletingProductId(productId);
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        setToastMessage(`Failed to delete "${productName}" from database`);
        return;
      }
      setConfirmDeleteProduct(null);
      await loadProducts();
      onProductsUpdated?.();
      setToastMessage(`Removed "${productName}" from database`);
    } catch {
      setToastMessage('Unable to reach database to delete product');
    } finally {
      setDeletingProductId(null);
    }
  };

  const handleReconnectDatabase = async () => {
    setIsLoading(true);
    try {
      await fetch('/api/db/reconnect', { method: 'POST' });
    } catch {
      // ignore
    }
    await Promise.all([loadOrders(), loadProducts()]);
    setIsLoading(false);
  };

  const totalRevenue = orders
    .filter((o) => o.status === 'paid')
    .reduce((sum, o) => sum + o.total, 0);

  const paidCount = orders.filter((o) => o.status === 'paid').length;
  const pendingCount = orders.filter((o) => o.status === 'pending').length;

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.email.toLowerCase().includes(q) ||
      o.addressSummary.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="bg-[#F7F7F7] min-h-screen text-[#2A2D28] flex flex-col">
      <TopBar
        activePage={activePage}
        onNavigate={onNavigate}
        cartCount={cartCount}
        onOpenCart={onOpenCart}
        variant="solid"
      />

      {!isAuthenticated ? (
        <main className="flex-1 flex items-center justify-center px-6 py-20">
          <div className="w-full max-w-md bg-white p-8 sm:p-10 border border-black/10 shadow-lg space-y-6">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full bg-[#72B628] text-white flex items-center justify-center mx-auto">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="text-2xl font-light tracking-wide uppercase">Admin Portal</h1>
              <p className="text-xs text-[#6A6E66]">
                Enter admin passcode to manage orders and database catalog.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-[10px] font-semibold tracking-[0.14em] uppercase text-[#6A6E66] mb-1.5"
                >
                  Admin Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter admin passcode"
                  className="w-full border border-black/15 px-4 py-3 text-sm focus:outline-none focus:border-[#72B628]"
                />
              </div>

              {authError && <p className="text-xs text-red-600 font-medium">{authError}</p>}

              <button
                type="submit"
                className="w-full py-3.5 bg-[#72B628] hover:bg-[#619E20] text-white text-xs font-semibold tracking-[0.16em] uppercase transition-colors cursor-pointer"
              >
                Sign In to Admin
              </button>
            </form>

            <div className="pt-4 border-t border-black/10 text-center">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="inline-flex items-center gap-1.5 text-xs text-[#6A6E66] hover:text-[#72B628] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Return to Homepage</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 sm:px-10 py-10 space-y-10">
          {/* Header Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-black/10">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[#72B628]">
                1031matcha Management
              </p>
              <h1 className="text-3xl font-light text-[#2A2D28] tracking-wide mt-1">
                Store Admin Dashboard
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  void handleReconnectDatabase();
                }}
                className="px-3.5 py-2.5 bg-white border border-black/15 text-xs font-semibold tracking-wider uppercase text-[#2A2D28] hover:bg-[#F0F2EE] transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Sync</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="px-4 py-2.5 bg-white border border-black/15 text-xs font-semibold tracking-wider uppercase text-[#2A2D28] hover:bg-[#F0F2EE] transition-colors cursor-pointer"
              >
                View Storefront
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-4 py-2.5 bg-[#222222] text-white text-xs font-semibold tracking-wider uppercase hover:bg-[#333333] transition-colors cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>

          {/* Metrics Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white p-6 border border-black/10 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#6A6E66]">
                  Total Revenue
                </p>
                <div className="text-2xl sm:text-3xl font-medium text-[#2A2D28] mt-2 tabular-nums">
                  {formatNaira(totalRevenue)}
                </div>
              </div>
              <div className="w-12 h-12 rounded-full bg-[#72B628]/10 text-[#72B628] flex items-center justify-center">
                <DollarSign className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-6 border border-black/10 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#6A6E66]">
                  Total Orders
                </p>
                <div className="text-2xl sm:text-3xl font-medium text-[#2A2D28] mt-2 tabular-nums">
                  {orders.length}
                </div>
              </div>
              <div className="w-12 h-12 rounded-full bg-[#222222]/10 text-[#222222] flex items-center justify-center">
                <ShoppingBag className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-6 border border-black/10 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#6A6E66]">
                  Paid Orders
                </p>
                <div className="text-2xl sm:text-3xl font-medium text-[#72B628] mt-2 tabular-nums">
                  {paidCount}
                </div>
              </div>
              <div className="w-12 h-12 rounded-full bg-[#72B628]/10 text-[#72B628] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
            </div>

            <div className="bg-white p-6 border border-black/10 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#6A6E66]">
                  Pending Orders
                </p>
                <div className="text-2xl sm:text-3xl font-medium text-amber-600 mt-2 tabular-nums">
                  {pendingCount}
                </div>
              </div>
              <div className="w-12 h-12 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center">
                <Clock className="w-6 h-6" />
              </div>
            </div>
          </div>

          {/* Orders Section */}
          <div className="bg-white border border-black/10 shadow-xs p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-medium uppercase tracking-wider text-[#2A2D28]">
                  Customer Orders ({filteredOrders.length})
                </h2>
                <p className="text-xs text-[#6A6E66] mt-0.5">
                  Orders placed through Paystack checkout across Nigeria stored in the database.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6A6E66]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search orders or customer..."
                    className="pl-9 pr-4 py-2 border border-black/15 text-xs focus:outline-none focus:border-[#72B628] w-64"
                  />
                </div>

                <div className="inline-flex items-center border border-black/15 bg-white">
                  {(['all', 'paid', 'pending'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer ${
                        statusFilter === st
                          ? 'bg-[#72B628] text-white'
                          : 'text-[#6A6E66] hover:text-[#2A2D28]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {ordersError ? (
              <div className="py-12 px-6 text-center space-y-2 border border-red-200 bg-red-50/60">
                <p className="text-sm font-medium uppercase tracking-wider text-red-700">
                  Database Not Connected
                </p>
                <p className="text-xs text-red-600">{ordersError}</p>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="py-16 text-center space-y-3 border border-dashed border-black/15">
                <ShoppingBag className="w-10 h-10 text-black/25 mx-auto" />
                <p className="text-sm font-medium uppercase tracking-wider">No orders found</p>
                <p className="text-xs text-[#6A6E66]">
                  {orders.length === 0
                    ? 'Orders placed on the storefront will appear here once saved to the database.'
                    : 'No orders match your search or filter criteria.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-black/10 text-[#6A6E66] uppercase tracking-wider">
                      <th className="py-3 px-4 font-semibold">Order #</th>
                      <th className="py-3 px-4 font-semibold">Customer</th>
                      <th className="py-3 px-4 font-semibold">Delivery Address</th>
                      <th className="py-3 px-4 font-semibold">Shipping</th>
                      <th className="py-3 px-4 font-semibold">Total</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/8">
                    {filteredOrders.map((o) => (
                      <tr key={o.orderNumber} className="hover:bg-[#F9FAFA]">
                        <td className="py-4 px-4 font-mono font-medium text-[#2A2D28]">
                          {o.orderNumber}
                          <div className="text-[10px] text-[#6A6E66] font-sans mt-0.5">
                            {new Date(o.createdAt).toLocaleDateString()} {new Date(o.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-medium text-[#2A2D28]">{o.customerName}</div>
                          <div className="text-[#6A6E66] text-[11px]">{o.email}</div>
                          {o.phone && <div className="text-[#6A6E66] text-[11px]">{o.phone}</div>}
                        </td>
                        <td className="py-4 px-4 max-w-xs text-[#6A6E66] leading-relaxed">
                          <div>{o.addressSummary}</div>
                          {o.items && o.items.length > 0 && (
                            <div className="mt-1 text-[11px] text-[#2A2D28]">
                              {o.items.map((it) => `${it.quantity}× ${it.productName}`).join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="py-4 px-4">
                          <div className="font-medium text-[#2A2D28]">{o.shippingLabel}</div>
                          <div className="text-[#6A6E66] text-[11px]">{o.estimatedArrival}</div>
                        </td>
                        <td className="py-4 px-4 font-semibold tabular-nums text-[#2A2D28]">
                          {formatNaira(o.total)}
                          <div className="text-[10px] text-[#6A6E66] font-normal uppercase">
                            Paystack ({o.channel})
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <button
                            type="button"
                            disabled={mutatingOrderNumber === o.orderNumber}
                            onClick={() => handleToggleStatus(o.orderNumber)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase rounded-full cursor-pointer transition-colors disabled:opacity-50 ${
                              o.status === 'paid'
                                ? 'bg-[#72B628]/15 text-[#72B628] hover:bg-[#72B628]/25'
                                : 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/25'
                            }`}
                          >
                            {o.status === 'paid' ? 'Paid' : 'Pending'}
                          </button>
                        </td>
                        <td className="py-4 px-4 text-right">
                          {confirmDeleteOrder === o.orderNumber ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={mutatingOrderNumber === o.orderNumber}
                                onClick={() => handleDeleteOrder(o.orderNumber)}
                                className="px-2 py-1 bg-red-600 text-white text-[10px] font-semibold uppercase tracking-wider hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteOrder(null)}
                                className="px-2 py-1 border border-black/15 text-[10px] font-semibold uppercase tracking-wider text-[#6A6E66] hover:text-[#2A2D28] transition-colors cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrder(o.orderNumber)}
                              aria-label={`Delete order ${o.orderNumber}`}
                              className="p-1.5 text-[#6A6E66] hover:text-red-700 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Product Catalog & Pricing Management */}
          <div className="bg-white border border-black/10 shadow-xs p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-medium uppercase tracking-wider text-[#2A2D28]">
                  Product Catalog &amp; Pricing Management
                </h2>
                <p className="text-xs text-[#6A6E66] mt-0.5">
                  Add new products, update prices, and sync inventory details directly to the database.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsAddProductOpen((prev) => !prev);
                  setCreateProductError(null);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#72B628] hover:bg-[#619E20] text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer shrink-0"
              >
                {isAddProductOpen ? (
                  <>
                    <X className="w-4 h-4" />
                    <span>Close Form</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Add Product</span>
                  </>
                )}
              </button>
            </div>

            {isAddProductOpen && (
              <form
                onSubmit={handleCreateProduct}
                className="bg-[#F7F7F7] border border-black/10 p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between border-b border-black/10 pb-3">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2A2D28]">
                    New Storefront Product
                  </h3>
                  <span className="text-[11px] text-[#6A6E66]">Saved live to database &amp; storefront</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-name"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Product Name *
                    </label>
                    <input
                      id="new-product-name"
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="e.g. 1031matcha Ceremonial Tin"
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-price"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Selling Price (₦) *
                    </label>
                    <input
                      id="new-product-price"
                      type="number"
                      min="100"
                      step="100"
                      required
                      value={newPrice}
                      onChange={(e) => setNewPrice(e.target.value)}
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-original-price"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Original Price (₦, Optional)
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        id="new-product-original-price"
                        type="number"
                        min="100"
                        step="100"
                        value={newOriginalPrice}
                        onChange={(e) => setNewOriginalPrice(e.target.value)}
                        placeholder="Optional compare price"
                        className="flex-1 border border-black/15 bg-white px-3 py-2 text-xs tabular-nums focus:outline-none focus:border-[#72B628]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#2A2D28] cursor-pointer whitespace-nowrap">
                        <input
                          type="checkbox"
                          checked={newOnSale}
                          onChange={(e) => setNewOnSale(e.target.checked)}
                          className="accent-[#72B628]"
                        />
                        <span>On Sale</span>
                      </label>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-weight"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Weight / Size *
                    </label>
                    <input
                      id="new-product-weight"
                      type="text"
                      required
                      value={newWeight}
                      onChange={(e) => setNewWeight(e.target.value)}
                      placeholder="e.g. 150g Resealable Pouch"
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-origin"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Origin *
                    </label>
                    <input
                      id="new-product-origin"
                      type="text"
                      required
                      value={newOrigin}
                      onChange={(e) => setNewOrigin(e.target.value)}
                      placeholder="Harvested in Uji, Japan"
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-image-preset"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Studio Image Preset
                    </label>
                    <select
                      id="new-product-image-preset"
                      value={
                        PRESET_PRODUCT_IMAGES.some((p) => p.url === newImage) ? newImage : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setNewImage(e.target.value);
                        }
                      }}
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628] cursor-pointer"
                    >
                      {PRESET_PRODUCT_IMAGES.map((preset) => (
                        <option key={preset.url} value={preset.url}>
                          {preset.label}
                        </option>
                      ))}
                      <option value="custom">Custom Image URL</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-4 items-end">
                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-image-url"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Primary Image URL *
                    </label>
                    <input
                      id="new-product-image-url"
                      type="text"
                      required
                      value={newImage}
                      onChange={(e) => setNewImage(e.target.value)}
                      placeholder="https://... or /assets/..."
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="new-product-back-image"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                    >
                      Back Image URL (Optional)
                    </label>
                    <input
                      id="new-product-back-image"
                      type="text"
                      value={newBackImage}
                      onChange={(e) => setNewBackImage(e.target.value)}
                      placeholder="Optional secondary photo URL"
                      className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                    />
                  </div>

                  <div className="w-14 h-14 bg-white border border-black/10 p-1.5 flex items-center justify-center shrink-0">
                    <img
                      src={newImage}
                      alt="Preview"
                      className="w-full h-full object-contain mix-blend-multiply"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="new-product-description"
                    className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#6A6E66]"
                  >
                    Description *
                  </label>
                  <textarea
                    id="new-product-description"
                    rows={3}
                    required
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    placeholder="Tasting notes, ingredients, and preparation instructions..."
                    className="w-full border border-black/15 bg-white px-3 py-2 text-xs focus:outline-none focus:border-[#72B628]"
                  />
                </div>

                {createProductError && (
                  <p className="text-xs text-red-600 font-medium">{createProductError}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={isCreatingProduct}
                    className="px-5 py-2.5 bg-[#72B628] hover:bg-[#619E20] disabled:opacity-60 text-white text-xs font-semibold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    {isCreatingProduct ? 'Saving Product...' : 'Save Product to Database'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddProductOpen(false);
                      setCreateProductError(null);
                    }}
                    className="px-4 py-2.5 bg-white border border-black/15 text-xs font-semibold uppercase tracking-wider text-[#6A6E66] hover:text-[#2A2D28] transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {productsError ? (
              <div className="py-12 px-6 text-center space-y-2 border border-red-200 bg-red-50/60">
                <p className="text-sm font-medium uppercase tracking-wider text-red-700">
                  Database Not Connected
                </p>
                <p className="text-xs text-red-600">{productsError}</p>
              </div>
            ) : catalogProducts.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-black/15">
                <p className="text-sm font-medium uppercase tracking-wider">No products in database</p>
                <p className="text-xs text-[#6A6E66]">
                  No product rows found in the connected database.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {catalogProducts.map((prod) => {
                const currentPrice = productPrices[prod.id] ?? prod.price;
                const hasUnsavedChange = currentPrice !== prod.price;
                const isSaving = savingProductId === prod.id;
                const isDeleting = deletingProductId === prod.id;
                return (
                  <div
                    key={prod.id}
                    className="bg-[#F7F7F7] border border-black/10 p-5 flex items-center gap-5"
                  >
                    <div className="w-20 h-20 bg-white p-2 shrink-0 flex items-center justify-center">
                      <img
                        src={prod.image}
                        alt={prod.name}
                        className="w-full h-full object-contain mix-blend-multiply"
                      />
                    </div>
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#2A2D28]">{prod.name}</h3>
                        {confirmDeleteProduct === prod.id ? (
                          <div className="inline-flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => void handleDeleteProduct(prod.id, prod.name)}
                              className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-semibold uppercase tracking-wider hover:bg-red-700 cursor-pointer disabled:opacity-50"
                            >
                              {isDeleting ? '...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteProduct(null)}
                              className="px-2 py-0.5 border border-black/15 bg-white text-[10px] font-semibold uppercase tracking-wider text-[#6A6E66] hover:text-[#2A2D28] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProduct(prod.id)}
                            aria-label={`Delete ${prod.name}`}
                            className="p-1 text-[#6A6E66] hover:text-red-700 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-[#6A6E66]">{prod.weight} · {prod.origin}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`price-${prod.id}`}
                          className="text-[11px] font-semibold text-[#6A6E66] uppercase"
                        >
                          Price (₦):
                        </label>
                        <input
                          id={`price-${prod.id}`}
                          type="number"
                          step="500"
                          min="100"
                          value={currentPrice}
                          onChange={(e) => handlePriceDraftChange(prod.id, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveProductPrice(prod.id);
                            }
                          }}
                          className="w-28 border border-black/20 px-2.5 py-1.5 text-xs bg-white font-medium tabular-nums focus:outline-none focus:border-[#72B628]"
                        />
                        <button
                          type="button"
                          disabled={isSaving || !hasUnsavedChange}
                          onClick={() => void handleSaveProductPrice(prod.id)}
                          className="px-3 py-1.5 bg-[#72B628] hover:bg-[#619E20] disabled:bg-black/15 disabled:text-[#6A6E66] text-white text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-default"
                        >
                          {isSaving ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                      <p className="text-[11px] text-[#6A6E66] tabular-nums">
                        Database price: {formatNaira(prod.price)}
                      </p>
                    </div>
                  </div>
                );
              })}
              </div>
            )}
          </div>
        </main>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-[#222222] text-white pl-3.5 pr-4 py-2.5 shadow-xl flex items-center gap-3 border border-white/10"
        >
          <span className="w-5 h-5 rounded-full bg-[#72B628] text-white flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-medium whitespace-nowrap">{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
