import { useEffect, useRef } from 'react';
import { formatNaira, MatchaProduct, PRODUCTS } from '../data/matchaData';
import { gsap, prefersReducedMotion } from '../lib/gsapSetup';
import { ResilientImage } from './ResilientImage';

interface ProductsGridSectionProps {
  products?: MatchaProduct[];
  onAddToCart: (product: MatchaProduct) => void;
  onInspectProduct: (product: MatchaProduct) => void;
}

export function ProductsGridSection({
  products = PRODUCTS,
  onAddToCart,
  onInspectProduct,
}: ProductsGridSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      gsap.from('.home-product-card', {
        y: 34,
        opacity: 0,
        duration: 0.65,
        stagger: { amount: 0.48, from: 'start' },
        ease: 'power2.out',
        scrollTrigger: {
          trigger: '.home-product-grid',
          start: 'top 84%',
          once: true,
        },
      });
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  return (
    <section
      ref={sectionRef}
      id="products"
      className="relative bg-white py-20 lg:py-24 overflow-hidden"
    >


      <div className="relative z-10 max-w-[1440px] mx-auto px-6 sm:px-12">


        {/* Storefront Product Showcase */}
        <div
          className={`home-product-grid grid grid-cols-2 md:grid-cols-2 ${
            products.length >= 3 ? 'lg:grid-cols-3 max-w-[1280px]' : 'max-w-[960px]'
          } mx-auto gap-4 sm:gap-10 lg:gap-14`}
        >
          {products.map((product) => {
            return (
              <article
                key={product.id}
                className="home-product-card group flex flex-col items-center text-center will-change-transform"
              >
                {/* Square Neutral Studio Card */}
                <div className="relative w-full aspect-square bg-[#F7F7F7] overflow-hidden flex items-center justify-center p-1">
                  {product.onSale && (
                    <span className="absolute top-4 right-4 z-10 w-14 h-14 rounded-full bg-[#72B628] text-white text-xs font-semibold tracking-wider uppercase flex items-center justify-center shadow-xs">
                      Sale
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onInspectProduct(product)}
                    aria-label={`Inspect ${product.name}`}
                    className="w-full h-full flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#72B628]"
                  >
                    <ResilientImage
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-contain mix-blend-multiply scale-115 transition-transform duration-300 group-hover:scale-125"
                    />
                  </button>


                </div>

                {/* Product Title & Tabular Price */}
                <button
                  type="button"
                  onClick={() => onInspectProduct(product)}
                  className="mt-5 text-base sm:text-lg font-medium text-[#2A2D28] hover:text-[#72B628] transition-colors cursor-pointer"
                >
                  {product.name}
                </button>

                <div className="mt-1.5 text-[15px] text-[#6A6E66] tabular-nums">
                  {product.originalPrice && (
                    <span className="line-through text-[#A5A9A0] mr-2">
                      {formatNaira(product.originalPrice)}
                    </span>
                  )}
                  <span className={product.onSale ? 'text-[#2A2D28] font-medium' : ''}>
                    {formatNaira(product.price)}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
