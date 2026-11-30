import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import PaystackPop from '@paystack/inline-js';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { gsap, prefersReducedMotion } from '../lib/gsapSetup';
import { formatNaira, MatchaProduct } from '../data/matchaData';
import { ResilientImage } from './ResilientImage';

interface ConfirmedOrderItem {
  productId: string;
  name: string;
  quantity: number;
  unitPriceNaira: number;
}

interface ConfirmedOrder {
  orderNumber: string;
  paymentReference: string;
  customerName: string;
  email: string;
  addressSummary: string;
  shippingLabel: string;
  estimatedArrival: string;
  total: number;
  channel: string;
  items?: ConfirmedOrderItem[];
  databaseError?: string;
}

export interface CartItem {
  product: MatchaProduct;
  quantity: number;
}

const NIGERIA_STATES: string[] = [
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
];

const LAGOS_SHIPPING_FEE = 5000;
const OUTSIDE_LAGOS_SHIPPING_FEE = 6500;

interface CartDrawerProps {
  isOpen: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQuantity: (productId: string, delta: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onBrowseProducts?: () => void;
  pendingPaystackReference?: string | null;
  onClearPendingReference?: () => void;
  initialStep?: 'bag' | 'shipping';
}

export function CartDrawer({
  isOpen,
  items,
  onClose,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onBrowseProducts,
  pendingPaystackReference,
  onClearPendingReference,
  initialStep = 'bag',
}: CartDrawerProps) {
  const [step, setStep] = useState<'bag' | 'shipping' | 'confirmed'>(initialStep);

  // Customer shipping address state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [selectedState, setSelectedState] = useState('');
  const [cityArea, setCityArea] = useState('');
  const [address, setAddress] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [paymentStage, setPaymentStage] = useState<
    'initializing' | 'awaiting_popup' | 'verifying' | null
  >(null);

  // Confirmed order state
  const [confirmedOrder, setConfirmedOrder] = useState<ConfirmedOrder | null>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  const verifyPaystackTransaction = useCallback(
    async (reference: string) => {
      setPaymentStage('verifying');
      setFormError(null);
      try {
        const res = await fetch(`/api/paystack/verify/${encodeURIComponent(reference)}`);
        const rawText = await res.text();
        let data: {
          verified?: boolean;
          savedToDatabase?: boolean;
          databaseError?: string;
          reference?: string;
          orderNumber?: string;
          customerName?: string;
          email?: string;
          addressSummary?: string;
          shippingLabel?: string;
          estimatedArrival?: string;
          total?: number;
          channel?: string;
          items?: ConfirmedOrderItem[];
          error?: string;
        } = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch {
          setFormError(
            `Unable to verify Paystack payment (HTTP ${res.status}). Ensure backend API routes are reachable.`
          );
          setPaymentStage(null);
          return;
        }

        if (!res.ok || !data.verified || !data.reference) {
          setFormError(
            data.error || 'We could not verify your Paystack payment yet. Please try again.'
          );
          setPaymentStage(null);
          return;
        }

        const newRecord = {
          orderNumber: data.orderNumber || data.reference,
          paymentReference: data.reference,
          customerName: data.customerName || 'Valued Customer',
          email: data.email || '',
          addressSummary: data.addressSummary || 'Nigeria',
          shippingLabel: data.shippingLabel || 'Nigeria Delivery',
          estimatedArrival: data.estimatedArrival || '1 to 2 business days',
          total: Number(data.total ?? 0),
          channel: data.channel || 'Paystack',
          items: Array.isArray(data.items) ? data.items : undefined,
          databaseError: data.savedToDatabase === false ? data.databaseError : undefined,
          status: 'paid' as const,
          createdAt: Date.now(),
        };

        setConfirmedOrder({
          orderNumber: newRecord.orderNumber,
          paymentReference: newRecord.paymentReference,
          customerName: newRecord.customerName,
          email: newRecord.email,
          addressSummary: newRecord.addressSummary,
          shippingLabel: newRecord.shippingLabel,
          estimatedArrival: newRecord.estimatedArrival,
          total: newRecord.total,
          channel: newRecord.channel,
          items: newRecord.items,
          databaseError: newRecord.databaseError,
        });
        onClearCart();
        setStep('confirmed');
        setPaymentStage(null);
      } catch {
        setFormError('Unable to reach the server to verify your Paystack payment.');
        setPaymentStage(null);
      }
    },
    [onClearCart]
  );

  useEffect(() => {
    if (!pendingPaystackReference) return;
    verifyPaystackTransaction(pendingPaystackReference).finally(() => {
      onClearPendingReference?.();
    });
  }, [pendingPaystackReference, verifyPaystackTransaction, onClearPendingReference]);

  useEffect(() => {
    if (!isOpen) return;
    if (paymentStage !== null || step === 'confirmed') return;
    setStep(initialStep);
  }, [isOpen, initialStep]);

  useEffect(() => {
    if (!isOpen || prefersReducedMotion()) return;
    const ctx = gsap.context(() => {
      if (backdropRef.current) {
        gsap.fromTo(
          backdropRef.current,
          { opacity: 0 },
          { opacity: 1, duration: 0.25, ease: 'power2.out' }
        );
      }
      if (drawerRef.current) {
        gsap.fromTo(
          drawerRef.current,
          { xPercent: 100 },
          { xPercent: 0, duration: 0.36, ease: 'power3.out' }
        );
      }
    });
    return () => ctx.revert();
  }, [isOpen]);

  if (!isOpen) return null;

  const subtotal = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
  const isLagos = selectedState === 'Lagos';
  const shippingCost = isLagos ? LAGOS_SHIPPING_FEE : OUTSIDE_LAGOS_SHIPPING_FEE;
  const shippingLabel = isLagos
    ? 'Lagos Delivery (Everywhere in Lagos)'
    : `${selectedState} Delivery (Outside Lagos)`;
  const estimatedArrival = isLagos ? 'Same day before 3:00 PM' : '1 to 2 business days';
  const grandTotal = subtotal + shippingCost;

  const handlePayWithPaystack = async (e: FormEvent) => {
    e.preventDefault();
    if (paymentStage !== null) return;

    if (
      !fullName.trim() ||
      !email.trim().includes('@') ||
      !phone.trim() ||
      !selectedState ||
      !cityArea.trim() ||
      !address.trim()
    ) {
      setFormError('Please complete all required delivery and contact fields.');
      return;
    }

    setFormError(null);
    setPaymentStage('initializing');

    try {
      const initRes = await fetch('/api/paystack/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map(({ product, quantity }) => ({
            productId: product.id,
            quantity,
          })),
          customer: {
            fullName: fullName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            state: selectedState,
            cityArea: cityArea.trim(),
            address: address.trim(),
          },
        }),
      });

      const rawInitText = await initRes.text();
      let initData: {
        accessCode?: string;
        reference?: string;
        error?: string;
      } = {};
      try {
        initData = rawInitText ? JSON.parse(rawInitText) : {};
      } catch {
        setFormError(
          `Backend checkout API returned an unexpected response (HTTP ${initRes.status}). Make sure /api routes are deployed and PAYSTACK_SECRET_KEY is configured.`
        );
        setPaymentStage(null);
        return;
      }

      if (!initRes.ok || !initData.accessCode || !initData.reference) {
        setFormError(initData.error || 'Could not initialize Paystack checkout.');
        setPaymentStage(null);
        return;
      }

      const fallbackRef = initData.reference;
      try {
        const paystack = new PaystackPop();
        setPaymentStage('awaiting_popup');

        paystack.resumeTransaction(initData.accessCode, {
          onSuccess: (transaction) => {
            const reference = transaction?.reference || fallbackRef;
            void verifyPaystackTransaction(reference);
          },
          onCancel: () => {
            setPaymentStage(null);
            setFormError('Paystack checkout was closed before payment completed.');
          },
          onError: (err) => {
            setPaymentStage(null);
            setFormError(err?.message || 'Unable to load Paystack payment form.');
          },
        });
      } catch (popupErr) {
        setPaymentStage(null);
        setFormError(
          popupErr instanceof Error && popupErr.message
            ? popupErr.message
            : 'Unable to open Paystack checkout popup.'
        );
      }
    } catch (err) {
      setFormError(
        err instanceof Error && err.message && err.message !== 'Failed to fetch'
          ? err.message
          : 'Network error while connecting to Paystack. Please try again.'
      );
      setPaymentStage(null);
    }
  };

  const handleClose = () => {
    if (paymentStage === 'verifying') return;
    if (step === 'confirmed') {
      setStep('bag');
      setConfirmedOrder(null);
    } else if (step === 'shipping' && items.length === 0) {
      setStep('bag');
    }
    setPaymentStage(null);
    onClose();
  };

  const formatChannel = (channel: string) => {
    const cleaned = channel.replace(/_/g, ' ').trim();
    return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : 'Paystack';
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        ref={backdropRef}
        onClick={handleClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        aria-hidden="true"
      />

      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="1031matcha Shopping Bag and Paystack Checkout"
        className="relative z-10 w-full max-w-lg bg-white text-[#2A2D28] h-[100dvh] flex flex-col shadow-2xl"
      >
        {/* Top Drawer Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {step === 'shipping' ? (
              <button
                type="button"
                disabled={paymentStage !== null}
                onClick={() => setStep('bag')}
                aria-label="Back to shopping bag"
                className="w-9 h-9 sm:w-8 sm:h-8 hover:bg-black/5 flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <ShoppingBag className="w-5 h-5 text-[#72B628] shrink-0" />
            )}
            <h2 className="text-xs sm:text-sm font-semibold tracking-[0.12em] sm:tracking-[0.14em] uppercase truncate">
              {step === 'bag' && 'Your 1031matcha Bag'}
              {step === 'shipping' && 'Shipping & Paystack'}
              {step === 'confirmed' && 'Order Confirmed'}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close bag"
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full hover:bg-black/5 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 sm:py-5">
          {paymentStage === 'verifying' && step !== 'confirmed' ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <Loader2 className="w-9 h-9 text-[#72B628] animate-spin" />
              <p className="text-sm font-medium uppercase tracking-wider">
                Verifying Paystack Payment
              </p>
              <p className="text-xs text-[#72766E] max-w-xs leading-relaxed">
                Confirming your transaction details before finalizing your 1031matcha order.
              </p>
            </div>
          ) : step === 'confirmed' && confirmedOrder ? (
            <div className="py-4 space-y-5">
              <div className="text-center space-y-2 pb-4 border-b border-black/10">
                <div className="w-12 h-12 rounded-full bg-[#72B628] text-white flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h3 className="text-lg font-medium uppercase tracking-wider">
                  Order #{confirmedOrder.orderNumber} Confirmed
                </h3>
                <p className="text-xs text-[#72766E]">
                  Preparing Shipment · Confirmation sent to {confirmedOrder.email}
                </p>
              </div>

              <div className="bg-[#F7F7F7] p-3.5 sm:p-4 space-y-2.5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#72766E] shrink-0">Recipient</span>
                  <span className="font-medium text-right break-words min-w-0">
                    {confirmedOrder.customerName}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#72766E] shrink-0">Destination</span>
                  <span className="font-medium text-right max-w-[220px] sm:max-w-[240px] break-words min-w-0">
                    {confirmedOrder.addressSummary}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#72766E] shrink-0">Delivery</span>
                  <span className="font-medium text-right min-w-0">
                    {confirmedOrder.shippingLabel} ({confirmedOrder.estimatedArrival})
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#72766E] shrink-0">Payment</span>
                  <span className="font-medium text-right min-w-0">
                    Paystack ({formatChannel(confirmedOrder.channel)} Paid)
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#72766E] shrink-0">Paystack Ref</span>
                  <span className="font-mono text-[11px] text-right break-all min-w-0">
                    {confirmedOrder.paymentReference}
                  </span>
                </div>
                {confirmedOrder.items && confirmedOrder.items.length > 0 && (
                  <div className="pt-2 border-t border-black/10 space-y-1.5">
                    <span className="text-[#72766E] block">Items</span>
                    {confirmedOrder.items.map((item) => (
                      <div key={item.productId} className="flex justify-between gap-2">
                        <span className="font-medium">
                          {item.quantity} × {item.name}
                        </span>
                        <span className="tabular-nums">
                          {formatNaira(item.unitPriceNaira * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="pt-2 border-t border-black/10 flex justify-between text-sm font-semibold">
                  <span>Order Total</span>
                  <span className="tabular-nums">{formatNaira(confirmedOrder.total)}</span>
                </div>
              </div>

              {confirmedOrder.databaseError && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 p-3">
                  Payment succeeded, but syncing the order record to the database reported:{' '}
                  {confirmedOrder.databaseError}
                </p>
              )}

              <div className="flex flex-col gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full py-3 bg-[#222222] hover:bg-[#333333] text-white text-[11px] font-semibold tracking-[0.16em] uppercase cursor-pointer transition-colors"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <ShoppingBag className="w-10 h-10 text-black/20" />
              <p className="text-sm font-medium uppercase tracking-wider">Your bag is empty</p>
              <p className="text-xs text-[#72766E] max-w-xs leading-relaxed">
                Select any 1031matcha pouch to begin your daily ritual.
              </p>
              <button
                type="button"
                onClick={() => {
                  handleClose();
                  onBrowseProducts?.();
                }}
                className="mt-2 px-6 py-2.5 bg-[#72B628] hover:bg-[#619E20] text-white text-[11px] font-semibold tracking-widest uppercase cursor-pointer"
              >
                Browse Matcha Products
              </button>
            </div>
          ) : step === 'bag' ? (
            <div className="space-y-5">
              <ul className="space-y-4">
                {items.map(({ product, quantity }) => (
                  <li
                    key={product.id}
                    className="flex items-start sm:items-center gap-3 sm:gap-4 pb-4 border-b border-black/8"
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#F7F7F7] p-1.5 sm:p-2 shrink-0 flex items-center justify-center">
                      <ResilientImage
                        src={product.image}
                        alt={product.name}
                        className="w-full h-full object-contain mix-blend-multiply"
                      />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-xs font-semibold text-[#2A2D28] leading-snug line-clamp-2 sm:truncate">
                            {product.name}
                          </h3>
                          <p className="text-[11px] text-[#72766E] mt-0.5">{product.weight}</p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(product.id)}
                          aria-label={`Remove ${product.name}`}
                          className="p-1.5 -mr-1 text-[#72766E] hover:text-red-700 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-black/15">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, -1)}
                            aria-label={`Decrease quantity of ${product.name}`}
                            className="w-8 h-8 sm:w-7 sm:h-7 hover:bg-[#F7F7F7] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                          </button>
                          <span className="text-xs font-medium tabular-nums px-2.5">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(product.id, 1)}
                            aria-label={`Increase quantity of ${product.name}`}
                            className="w-8 h-8 sm:w-7 sm:h-7 hover:bg-[#F7F7F7] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                          </button>
                        </div>

                        <span className="text-sm sm:text-xs font-semibold text-[#2A2D28] tabular-nums">
                          {formatNaira(product.price * quantity)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            /* Step 2: Clean Nigeria State-Based Shipping & Paystack Checkout */
            <form
              id="checkout-shipping-form"
              onSubmit={handlePayWithPaystack}
              className="space-y-6"
            >
              {/* 1. Recipient & Delivery Details */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#2A2D28]">
                    1. Delivery Details
                  </h3>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#72766E] font-medium">
                    <svg
                      width="16"
                      height="11"
                      viewBox="0 0 18 12"
                      aria-hidden="true"
                      className="shrink-0 border border-black/10"
                    >
                      <rect width="6" height="12" x="0" y="0" fill="#008751" />
                      <rect width="6" height="12" x="6" y="0" fill="#FFFFFF" />
                      <rect width="6" height="12" x="12" y="0" fill="#008751" />
                    </svg>
                    Nigeria Only
                  </span>
                </div>

                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs rounded-[2px] focus:outline-none focus:border-[#72B628]"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-2.5">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email *"
                    className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs rounded-[2px] focus:outline-none focus:border-[#72B628]"
                  />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Phone Number *"
                    className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs rounded-[2px] focus:outline-none focus:border-[#72B628]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="nigeria-state-select"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#72766E]"
                    >
                      State (Nigeria) *
                    </label>
                    <select
                      id="nigeria-state-select"
                      value={selectedState}
                      onChange={(e) => setSelectedState(e.target.value)}
                      required
                      className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs bg-white rounded-[2px] focus:outline-none focus:border-[#72B628] cursor-pointer"
                    >
                      <option value="" disabled>
                        Select State *
                      </option>
                      {NIGERIA_STATES.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="city-area-input"
                      className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#72766E]"
                    >
                      City / Area *
                    </label>
                    <input
                      id="city-area-input"
                      type="text"
                      required
                      value={cityArea}
                      onChange={(e) => setCityArea(e.target.value)}
                      placeholder={isLagos ? 'e.g. Lekki, Ikeja, Yaba' : 'e.g. Wuse, Bodija, GRA'}
                      className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs rounded-[2px] focus:outline-none focus:border-[#72B628]"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street Address & Nearest Landmark *"
                  className="w-full border border-black/15 px-3.5 sm:px-3 py-3 sm:py-2.5 text-base sm:text-xs rounded-[2px] focus:outline-none focus:border-[#72B628]"
                />
              </div>

              {/* 2. Automatic Delivery Rate Summary */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#2A2D28]">
                  2. Delivery Rate
                </h3>
                <div className="flex items-center justify-between gap-3 p-3.5 border border-[#72B628] bg-[#72B628]/5 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Truck className="w-4 h-4 text-[#72B628] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold text-[#2A2D28] leading-snug">{shippingLabel}</div>
                      <div className="text-[11px] text-[#72766E] mt-0.5">{estimatedArrival}</div>
                    </div>
                  </div>
                  <span className="text-sm font-semibold text-[#2A2D28] tabular-nums shrink-0">
                    {formatNaira(shippingCost)}
                  </span>
                </div>
              </div>

              {/* 3. Payment Method */}
              <div className="space-y-2">
                <h3 className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#2A2D28]">
                  3. Payment
                </h3>
                <div className="flex items-center justify-between p-3.5 border border-black/12 bg-[#F7F7F7] text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <CreditCard className="w-4 h-4 text-[#72B628] shrink-0" />
                    <div className="min-w-0">
                      <div className="font-medium text-[#2A2D28]">Paystack Checkout</div>
                      <div className="text-[11px] text-[#72766E] mt-0.5 leading-snug">
                        Secured by Paystack · Card, Bank Transfer &amp; USSD
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {formError && <p className="text-xs text-red-700 font-medium">{formError}</p>}
            </form>
          )}
        </div>

        {/* Bottom Totals & Action Footer */}
        {items.length > 0 && step !== 'confirmed' && (
          <div className="px-4 sm:px-6 pt-3.5 sm:pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#F7F7F7] border-t border-black/10 space-y-3 shrink-0">
            <div className="space-y-1 text-xs">
              <div className="flex justify-between text-[#72766E]">
                <span>Subtotal</span>
                <span className="tabular-nums">{formatNaira(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#72766E]">
                <span>{step === 'bag' ? 'Delivery (Lagos / Nigeria)' : shippingLabel}</span>
                <span className="tabular-nums">
                  {step === 'bag'
                    ? `${formatNaira(LAGOS_SHIPPING_FEE)} to ${formatNaira(OUTSIDE_LAGOS_SHIPPING_FEE)}`
                    : formatNaira(shippingCost)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-[#2A2D28] pt-1.5 border-t border-black/10">
                <span>{step === 'bag' ? 'Estimated Subtotal' : 'Total'}</span>
                <span className="tabular-nums">
                  {step === 'bag' ? formatNaira(subtotal) : formatNaira(grandTotal)}
                </span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={() => setStep('shipping')}
                className="w-full py-3.5 bg-[#72B628] hover:bg-[#619E20] text-white text-[11px] font-semibold tracking-[0.16em] uppercase transition-colors cursor-pointer"
              >
                Proceed to Shipping
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-shipping-form"
                disabled={paymentStage !== null}
                className="w-full py-3.5 bg-[#72B628] hover:bg-[#619E20] disabled:opacity-70 text-white text-[11px] font-semibold tracking-[0.16em] uppercase transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {paymentStage === 'initializing' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting to Paystack...</span>
                  </>
                ) : paymentStage === 'awaiting_popup' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Complete Payment in Paystack...</span>
                  </>
                ) : paymentStage === 'verifying' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Verifying Payment...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Pay with Paystack ({formatNaira(grandTotal)})</span>
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
