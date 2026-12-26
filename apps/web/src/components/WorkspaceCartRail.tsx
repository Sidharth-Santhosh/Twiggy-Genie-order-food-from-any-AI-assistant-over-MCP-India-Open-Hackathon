import type { RefObject } from 'react';
import {
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { CartView, OrderPreviewResult, OrderView } from '../types';

export function WorkspaceCartRail({
  cart,
  placedOrder,
  cartError,
  preview,
  previewCardRef,
  confirmHighValue,
  onConfirmHighValueChange,
  cartBusy,
  onClearCart,
  onUpdateQty,
  onPreviewOrder,
  onPlaceOrder,
  onTrackOrders,
}: {
  cart: CartView | null;
  placedOrder: OrderView | null;
  cartError: string | null;
  preview: OrderPreviewResult | null;
  previewCardRef: RefObject<HTMLDivElement | null>;
  confirmHighValue: boolean;
  onConfirmHighValueChange: (val: boolean) => void;
  cartBusy: boolean;
  onClearCart: () => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onPreviewOrder: () => void;
  onPlaceOrder: () => void;
  onTrackOrders: () => void;
}) {
  return (
    <aside className="flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-[#152218] shadow-xs dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE] lg:col-span-5">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#233A2B]">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-[#1E6F3D] dark:text-[#6EE79D]" />
          <div>
            <h2 className="font-display text-base font-bold">Your Cart</h2>
            <p className="text-[11px] text-slate-500 dark:text-[#9BB5A4]">
              {cart?.restaurant
                ? `${cart.restaurant.name} • ${cart.restaurant.city}`
                : 'Updates automatically as Genie builds your order'}
            </p>
          </div>
        </div>

        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={onClearCart}
            disabled={cartBusy}
            className="text-xs font-semibold text-slate-500 hover:text-red-600 dark:text-[#9BB5A4] dark:hover:text-red-400"
          >
            Clear Cart
          </button>
        )}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {placedOrder && (
          <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-100">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                Order Placed: {placedOrder.id}
              </span>
              <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 font-mono text-[10px] font-bold text-white">
                {placedOrder.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-emerald-800 dark:text-emerald-200">
              ETA: {placedOrder.eta.eta_label}
            </p>
            <button
              type="button"
              onClick={onTrackOrders}
              className="mt-3 w-full rounded-xl bg-emerald-800 py-2 text-xs font-bold text-white hover:bg-emerald-900"
            >
              Track Live Simulated Delivery
            </button>
          </div>
        )}

        {cartError && (
          <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
            {cartError}
          </div>
        )}

        {!cart || cart.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center dark:border-[#284231] dark:bg-[#0E1A12]/60">
            <ShoppingBag className="mx-auto h-8 w-8 text-slate-400 dark:text-[#7A9684]" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-[#C8DDD0]">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-[#9BB5A4]">
              Ask Genie to recommend safe dishes or add items from Restaurant Discovery.
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              {cart.items.map((item) => (
                <div
                  key={item.dish_id}
                  className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-[#233A2B] dark:bg-[#182B1F]/70"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            item.veg_type === 'veg'
                              ? 'bg-emerald-600'
                              : item.veg_type === 'egg'
                                ? 'bg-amber-500'
                                : 'bg-red-600'
                          }`}
                        />
                        <span className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                          {item.name}
                        </span>
                        {item.jain_friendly && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Jain
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] text-slate-500 dark:text-[#9BB5A4]">
                        <span className="font-mono">{item.dish_id}</span>
                        <span>• Spice {item.spice_level}/5</span>
                        <span>• {item.prep_minutes}m prep</span>
                        {item.allergens.length > 0 && (
                          <span className="text-amber-700 dark:text-amber-300">
                            • Allergens: {item.allergens.join(', ')}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-sm font-bold">₹{item.line_total}</span>
                  </div>

                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                      ₹{item.unit_price} each
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#122017] dark:hover:bg-[#1F3627]"
                      >
                        {item.quantity === 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#122017] dark:hover:bg-[#1F3627]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-2 dark:border-[#233A2B] dark:bg-[#0E1A12]">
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
                <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                  {cart.pricing.delivery_fee === 0 ? 'FREE' : `₹${cart.pricing.delivery_fee}`}
                </span>
              </div>
              <div className="flex justify-between text-slate-600 dark:text-[#9BB5A4]">
                <span>GST (5%)</span>
                <span className="font-mono font-semibold text-[#152218] dark:text-[#ECF5EE]">
                  ₹{cart.pricing.taxes}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#152218] dark:border-[#233A2B] dark:text-[#ECF5EE]">
                <span>Total Payable</span>
                <span className="font-mono">₹{cart.pricing.total}</span>
              </div>

              {cart.eta && (
                <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] text-slate-700 dark:bg-[#182B1F] dark:text-[#C8DDD0]">
                  <Clock className="h-3.5 w-3.5 text-slate-500 dark:text-[#6EE79D]" />
                  <span>{cart.eta.eta_label}</span>
                </div>
              )}

              {cart.budget.limit !== null && (
                <div
                  className={`rounded-xl px-3 py-2 text-[11px] font-medium ${
                    cart.budget.within_budget
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-[#6EE79D]'
                      : 'bg-red-50 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                  }`}
                >
                  Budget Cap: ₹{cart.budget.limit} •{' '}
                  {cart.budget.within_budget
                    ? `₹${cart.budget.remaining} remaining`
                    : `Exceeds budget by ₹${Math.abs(cart.budget.remaining ?? 0)}`}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] leading-relaxed text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
                Allergen & Kitchen Notice
              </div>
              <p className="mt-1">{cart.safety_disclosures[0]}</p>
            </div>

            {preview && (
              <div
                ref={previewCardRef}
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
                      onChange={(e) => onConfirmHighValueChange(e.target.checked)}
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
                    cartBusy ||
                    (preview.requires_high_value_reconfirmation && !confirmHighValue)
                  }
                  onClick={onPlaceOrder}
                  className="mt-3 w-full rounded-xl bg-[#1BA672] py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Confirm & Place Order (₹{preview.cart.pricing.total})
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {cart && cart.items.length > 0 && !preview && (
        <div className="border-t border-slate-200 bg-white p-4 dark:border-[#233A2B] dark:bg-[#122017]">
          <button
            type="button"
            disabled={cartBusy}
            onClick={onPreviewOrder}
            className="w-full rounded-xl bg-[#1E6F3D] py-3 text-sm font-bold text-white transition hover:bg-[#16572F] disabled:opacity-50 dark:bg-[#238649]"
          >
            {cartBusy ? 'Checking Availability & Safety...' : 'Review Order & Confirm'}
          </button>
        </div>
      )}
    </aside>
  );
}
