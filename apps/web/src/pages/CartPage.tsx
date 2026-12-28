import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { invalidateOrdersAndEmailsCache } from '../lib/cache';
import { optimisticClearCart, optimisticUpdateQuantity } from '../lib/optimisticCart';
import type { OrderPreviewResult, OrderView } from '../types';

export function CartPage() {
  const { user, cart, setCartDirect, refreshCart } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [preview, setPreview] = useState<OrderPreviewResult | null>(null);
  const [confirmHighValue, setConfirmHighValue] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderView | null>(null);

  const previewRef = useRef<HTMLDivElement>(null);
  const autoPreviewRanRef = useRef(false);

  const handlePreviewOrder = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.previewOrder();
      setPreview(res.preview);
      setConfirmHighValue(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Order preview failed.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (searchParams.get('preview') !== '1' || autoPreviewRanRef.current) return;
    if (!cart || cart.items.length === 0) return;

    autoPreviewRanRef.current = true;
    setSearchParams({}, { replace: true });
    void handlePreviewOrder();
  }, [searchParams, setSearchParams, cart, handlePreviewOrder]);

  useEffect(() => {
    if (preview) {
      previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [preview]);

  const handleUpdateQty = (dishId: string, nextQty: number) => {
    if (!cart) return;
    setError(null);
    setPreview(null);
    setConfirmHighValue(false);
    optimisticUpdateQuantity({
      cart,
      dishId,
      nextQty,
      setCartDirect,
      onError: (err) => {
        setError(err instanceof ApiError ? err.message : 'Failed to update quantity.');
      },
    });
  };

  const handleClearCart = () => {
    if (!cart) return;
    setError(null);
    setPreview(null);
    setConfirmHighValue(false);
    void optimisticClearCart({
      cart,
      setCartDirect,
      onError: (err) => {
        setError(err instanceof ApiError ? err.message : 'Failed to clear cart.');
      },
    });
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.placeOrder({
        confirmation_id: preview.confirmation_id,
        confirm_high_value: preview.requires_high_value_reconfirmation ? confirmHighValue : false,
      });
      setPlacedOrder(res.order);
      setPreview(null);
      setConfirmHighValue(false);
      invalidateOrdersAndEmailsCache(user?.id);
      await refreshCart();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Order placement failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-10 xl:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#152218] dark:text-[#ECF5EE]">
            Your Cart & Checkout
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#9BB5A4]">
            Review items, verify dietary & allergen checks, and confirm your bill before placing.
          </p>
        </div>

        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={handleClearCart}
            disabled={busy}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#9BB5A4] dark:hover:border-red-700 dark:hover:bg-red-950/50 dark:hover:text-red-300"
          >
            Clear Cart
          </button>
        )}
      </div>

      {placedOrder && (
        <div className="mt-6 rounded-3xl border border-emerald-300 bg-emerald-50 p-6 text-emerald-950 shadow-xs dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-6 w-6 text-[#1BA672] dark:text-[#6EE79D]" />
              <div>
                <div className="font-display text-lg font-bold">
                  Order Placed Successfully ({placedOrder.id})
                </div>
                <div className="text-xs text-emerald-800 dark:text-emerald-200">
                  {placedOrder.restaurant_name} • {placedOrder.eta.eta_label}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('/orders')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1BA672] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700"
            >
              Track Live Delivery
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
          {error}
        </div>
      )}

      {!cart || cart.items.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
            <ShoppingBag className="h-7 w-7" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-[#152218] dark:text-[#ECF5EE]">
            Your cart is empty
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500 dark:text-[#9BB5A4]">
            Browse curated kitchens or ask Order Concierge to build an allergy-safe meal within your
            budget.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/restaurants"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1E6F3D] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#16572F] dark:bg-[#238649]"
            >
              Browse Restaurants
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/workspace"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-[#F2F7F3] px-5 py-3 text-sm font-bold text-[#152218] transition hover:border-[#1E6F3D] hover:text-[#1E6F3D] dark:border-[#233A2B] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]"
            >
              <Sparkles className="h-4 w-4 text-[#1E6F3D] dark:text-[#6EE79D]" />
              Ask Order Concierge
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* LEFT: Delivery Address + Kitchen + Cart Items */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-[#7A9684]">
                    Delivering To
                  </div>
                  <div className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                    {user?.address || 'Default Address'} ({user?.city})
                  </div>
                </div>
              </div>
              <Link
                to="/profile"
                className="text-xs font-bold text-[#1E6F3D] dark:text-[#6EE79D] hover:underline"
              >
                Change
              </Link>
            </div>

            {cart.restaurant && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
                <div>
                  <div className="font-display text-lg font-bold text-[#152218] dark:text-[#ECF5EE]">
                    {cart.restaurant.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                    {cart.restaurant.cuisine} • {cart.restaurant.city}
                  </div>
                </div>
                <Link
                  to={`/restaurants?city=${encodeURIComponent(cart.restaurant.city)}&highlight=${cart.restaurant.id}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-1.5 text-xs font-semibold text-[#152218] hover:border-[#1E6F3D] hover:text-[#1E6F3D] dark:border-[#233A2B] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:border-[#4ADE80] dark:hover:text-[#6EE79D]"
                >
                  + Add More Items
                </Link>
              </div>
            )}

            <div className="space-y-3">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`h-2.5 w-2.5 rounded-full ${
                          item.veg_type === 'veg'
                            ? 'bg-[#1BA672]'
                            : item.veg_type === 'egg'
                              ? 'bg-amber-500'
                              : 'bg-red-600'
                        }`}
                      />
                      <span className="font-bold text-[#152218] dark:text-[#ECF5EE]">{item.name}</span>
                      {item.jain_friendly && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                          Jain
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-[#9BB5A4]">
                      <span>₹{item.unit_price} each</span>
                      <span>• Spice {item.spice_level}/5</span>
                      <span>• {item.prep_minutes}m prep</span>
                      {item.allergens.length > 0 && (
                        <span className="text-amber-700 dark:text-amber-300">
                          • Allergens: {item.allergens.join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.dish_id, item.quantity - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-[#F2F7F3] hover:bg-slate-200 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-7 text-center font-mono text-sm font-bold dark:text-[#ECF5EE]">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateQty(item.dish_id, item.quantity + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-[#F2F7F3] hover:bg-slate-200 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-16 text-right font-mono text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* RIGHT: Bill Details + Safety + Confirmation */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3 dark:border-[#233A2B] dark:bg-[#122017]">
              <h2 className="font-display text-base font-bold text-[#152218] dark:text-[#ECF5EE]">
                Bill Details
              </h2>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>Item Subtotal</span>
                  <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                    ₹{cart.pricing.subtotal}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>
                    Delivery Fee {cart.pricing.free_delivery_applied ? '(Free ≥ ₹199)' : ''}
                  </span>
                  <span className="font-mono font-semibold text-[#1BA672] dark:text-[#6EE79D]">
                    {cart.pricing.delivery_fee === 0 ? 'FREE' : `₹${cart.pricing.delivery_fee}`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                  <span>GST (5%)</span>
                  <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                    ₹{cart.pricing.taxes}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-[#152218] dark:border-[#233A2B] dark:text-[#ECF5EE]">
                  <span>Total Payable</span>
                  <span className="font-mono">₹{cart.pricing.total}</span>
                </div>
              </div>

              {cart.eta && (
                <div className="flex items-center gap-2 rounded-xl bg-[#F2F7F3] px-3 py-2 text-xs text-slate-700 dark:bg-[#182B1F] dark:text-[#C8DDD0]">
                  <Clock className="h-3.5 w-3.5 text-[#1E6F3D] dark:text-[#6EE79D]" />
                  <span>{cart.eta.eta_label}</span>
                </div>
              )}

              {cart.budget.limit !== null && (
                <div
                  className={`rounded-xl px-3 py-2 text-xs font-medium ${
                    cart.budget.within_budget
                      ? 'bg-emerald-50 text-[#1BA672] dark:bg-emerald-950/60 dark:text-[#6EE79D]'
                      : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  Budget Cap: ₹{cart.budget.limit} •{' '}
                  {cart.budget.within_budget
                    ? `₹${cart.budget.remaining} remaining`
                    : `Exceeds budget by ₹${Math.abs(cart.budget.remaining ?? 0)}`}
                </div>
              )}

              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                  Allergen & Kitchen Notice
                </div>
                <p className="mt-1">{cart.safety_disclosures[0]}</p>
              </div>

              {!preview ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePreviewOrder}
                  className="w-full rounded-xl bg-[#1E6F3D] py-3 text-sm font-bold text-white transition hover:bg-[#16572F] disabled:opacity-50"
                >
                  {busy ? 'Checking Availability & Safety...' : 'Review Order & Confirm'}
                </button>
              ) : (
                <div
                  ref={previewRef}
                  className="rounded-2xl border-2 border-[#152218] bg-[#152218] p-4 text-white"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#B7E89E]">
                      ORDER SUMMARY READY
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {preview.confirmation_id}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300">
                    Delivering to: <span className="text-white">{preview.delivery_address}</span>
                  </p>

                  {preview.requires_high_value_reconfirmation && (
                    <label className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                      <input
                        type="checkbox"
                        checked={confirmHighValue}
                        onChange={(e) => setConfirmHighValue(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        Order total exceeds ₹2,000. I explicitly reconfirm placing this high-value
                        order.
                      </span>
                    </label>
                  )}

                  <button
                    type="button"
                    disabled={
                      busy || (preview.requires_high_value_reconfirmation && !confirmHighValue)
                    }
                    onClick={handlePlaceOrder}
                    className="mt-3 w-full rounded-xl bg-[#1BA672] py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Confirm & Place Order (₹{preview.cart.pricing.total})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
