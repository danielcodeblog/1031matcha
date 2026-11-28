import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { ScrollTrigger } from './lib/gsapSetup';
import {
  IntroPillar,
  MatchaProduct,
  MatchaVideoId,
  PRODUCTS,
  TEA_SET_COLLECTION_PRODUCT,
} from './data/matchaData';
import { CartDrawer, CartItem } from './components/CartDrawer';
import { HeaderHero } from './components/HeaderHero';
import { MatchaIntroSection } from './components/MatchaIntroSection';
import { BrewingVideoModal, PillarDetailModal } from './components/Modals';
import { OrganicBadgesFooter } from './components/OrganicBadgesFooter';
import {
  BenefitsPage,
  OrderNowPage,
  ProductDetailPage,
  WhatIsMatchaPage,
} from './components/Pages';
import { AdminPage } from './components/AdminPage';
import { ProductsGridSection } from './components/ProductsGridSection';
import { ShippingInfoModal } from './components/ShippingInfoModal';
import { TeaSetBannerSection } from './components/TeaSetBannerSection';
import { PageRoute } from './components/TopBar';
import { VideoTestimonialBand } from './components/VideoTestimonialBand';

const DEFAULT_CATALOG: MatchaProduct[] = [...PRODUCTS, TEA_SET_COLLECTION_PRODUCT];

function normalizePath(pathname: string, hash: string): string {
  if (hash && hash.startsWith('#') && hash.length > 1) {
    const cleaned = hash.slice(1);
    return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  }
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed || '/';
}

function parseLocationToRoute(pathname: string, hash = ''): PageRoute {
  const path = normalizePath(pathname, hash);
  switch (path) {
    case '/':
    case '/home':
    case '/homepage':
      return 'home';
    case '/what-is-matcha':
      return 'what-is-matcha';
    case '/benefits':
      return 'benefits';
    case '/order-now':
      return 'order-now';
    case '/admin':
      return 'admin';
    default:
      return 'home';
  }
}

function parseLocationToProduct(
  pathname: string,
  hash = '',
  catalog: MatchaProduct[] = DEFAULT_CATALOG
): MatchaProduct | null {
  const path = normalizePath(pathname, hash);
  if (!path.startsWith('/product/')) return null;
  const id = path.slice('/product/'.length);
  return catalog.find((item) => item.id === id) ?? null;
}

function routeToPath(page: PageRoute): string {
  switch (page) {
    case 'what-is-matcha':
      return '/what-is-matcha';
    case 'benefits':
      return '/benefits';
    case 'order-now':
      return '/order-now';
    case 'admin':
      return '/admin';
    default:
      return '/';
  }
}

export default function App() {
  const [activePage, setActivePage] = useState<PageRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    const currentHash = window.location.hash;
    const currentPath = window.location.pathname;
    if (!ref && currentHash) {
      const normalized = normalizePath(currentPath, currentHash);
      window.history.replaceState(null, '', normalized === '/home' || normalized === '/homepage' ? '/' : normalized);
    }
    if (parseLocationToProduct(currentPath, currentHash, DEFAULT_CATALOG)) {
      return 'home';
    }
    return parseLocationToRoute(currentPath, currentHash);
  });
  const [inspectedProduct, setInspectedProduct] = useState<MatchaProduct | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (ref) return null;
    return parseLocationToProduct(window.location.pathname, window.location.hash, DEFAULT_CATALOG);
  });
  const [productReturnPage, setProductReturnPage] = useState<PageRoute>('home');
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartInitialStep, setCartInitialStep] = useState<'bag' | 'shipping'>('bag');
  const [isVideoOpen, setIsVideoOpen] = useState(false);
  const [activeVideoId, setActiveVideoId] = useState<MatchaVideoId>('how-to-make-matcha');
  const [singleVideoOnly, setSingleVideoOnly] = useState(false);
  const [selectedPillar, setSelectedPillar] = useState<IntroPillar | null>(null);
  const [toastProduct, setToastProduct] = useState<string | null>(null);
  const [shippingModalOpen, setShippingModalOpen] = useState(false);
  const [pendingPaystackReference, setPendingPaystackReference] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    return ref && /^[a-zA-Z0-9_-]{6,80}$/.test(ref) ? ref : null;
  });

  const [allCatalogProducts, setAllCatalogProducts] = useState<MatchaProduct[]>([
    ...PRODUCTS,
    TEA_SET_COLLECTION_PRODUCT,
  ]);

  const storefrontProducts = allCatalogProducts.filter((p) => p.id !== TEA_SET_COLLECTION_PRODUCT.id);
  const teaSetProduct =
    allCatalogProducts.find((p) => p.id === TEA_SET_COLLECTION_PRODUCT.id) ??
    TEA_SET_COLLECTION_PRODUCT;

  const refreshCatalogProducts = useCallback(async () => {
    try {
      const statusRes = await fetch('/api/db/status');
      if (!statusRes.ok) return;
      const statusData = (await statusRes.json()) as { connected?: boolean };
      if (!statusData.connected) return;

      const res = await fetch('/api/products');
      if (!res.ok) return;
      const data: MatchaProduct[] = await res.json();
      if (!Array.isArray(data) || data.length === 0) return;
      setAllCatalogProducts(data);
      const byId = new Map(data.map((p) => [p.id, p]));
      setCartItems((prev) =>
        prev.map((entry) => ({
          ...entry,
          product: byId.get(entry.product.id) ?? entry.product,
        }))
      );
      setInspectedProduct((prev) => {
        if (prev) return byId.get(prev.id) ?? prev;
        return parseLocationToProduct(window.location.pathname, window.location.hash, data);
      });
    } catch {
      // keep default static catalog if offline
    }
  }, []);

  useEffect(() => {
    void refreshCatalogProducts();
  }, [refreshCatalogProducts]);

  useEffect(() => {
    if (!pendingPaystackReference) return;
    setIsCartOpen(true);
    const cleanUrl = normalizePath(window.location.pathname, window.location.hash);
    window.history.replaceState(null, '', cleanUrl);
  }, [pendingPaystackReference]);

  const handleOpenVideo = (
    videoId: MatchaVideoId = 'how-to-make-matcha',
    singleOnly = false
  ) => {
    setActiveVideoId(videoId);
    setSingleVideoOnly(singleOnly);
    setIsVideoOpen(true);
  };

  const totalCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const handleLocationChange = () => {
      const productFromUrl = parseLocationToProduct(
        window.location.pathname,
        window.location.hash,
        allCatalogProducts
      );
      if (productFromUrl) {
        setInspectedProduct(productFromUrl);
      } else {
        setInspectedProduct(null);
        setActivePage(parseLocationToRoute(window.location.pathname, window.location.hash));
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    };
    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, [allCatalogProducts]);

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [activePage, inspectedProduct?.id]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activePage, inspectedProduct]);

  useEffect(() => {
    if (!toastProduct) return;
    const timer = window.setTimeout(() => setToastProduct(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastProduct]);

  const handleNavigate = (page: PageRoute) => {
    setInspectedProduct(null);
    setActivePage(page);
    const targetPath = routeToPath(page);
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const handleInspectProduct = (product: MatchaProduct, sourcePage: PageRoute = activePage) => {
    setProductReturnPage(sourcePage);
    setInspectedProduct(product);
    const targetPath = `/product/${product.id}`;
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState(null, '', targetPath);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  };

  const handleAddToCart = (product: MatchaProduct, quantity = 1) => {
    setCartItems((prev) => {
      const existing = prev.find((entry) => entry.product.id === product.id);
      if (existing) {
        return prev.map((entry) =>
          entry.product.id === product.id
            ? { ...entry, quantity: entry.quantity + quantity }
            : entry
        );
      }
      return [...prev, { product, quantity }];
    });
    setToastProduct(quantity > 1 ? `${quantity} × ${product.name}` : product.name);
  };

  const openCartDrawer = (step: 'bag' | 'shipping' = 'bag') => {
    setCartInitialStep(step);
    setIsCartOpen(true);
  };

  const handleOrderCollection = (product: MatchaProduct, quantity = 1) => {
    handleAddToCart(product, quantity);
    openCartDrawer('bag');
  };

  const handleDirectCheckout = (product: MatchaProduct, quantity = 1) => {
    handleAddToCart(product, quantity);
    openCartDrawer('shipping');
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((entry) =>
          entry.product.id === productId
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  };

  const handleRemoveItem = (productId: string) => {
    setCartItems((prev) => prev.filter((entry) => entry.product.id !== productId));
  };

  const handleClearCart = () => {
    setCartItems([]);
  };

  return (
    <div className="min-h-screen bg-white text-[#2A2D28] flex flex-col">
      <main className="flex-1">
        {inspectedProduct ? (
          <ProductDetailPage
            product={inspectedProduct}
            products={storefrontProducts}
            activePage={productReturnPage}
            returnLabel={
              productReturnPage === 'order-now' ? 'Back to Order Matcha' : 'Back to Homepage'
            }
            onBack={() => handleNavigate(productReturnPage)}
            onNavigate={handleNavigate}
            cartCount={totalCount}
            onOpenCart={() => openCartDrawer('bag')}
            onSelectProduct={(next) => handleInspectProduct(next, productReturnPage)}
            onAddToCart={handleAddToCart}
            onCheckout={handleDirectCheckout}
          />
        ) : (
          <>
            {activePage === 'home' && (
              <>
                <HeaderHero
                  activePage={activePage}
                  onNavigate={handleNavigate}
                  cartCount={totalCount}
                  onOpenCart={() => setIsCartOpen(true)}
                />

                <ProductsGridSection
                  products={storefrontProducts}
                  onAddToCart={handleAddToCart}
                  onInspectProduct={(product) => handleInspectProduct(product, 'home')}
                />

                <MatchaIntroSection />

                <VideoTestimonialBand onOpenVideo={handleOpenVideo} />

                <TeaSetBannerSection
                  product={teaSetProduct}
                  onOrderCollection={handleOrderCollection}
                />
              </>
            )}

            {activePage === 'what-is-matcha' && (
              <WhatIsMatchaPage
                activePage={activePage}
                onNavigate={handleNavigate}
                cartCount={totalCount}
                onOpenCart={() => setIsCartOpen(true)}
                onOpenVideo={handleOpenVideo}
              />
            )}

            {activePage === 'benefits' && (
              <BenefitsPage
                activePage={activePage}
                onNavigate={handleNavigate}
                cartCount={totalCount}
                onOpenCart={() => setIsCartOpen(true)}
                onOpenVideo={handleOpenVideo}
              />
            )}

            {activePage === 'order-now' && (
              <OrderNowPage
                activePage={activePage}
                onNavigate={handleNavigate}
                cartCount={totalCount}
                onOpenCart={() => setIsCartOpen(true)}
                products={storefrontProducts}
                onAddToCart={handleAddToCart}
                onInspectProduct={(product) => handleInspectProduct(product, 'order-now')}
                onOpenShipping={() => setShippingModalOpen(true)}
              />
            )}

            {activePage === 'admin' && (
              <AdminPage
                activePage={activePage}
                onNavigate={handleNavigate}
                cartCount={totalCount}
                onOpenCart={() => setIsCartOpen(true)}
                products={allCatalogProducts}
                onProductsUpdated={refreshCatalogProducts}
              />
            )}
          </>
        )}
      </main>

      <OrganicBadgesFooter onNavigate={handleNavigate} />

      {/* Added-to-Bag Toast */}
      {toastProduct && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 bg-[#222222] text-white pl-3.5 pr-4 py-2.5 shadow-xl flex items-center gap-3 border border-white/10"
        >
          <span className="w-5 h-5 rounded-full bg-[#72B628] text-white flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 stroke-[2.5]" />
          </span>
          <span className="text-xs font-medium whitespace-nowrap">
            Added {toastProduct}
          </span>
          <button
            type="button"
            onClick={() => {
              setToastProduct(null);
              setIsCartOpen(true);
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#72B628] hover:underline whitespace-nowrap cursor-pointer"
          >
            <ShoppingBag className="w-3 h-3" />
            View Bag
          </button>
        </div>
      )}

      <CartDrawer
        isOpen={isCartOpen}
        items={cartItems}
        initialStep={cartInitialStep}
        onClose={() => {
          setIsCartOpen(false);
          setCartInitialStep('bag');
        }}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onClearCart={handleClearCart}
        onBrowseProducts={() => handleNavigate('order-now')}
        pendingPaystackReference={pendingPaystackReference}
        onClearPendingReference={() => setPendingPaystackReference(null)}
      />

      <PillarDetailModal
        pillar={selectedPillar}
        onClose={() => setSelectedPillar(null)}
      />

      <BrewingVideoModal
        isOpen={isVideoOpen}
        initialVideoId={activeVideoId}
        singleVideoOnly={singleVideoOnly}
        onClose={() => setIsVideoOpen(false)}
      />

      <ShippingInfoModal
        isOpen={shippingModalOpen}
        onClose={() => setShippingModalOpen(false)}
      />
    </div>
  );
}
