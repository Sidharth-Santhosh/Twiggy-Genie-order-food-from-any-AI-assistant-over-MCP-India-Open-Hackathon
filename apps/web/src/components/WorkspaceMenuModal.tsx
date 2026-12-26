import {
  AlertTriangle,
  ArrowRight,
  Check,
  Flame,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { CartView, DishItem, RestaurantItem } from '../types';

export function WorkspaceMenuModal({
  selectedMenu,
  menuLoading,
  menuMsg,
  cart,
  quickBusyDishId,
  onClose,
  onDoneFromModal,
  onUpdateQty,
  onQuickAddDish,
}: {
  selectedMenu: {
    restaurant: RestaurantItem;
    dishes: DishItem[];
    security_notice: string | null;
  } | null;
  menuLoading: boolean;
  menuMsg: { type: 'ok' | 'err'; text: string } | null;
  cart: CartView | null;
  quickBusyDishId: string | null;
  onClose: () => void;
  onDoneFromModal: () => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onQuickAddDish: (dishId: string) => void;
}) {
  if (!selectedMenu && !menuLoading) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-[#152218] shadow-2xl dark:border-[#233A2B] dark:bg-[#122017] dark:text-[#ECF5EE]">
        {menuLoading || !selectedMenu ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1E6F3D] dark:border-[#4ADE80] border-t-transparent" />
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-[#233A2B]">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#E7F3EA] px-2 py-0.5 font-mono text-xs font-bold text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                    {selectedMenu.restaurant.id}
                  </span>
                  <h2 className="font-display text-xl font-bold">
                    {selectedMenu.restaurant.name}
                  </h2>
                  {!selectedMenu.restaurant.is_open && (
                    <span className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      CLOSED
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#9BB5A4]">
                  {selectedMenu.restaurant.cuisine} • {selectedMenu.restaurant.eta_label}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:text-[#9BB5A4] dark:hover:bg-[#182B1F]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto bg-[#F2F7F3] p-6 dark:bg-[#0B150E]">
              {selectedMenu.security_notice && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
                  <span>{selectedMenu.security_notice}</span>
                </div>
              )}

              {menuMsg && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${
                    menuMsg.type === 'ok'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200'
                  }`}
                >
                  <span>{menuMsg.text}</span>
                  {menuMsg.type === 'ok' && cart && cart.items.length > 0 && (
                    <button
                      type="button"
                      onClick={onDoneFromModal}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#1E6F3D] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#16572F] dark:bg-[#238649]"
                    >
                      Done • View Bill
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}

              {selectedMenu.dishes.map((d) => {
                const qtyInCart = cart?.items.find((item) => item.dish_id === d.id)?.quantity ?? 0;
                const isBusy = quickBusyDishId === d.id;
                return (
                  <div
                    key={d.id}
                    className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                      d.is_safe_for_user
                        ? 'border-slate-200 bg-white dark:border-[#233A2B] dark:bg-[#122017]'
                        : 'border-red-200 bg-red-50/50 dark:border-red-900/60 dark:bg-red-950/30'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            d.veg_type === 'veg'
                              ? 'bg-emerald-600'
                              : d.veg_type === 'egg'
                                ? 'bg-amber-500'
                                : 'bg-red-600'
                          }`}
                        />
                        <span className="font-bold">{d.name}</span>
                        {d.jain_friendly && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            Jain
                          </span>
                        )}
                        {qtyInCart > 0 && (
                          <span className="rounded bg-[#1E6F3D] px-2 py-0.5 font-mono text-[10px] font-bold text-[#E7F3EA] dark:bg-[#238649]">
                            {qtyInCart} in cart
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-[#9BB5A4]">
                        <span className="font-mono font-bold text-[#152218] dark:text-[#ECF5EE]">
                          ₹{d.price}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Flame className="h-3.5 w-3.5 text-orange-500" />
                          Spice {d.spice_level}/5
                        </span>
                        <span>{d.prep_minutes}m prep</span>
                        <span>★ {d.rating}</span>
                        {d.allergens.length > 0 && (
                          <span className="font-medium text-amber-800 dark:text-amber-300">
                            Allergens: {d.allergens.join(', ')}
                          </span>
                        )}
                      </div>

                      {!d.is_safe_for_user && d.safety_block_reason && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          {d.safety_block_reason}
                        </div>
                      )}
                    </div>

                    {qtyInCart > 0 && d.is_safe_for_user && selectedMenu.restaurant.is_open ? (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#1E6F3D]/30 bg-[#E7F3EA] px-2 py-1 dark:border-[#4ADE80]/30 dark:bg-[#183824]">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(d.id, qtyInCart - 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-white text-[#152218] transition hover:bg-slate-100 dark:bg-[#122017] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
                          title={qtyInCart === 1 ? 'Remove from cart' : 'Decrease quantity'}
                        >
                          {qtyInCart === 1 ? (
                            <Trash2 className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                          ) : (
                            <Minus className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="w-6 text-center font-mono text-xs font-bold text-[#1E6F3D] dark:text-[#6EE79D]">
                          {qtyInCart}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(d.id, qtyInCart + 1)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E6F3D] text-white transition hover:bg-[#16572F] dark:bg-[#238649]"
                          title="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onQuickAddDish(d.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition disabled:opacity-50 ${
                          d.is_safe_for_user && selectedMenu.restaurant.is_open
                            ? 'bg-[#1E6F3D] text-white hover:bg-[#16572F] dark:bg-[#238649]'
                            : 'border border-red-300 bg-white text-red-700 hover:bg-red-50 dark:border-red-800 dark:bg-[#182B1F] dark:text-red-300'
                        }`}
                      >
                        {d.is_safe_for_user ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        Add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {cart && cart.items.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4 dark:border-[#233A2B] dark:bg-[#122017]">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                      {cart.items.reduce((s, item) => s + item.quantity, 0)} item(s) • ₹
                      {cart.pricing.total}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                      {cart.restaurant?.name ?? 'Ready in cart'} • Includes delivery & GST
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onDoneFromModal}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1BA672] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <Check className="h-4 w-4" />
                  Done — View Bill & Preview
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
