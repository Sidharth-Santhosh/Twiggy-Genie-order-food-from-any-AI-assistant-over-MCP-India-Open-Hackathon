import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Clock,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import type { DishItem, RestaurantItem } from '../types';
import { CuisineImage } from '../components/FoodVisual';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const CUISINES = [
  '',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
];

export function RestaurantsPage() {
  const { user, cart, setCartDirect } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const handleDoneToPreview = () => {
    setSelectedMenu(null);
    navigate('/workspace?preview=1');
  };

  const cartItemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  const [city, setCity] = useState(searchParams.get('city') || user?.city || 'Bengaluru');
  const [cuisine, setCuisine] = useState('');
  const [query, setQuery] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxPriceBand, setMaxPriceBand] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [showClosed, setShowClosed] = useState(true);

  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: RestaurantItem;
    dishes: DishItem[];
    security_notice: string | null;
  } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.searchRestaurants({
        city,
        cuisine: cuisine || undefined,
        query: query.trim() || undefined,
        veg_only: vegOnly || undefined,
        jain_only: jainOnly || undefined,
        max_price_band: maxPriceBand ? Number(maxPriceBand) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        max_eta_minutes: maxEta ? Number(maxEta) : undefined,
        only_open: !showClosed,
        limit: 50,
      });
      setRestaurants(res.restaurants);
    } finally {
      setLoading(false);
    }
  }, [city, cuisine, query, vegOnly, jainOnly, maxPriceBand, minRating, maxEta, showClosed]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const openMenu = async (restaurantId: string) => {
    setMenuLoading(true);
    setActionMsg(null);
    try {
      const res = await api.getMenu(restaurantId);
      setSelectedMenu(res);
    } finally {
      setMenuLoading(false);
    }
  };

  useEffect(() => {
    const highlight = searchParams.get('highlight');
    if (highlight) {
      void openMenu(highlight);
    }
  }, [searchParams]);

  const handleAddDish = async (dishId: string) => {
    setActionMsg(null);
    try {
      const res = await api.addToCart({ dish_id: dishId, quantity: 1 });
      setCartDirect(res.cart);
      setActionMsg({ type: 'ok', text: `Added ${dishId} to cart (Total ₹${res.cart.pricing.total}).` });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'CONFLICT_RESTAURANT') {
        const res = await api.addToCart({ dish_id: dishId, quantity: 1, replace_cart: true });
        setCartDirect(res.cart);
        setActionMsg({
          type: 'ok',
          text: `Switched restaurant and added ${dishId} to cart.`,
        });
        return;
      }
      setActionMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Sign in to add items to your cart.',
      });
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#FAF8F3]">
            Restaurant Discovery
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Explore 120 curated kitchens across 6 cities with live prep + delivery ETA and allergen
            filtering.
          </p>
        </div>
        <div className="font-mono text-xs text-[#B9FF3B]">
          {restaurants.length} restaurant(s) matching filters
        </div>
      </div>

      {/* Filters */}
      <div className="mt-6 grid gap-3 rounded-2xl border border-white/10 bg-[#0E162E] p-4 md:grid-cols-6">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search restaurant or dish (e.g. Dosa, Biryani)..."
            className="w-full rounded-xl border border-white/10 bg-[#070B19] py-2.5 pl-9 pr-3 text-xs text-[#FAF8F3] outline-none focus:border-[#B9FF3B]"
          />
        </div>

        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B19] px-3 py-2.5 text-xs text-[#FAF8F3]"
        >
          {CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B19] px-3 py-2.5 text-xs text-[#FAF8F3]"
        >
          {CUISINES.map((c) => (
            <option key={c || 'all'} value={c}>
              {c || 'All Cuisines'}
            </option>
          ))}
        </select>

        <select
          value={maxPriceBand}
          onChange={(e) => setMaxPriceBand(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B19] px-3 py-2.5 text-xs text-[#FAF8F3]"
        >
          <option value="">Any Price Band</option>
          <option value="1">₹ Budget (Band 1)</option>
          <option value="2">₹₹ Moderate (≤ 2)</option>
          <option value="3">₹₹₹ Premium (≤ 3)</option>
        </select>

        <input
          type="number"
          min={15}
          placeholder="Max ETA (mins)"
          value={maxEta}
          onChange={(e) => setMaxEta(e.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B19] px-3 py-2.5 text-xs text-[#FAF8F3]"
        />

        <div className="flex flex-wrap items-center gap-4 pt-1 md:col-span-6">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
            Veg-friendly
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={jainOnly} onChange={(e) => setJainOnly(e.target.checked)} />
            Jain-friendly
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={showClosed}
              onChange={(e) => setShowClosed(e.target.checked)}
            />
            Include Closed Kitchens
          </label>
          <select
            value={minRating}
            onChange={(e) => setMinRating(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#070B19] px-2.5 py-1 text-xs text-slate-200"
          >
            <option value="">Any Rating</option>
            <option value="4.5">4.5★ & up</option>
            <option value="4.0">4.0★ & up</option>
            <option value="3.5">3.5★ & up</option>
          </select>
        </div>
      </div>

      {/* Grid */}
      {loading ? (
        <div className="mt-12 flex justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#B9FF3B] border-t-transparent" />
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r.id)}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-[#0E162E] text-left transition hover:border-[#B9FF3B]/50"
            >
              <div className="relative h-40 overflow-hidden bg-slate-900">
                <CuisineImage
                  cuisine={r.cuisine}
                  alt={r.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute left-3 top-3 flex items-center gap-2">
                  <span className="rounded-lg bg-[#070B19]/85 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#B9FF3B]">
                    {r.id} • {r.cuisine}
                  </span>
                  {!r.is_open && (
                    <span className="rounded-lg bg-red-600 px-2 py-1 font-mono text-[10px] font-bold text-white">
                      CLOSED
                    </span>
                  )}
                </div>
                {r.injection_flagged && (
                  <span className="absolute right-3 top-3 rounded-lg bg-amber-500 px-2 py-1 font-mono text-[10px] font-bold text-[#070B19]">
                    SAFETY FILTERED
                  </span>
                )}
              </div>

              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-lg font-bold text-[#FAF8F3]">{r.name}</h3>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                    <Star className="h-3.5 w-3.5 fill-emerald-400 text-emerald-400" />
                    {r.rating.toFixed(1)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                  {r.sanitized_description ?? r.description}
                </p>
                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-[#B9FF3B]" />
                    {r.eta_minutes}m ({r.distance_km} km)
                  </span>
                  <span className="font-mono text-slate-400">
                    {r.safe_dish_count ?? 0} safe dishes
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Menu Modal */}
      {(selectedMenu || menuLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#FAF8F3] text-[#0B1224] shadow-2xl">
            {menuLoading || !selectedMenu ? (
              <div className="flex h-64 items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#070B19] border-t-transparent" />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-[#070B19] px-2 py-0.5 font-mono text-xs font-bold text-[#B9FF3B]">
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
                    <p className="mt-1 text-xs text-slate-600">
                      {selectedMenu.restaurant.cuisine} • {selectedMenu.restaurant.eta_label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMenu(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-6">
                  {selectedMenu.security_notice && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                      <span>{selectedMenu.security_notice}</span>
                    </div>
                  )}

                  {actionMsg && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${
                        actionMsg.type === 'ok'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                          : 'border-red-300 bg-red-50 text-red-900'
                      }`}
                    >
                      <span>{actionMsg.text}</span>
                      {actionMsg.type === 'ok' && cartItemCount > 0 && (
                        <button
                          type="button"
                          onClick={handleDoneToPreview}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#070B19] px-3 py-1.5 text-[11px] font-bold text-[#B9FF3B] hover:bg-[#111936]"
                        >
                          Done • View Bill
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {selectedMenu.dishes.map((d) => {
                    const qtyInCart = cart?.items.find((item) => item.dish_id === d.id)?.quantity ?? 0;
                    return (
                    <div
                      key={d.id}
                      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                        d.is_safe_for_user
                          ? 'border-slate-200 bg-white'
                          : 'border-red-200 bg-red-50/50'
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
                          <span className="font-mono text-[11px] text-slate-400">{d.id}</span>
                          {d.jain_friendly && (
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                              Jain
                            </span>
                          )}
                          {qtyInCart > 0 && (
                            <span className="rounded bg-[#070B19] px-2 py-0.5 font-mono text-[10px] font-bold text-[#B9FF3B]">
                              {qtyInCart} in cart
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                          <span className="font-mono font-bold text-[#0B1224]">₹{d.price}</span>
                          <span className="inline-flex items-center gap-1">
                            <Flame className="h-3.5 w-3.5 text-orange-500" />
                            Spice {d.spice_level}/5
                          </span>
                          <span>{d.prep_minutes}m prep</span>
                          <span>★ {d.rating}</span>
                          {d.allergens.length > 0 && (
                            <span className="font-medium text-amber-800">
                              Allergens: {d.allergens.join(', ')}
                            </span>
                          )}
                        </div>

                        {!d.is_safe_for_user && d.safety_block_reason && (
                          <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-700">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            {d.safety_block_reason}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleAddDish(d.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                          d.is_safe_for_user && selectedMenu.restaurant.is_open
                            ? 'bg-[#070B19] text-[#B9FF3B] hover:bg-[#111936]'
                            : 'border border-red-300 bg-white text-red-700 hover:bg-red-50'
                        }`}
                      >
                        {d.is_safe_for_user ? (
                          <ShieldCheck className="h-3.5 w-3.5" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        {qtyInCart > 0 ? `Add More (${qtyInCart})` : 'Add'}
                      </button>
                    </div>
                    );
                  })}
                </div>

                {cart && cartItemCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#070B19] text-[#B9FF3B]">
                        <ShoppingBag className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#0B1224]">
                          {cartItemCount} item(s) • ₹{cart.pricing.total}
                        </div>
                        <div className="text-xs text-slate-500">
                          {cart.restaurant?.name ?? 'Ready in cart'} • Includes delivery & GST
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDoneToPreview}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#070B19] px-5 py-2.5 text-sm font-bold text-[#B9FF3B] shadow-sm transition hover:bg-[#111936]"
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
      )}

      {!selectedMenu && cart && cartItemCount > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 items-center justify-between gap-4 rounded-2xl border border-[#B9FF3B]/40 bg-[#070B19]/95 px-5 py-3.5 text-[#FAF8F3] shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B9FF3B] text-[#070B19]">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold">
                {cartItemCount} item(s) in cart • ₹{cart.pricing.total}
              </div>
              <div className="text-xs text-slate-400">
                {cart.restaurant?.name ?? 'Your selected kitchen'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDoneToPreview}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#B9FF3B] px-4 py-2 text-xs font-bold text-[#070B19] transition hover:bg-[#c8ff66]"
          >
            Done — View Bill
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
