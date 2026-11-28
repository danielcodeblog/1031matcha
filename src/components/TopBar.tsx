import { useState } from 'react';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { BRAND_LOGO_IMAGE } from '../data/matchaData';

export type PageRoute = 'home' | 'what-is-matcha' | 'benefits' | 'order-now' | 'admin';

interface TopBarProps {
  activePage: PageRoute;
  onNavigate: (page: PageRoute) => void;
  cartCount: number;
  onOpenCart: () => void;
  variant?: 'overlay' | 'solid';
}

const NAV_ITEMS: { id: PageRoute; label: string; href: string }[] = [
  { id: 'home', label: 'Homepage', href: '/' },
  { id: 'what-is-matcha', label: 'What is Matcha?', href: '/what-is-matcha' },
  { id: 'benefits', label: 'Benefits of Matcha', href: '/benefits' },
  { id: 'order-now', label: 'Order Now', href: '/order-now' },
];

export function TopBar({
  activePage,
  onNavigate,
  cartCount,
  onOpenCart,
  variant = 'overlay',
}: TopBarProps) {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const headerClasses =
    variant === 'overlay'
      ? 'relative z-20 border-b border-white/15 bg-black/20 backdrop-blur-[2px]'
      : 'relative z-20 border-b border-white/10 bg-[#1D241B]';

  const leftNavItems = NAV_ITEMS.slice(0, 2);
  const rightNavItems = NAV_ITEMS.slice(2);

  return (
    <header className={headerClasses}>
      <div className="max-w-[1480px] mx-auto px-6 sm:px-10 h-24 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
        {/* Left Zone: Hamburger Button on Mobile / Desktop Left Nav */}
        <div className="flex items-center lg:justify-end">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <nav
            aria-label="Primary Navigation Left"
            className="hidden lg:flex items-center justify-end pr-2 xl:pr-5 gap-4 xl:gap-6 text-[12px] xl:text-[13px] font-medium tracking-[0.12em] xl:tracking-[0.14em] uppercase text-white/95"
          >
            {leftNavItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#72B628] underline underline-offset-8 decoration-2'
                      : 'text-white/95 hover:text-[#72B628]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>

        {/* Center Zone: 1031matcha Gold Crest Logo */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setIsMobileMenuOpen(false);
            onNavigate('home');
          }}
          aria-label="1031matcha Homepage"
          className="justify-self-center flex items-center justify-center whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#72B628] rounded-full"
        >
          <span className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-transparent shadow-md ring-1 ring-white/40 overflow-hidden flex items-center justify-center shrink-0 transition-transform duration-200 hover:scale-105">
            <img
              src={BRAND_LOGO_IMAGE}
              alt="1031matcha logo"
              className="w-full h-full object-contain scale-[1.24]"
            />
          </span>
        </a>

        {/* Right Zone: Remaining Two Nav Links + Order Matcha Button */}
        <div className="flex items-center justify-end lg:justify-between pl-0 lg:pl-2 xl:pl-5 gap-4">
          <nav
            aria-label="Primary Navigation Right"
            className="hidden lg:flex items-center gap-4 xl:gap-6 text-[12px] xl:text-[13px] font-medium tracking-[0.12em] xl:tracking-[0.14em] uppercase text-white/95"
          >
            {rightNavItems.map((item) => {
              const isActive = activePage === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-[#72B628] underline underline-offset-8 decoration-2'
                      : 'text-white/95 hover:text-[#72B628]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setIsMobileMenuOpen(false);
              onOpenCart();
            }}
            aria-label={`Order Matcha, shopping bag with ${cartCount} items`}
            className="inline-flex items-center justify-center gap-1.5 p-3 sm:px-4 sm:py-3 bg-[#72B628] hover:bg-[#619E20] text-white text-xs font-semibold rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="tabular-nums font-bold text-xs">({cartCount})</span>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Hamburger Dropdown Menu */}
      {isMobileMenuOpen && (
        <div className="lg:hidden absolute top-24 inset-x-0 bg-[#1D241B] border-b border-white/10 shadow-2xl px-6 py-6 space-y-4 z-50 animate-fadeIn">
          <nav aria-label="Mobile Dropdown Navigation" className="flex flex-col space-y-3">
            {NAV_ITEMS.map((item) => {
              const isActive = activePage === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    setIsMobileMenuOpen(false);
                    onNavigate(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-3 text-sm font-medium tracking-[0.14em] uppercase transition-colors border-b border-white/10 ${
                    isActive ? 'text-[#72B628] font-semibold' : 'text-white/90 hover:text-[#72B628]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
