import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Flame,
  Minus,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import {
  fetchMenuCached,
  fetchRestaurantsCached,
  getCachedMenu,
  getCachedRestaurants,
  prefetchMenu,
} from '../lib/cache';
import { optimisticAddDish, optimisticUpdateQuantity } from '../lib/optimisticCart';
import type { DishItem, RestaurantItem } from '../types';
import { CuisineImage, FOOD_CATEGORIES } from '../components/FoodVisual';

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
  const catRowRef = useRef<HTMLDivElement>(null);

  const handleDoneToPreview = () => {
    setSelectedMenu(null);
    navigate('/cart?preview=1');
  };

  const cartItemCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  const [city, setCity] = useState(searchParams.get('city') || user?.city || 'Bengaluru');
  const [cuisine, setCuisine] = useState('');
  const initialSearchQuery = searchParams.get('query') || searchParams.get('q') || '';
  const [query, setQuery] = useState(initialSearchQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialSearchQuery);
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [maxPriceBand, setMaxPriceBand] = useState('');
  const [minRating, setMinRating] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [showClosed, setShowClosed] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filterParams = useMemo(
    () => ({
      city,
      cuisine: cuisine || undefined,
      query: debouncedQuery || undefined,
      veg_only: vegOnly || undefined,
      jain_only: jainOnly || undefined,
      max_price_band: maxPriceBand ? Number(maxPriceBand) : undefined,
      min_rating: minRating ? Number(minRating) : undefined,
      max_eta_minutes: maxEta ? Number(maxEta) : undefined,
      only_open: !showClosed,
      limit: 50,
    }),
    [city, cuisine, debouncedQuery, vegOnly, jainOnly, maxPriceBand, minRating, maxEta, showClosed]
  );

  const initialRestaurants = getCachedRestaurants(user?.id, filterParams);
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>(initialRestaurants ?? []);
  const [loading, setLoading] = useState(initialRestaurants === null);

  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: RestaurantItem;
    dishes: DishItem[];
    security_notice: string | null;
  } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadRestaurants = useCallback(async () => {
    const cached = getCachedRestaurants(user?.id, filterParams);
    if (cached) {
      setRestaurants(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const fresh = await fetchRestaurantsCached(user?.id, filterParams);
      setRestaurants(fresh);
    } finally {
      setLoading(false);
    }
  }, [user?.id, filterParams]);

  useEffect(() => {
    void loadRestaurants();
  }, [loadRestaurants]);

  const openMenu = useCallback(
    async (restaurantId: string) => {
      setActionMsg(null);
      const cached = getCachedMenu(user?.id, restaurantId);
      if (cached) {
        setSelectedMenu(cached);
        setMenuLoading(false);
      } else {
        setMenuLoading(true);
      }
      try {
        const res = await fetchMenuCached(user?.id, restaurantId);
        setSelectedMenu(res);
      } catch (err) {
        if (!cached) {
          setActionMsg({
            type: 'err',
            text: err instanceof ApiError ? err.message : 'Could not load restaurant menu.',
          });
        }
      } finally {
        setMenuLoading(false);
      }
    },
    [user?.id]
  );

  useEffect(() => {
    const highlight = searchParams.get('highlight');
    if (highlight) {
      void openMenu(highlight);
    }
  }, [searchParams, openMenu]);

  const handleAddDish = (dish: DishItem) => {
    setActionMsg(null);
    if (!user) {
      setActionMsg({
        type: 'err',
        text: 'Sign in to add items to your cart.',
      });
      return;
    }
    if (!selectedMenu) return;

    const currentQty = cart?.items.find((i) => i.dish_id === dish.id)?.quantity ?? 0;
    if (currentQty > 0 && cart) {
      const updated = optimisticUpdateQuantity({
        cart,
        dishId: dish.id,
        nextQty: currentQty + 1,
        setCartDirect,
        onServerSynced: (synced) => {
          setActionMsg({
            type: 'ok',
            text: `Updated cart (Total ₹${synced.pricing.total}).`,
          });
        },
        onError: (err) => {
          setActionMsg({
            type: 'err',
            text: err instanceof ApiError ? err.message : 'Unable to update cart.',
          });
        },
      });
      setActionMsg({ type: 'ok', text: `Updated cart (Total ₹${updated.pricing.total}).` });
      return;
    }

    if (dish.is_safe_for_user && selectedMenu.restaurant.is_open) {
      const predictedTotal =
        cart && (!cart.restaurant || cart.restaurant.id === selectedMenu.restaurant.id)
          ? Math.round((cart.pricing.subtotal + dish.price) * 1.05) +
            (cart.pricing.subtotal + dish.price >= 199 ? 0 : 15)
          : null;
      if (predictedTotal !== null) {
        setActionMsg({ type: 'ok', text: `Added ${dish.name} to cart (~₹${predictedTotal}).` });
      }
    }

    void optimisticAddDish({
      cart,
      userId: user.id,
      dish,
      restaurant: selectedMenu.restaurant,
      quantity: 1,
      budgetLimit: user.default_budget,
      setCartDirect,
      onConflict: () => {
        void optimisticAddDish({
          cart,
          userId: user.id,
          dish,
          restaurant: selectedMenu.restaurant,
          quantity: 1,
          budgetLimit: user.default_budget,
          replaceCart: true,
          setCartDirect,
          onSuccess: (synced) => {
            setActionMsg({
              type: 'ok',
              text: `Switched kitchen and added item (Total ₹${synced.pricing.total}).`,
            });
          },
          onError: (msg) => setActionMsg({ type: 'err', text: msg }),
        });
      },
      onSuccess: (synced) => {
        setActionMsg({ type: 'ok', text: `Added item to cart (Total ₹${synced.pricing.total}).` });
      },
      onError: (msg) => setActionMsg({ type: 'err', text: msg }),
    });
  };

  const handleStepModalDish = (dishId: string, nextQty: number) => {
    if (!cart) return;
    setActionMsg(null);
    const updated = optimisticUpdateQuantity({
      cart,
      dishId,
      nextQty,
      setCartDirect,
      onServerSynced: (synced) => {
        setActionMsg({
          type: 'ok',
          text:
            synced.item_count > 0
              ? `Updated cart (Total ₹${synced.pricing.total}).`
              : 'Removed item from cart.',
        });
      },
      onError: (err) => {
        setActionMsg({
          type: 'err',
          text: err instanceof ApiError ? err.message : 'Unable to update item quantity.',
        });
      },
    });
    if (updated.item_count === 0) {
      setActionMsg({ type: 'ok', text: 'Removed item from cart.' });
    }
  };

  const scrollCategories = (dir: -1 | 1) => {
    catRowRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-10 xl:px-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#152218] dark:text-[#ECF5EE]">
            Curated Kitchens in {city}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#9BB5A4]">
            Explore 120 kitchens across 6 cities with live prep + delivery ETA and dietary safety
            filtering.
          </p>
        </div>
        <div className="rounded-full bg-[#E7F3EA] px-3.5 py-1 font-mono text-xs font-bold text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
          {restaurants.length} kitchen(s) matching filters
        </div>
      </div>

      {/* Horizontal Scrolling Category Strip */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-[#233A2B] dark:bg-[#122017]">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#9BB5A4]">
            What’s on your mind?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollCategories(-1)}
              aria-label="Scroll categories left"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => scrollCategories(1)}
              aria-label="Scroll categories right"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#284231] dark:bg-[#182B1F] dark:text-[#ECF5EE] dark:hover:bg-[#1F3627]"
            >
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={catRowRef}
          className="no-scrollbar mt-3 flex snap-x gap-4 overflow-x-auto pb-1"
        >
          <button
            type="button"
            onClick={() => setQuery('')}
            className={`flex shrink-0 snap-start flex-col items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
              query === ''
                ? 'border-[#1E6F3D] bg-[#E7F3EA] text-[#1E6F3D] dark:border-[#4ADE80]/60 dark:bg-[#183824] dark:text-[#6EE79D]'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-[#233A2B] dark:bg-[#182B1F] dark:text-[#C8DDD0]'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-sm font-bold text-[#1E6F3D] shadow-xs dark:bg-[#122017] dark:text-[#6EE79D]">
              All
            </div>
            <span>All Dishes</span>
          </button>

          {FOOD_CATEGORIES.map((cat) => {
            const active = query.toLowerCase() === cat.query.toLowerCase();
            return (
              <button
                key={cat.label}
                type="button"
                onClick={() => setQuery(active ? '' : cat.query)}
                className={`flex shrink-0 snap-start flex-col items-center gap-1.5 rounded-2xl border px-3 py-2 text-xs font-semibold transition ${
                  active
                    ? 'border-[#1E6F3D] bg-[#E7F3EA] text-[#1E6F3D] dark:border-[#4ADE80]/60 dark:bg-[#183824] dark:text-[#6EE79D]'
                    : 'border-transparent hover:bg-slate-50 text-slate-700 dark:text-[#C8DDD0] dark:hover:bg-[#182B1F]'
                }`}
              >
                <img
                  src={cat.image}
                  alt={cat.label}
                  className="h-12 w-12 rounded-full object-cover shadow-xs"
                />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filters */}
      <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-[#233A2B] dark:bg-[#122017] md:grid-cols-6">
        <div className="relative md:col-span-2">
          <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-[#7A9684]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search restaurant or dish (e.g. Dosa, Biryani)..."
            className="w-full rounded-xl border border-slate-200 bg-[#F2F7F3] py-2.5 pl-9 pr-3 text-xs text-[#152218] outline-none focus:border-[#1E6F3D] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:placeholder-[#7A9684] dark:focus:border-[#4ADE80]"
          />
        </div>

        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-2.5 text-xs font-medium text-[#152218] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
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
          className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-2.5 text-xs font-medium text-[#152218] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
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
          className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-2.5 text-xs font-medium text-[#152218] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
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
          className="rounded-xl border border-slate-200 bg-[#F2F7F3] px-3 py-2.5 text-xs text-[#152218] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE] dark:placeholder-[#7A9684]"
        />

        <div className="flex flex-wrap items-center gap-4 pt-1 md:col-span-6">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#C8DDD0]">
            <input type="checkbox" checked={vegOnly} onChange={(e) => setVegOnly(e.target.checked)} />
            Veg-friendly
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#C8DDD0]">
            <input type="checkbox" checked={jainOnly} onChange={(e) => setJainOnly(e.target.checked)} />
            Jain-friendly
          </label>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-[#C8DDD0]">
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
            className="rounded-lg border border-slate-200 bg-[#F2F7F3] px-2.5 py-1 text-xs font-medium text-[#152218] dark:border-[#284231] dark:bg-[#0E1A12] dark:text-[#ECF5EE]"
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
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#1E6F3D] dark:border-[#4ADE80] border-t-transparent" />
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r.id)}
              onMouseEnter={() => prefetchMenu(user?.id, r.id)}
              onFocus={() => prefetchMenu(user?.id, r.id)}
              className="group overflow-hidden rounded-3xl border border-[#DDE8E0] bg-white text-left shadow-xs transition duration-150 hover:-translate-y-0.5 hover:border-[#1E6F3D] hover:shadow-md active:scale-[0.99] flex flex-col justify-between dark:border-[#233A2B] dark:bg-[#122017] dark:hover:border-[#4ADE80]"
            >
              <div className="relative h-44 w-full overflow-hidden bg-[#E7F3EA] dark:bg-[#182B1F]">
                <CuisineImage
                  cuisine={r.cuisine}
                  alt={r.name}
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
                <div className="absolute left-3 top-3 flex items-center gap-2">
                  <span className="rounded-full bg-white/95 px-2.5 py-1 font-mono text-[11px] font-bold text-[#152218] shadow-xs dark:bg-[#101D14]/90 dark:text-[#ECF5EE]">
                    {r.id} • {r.cuisine}
                  </span>
                  {!r.is_open && (
                    <span className="rounded-full bg-rose-600 px-2.5 py-1 font-mono text-[10px] font-bold text-white">
                      CLOSED
                    </span>
                  )}
                </div>
                {r.injection_flagged && (
                  <span className="absolute right-3 top-3 rounded-full bg-amber-300 px-2.5 py-1 font-mono text-[10px] font-bold text-[#152218]">
                    SAFETY FILTERED
                  </span>
                )}
                <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2.5 py-1 text-xs font-bold text-[#152218] shadow-sm dark:bg-[#101D14]/90 dark:text-[#ECF5EE]">
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  {r.rating.toFixed(1)}
                </span>
              </div>

              <div className="p-4 flex flex-col flex-1 justify-between w-full">
                <div>
                  <h3 className="truncate font-display text-base font-bold text-[#152218] group-hover:text-[#1E6F3D] transition-colors dark:text-[#ECF5EE] dark:group-hover:text-[#6EE79D]">
                    {r.name}
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-[#55685B] dark:text-[#9BB5A4]">
                    {r.sanitized_description ?? r.description}
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[#EDF3EE] pt-3 text-xs text-[#55685B] dark:border-[#233A2B] dark:text-[#9BB5A4]">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#152218] dark:text-[#ECF5EE]">
                      <Clock className="h-3.5 w-3.5 text-[#1E6F3D] dark:text-[#6EE79D]" />
                      {r.eta_minutes}m
                    </span>
                    <span className="rounded-full bg-[#E7F3EA] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                      {r.safe_dish_count ?? 0} safe
                    </span>
                  </div>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#1E6F3D] text-white transition group-hover:bg-[#16572F] dark:bg-[#238649]">
                    <Plus className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Menu Modal */}
      {(selectedMenu || menuLoading) && (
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
                    <p className="mt-1 text-xs text-slate-500 dark:text-[#9BB5A4]">
                      {selectedMenu.restaurant.cuisine} • {selectedMenu.restaurant.eta_label}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMenu(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-[#9BB5A4] dark:hover:bg-[#182B1F]"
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

                  {actionMsg && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-semibold ${
                        actionMsg.type === 'ok'
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200'
                      }`}
                    >
                      <span>{actionMsg.text}</span>
                      {actionMsg.type === 'ok' && cartItemCount > 0 && (
                        <button
                          type="button"
                          onClick={handleDoneToPreview}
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
                    return (
                      <div
                        key={d.id}
                        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                          d.is_safe_for_user
                            ? 'border-slate-200 bg-white dark:border-[#233A2B] dark:bg-[#122017]'
                            : 'border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/30'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                d.veg_type === 'veg'
                                  ? 'bg-[#1BA672]'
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
                              <span className="rounded bg-[#E7F3EA] px-2 py-0.5 font-mono text-[10px] font-bold text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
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
                              onClick={() => handleStepModalDish(d.id, qtyInCart - 1)}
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
                              onClick={() => handleStepModalDish(d.id, qtyInCart + 1)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1E6F3D] text-white transition hover:bg-[#16572F] dark:bg-[#238649]"
                              title="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAddDish(d)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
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

                {cart && cartItemCount > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-6 py-4 dark:border-[#233A2B] dark:bg-[#122017]">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F3EA] text-[#1E6F3D] dark:bg-[#183824] dark:text-[#6EE79D]">
                        <ShoppingBag className="h-5 w-5" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-[#152218] dark:text-[#ECF5EE]">
                          {cartItemCount} item(s) • ₹{cart.pricing.total}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                          {cart.restaurant?.name ?? 'Ready in cart'} • Includes delivery & GST
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDoneToPreview}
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
      )}

      {!selectedMenu && cart && cartItemCount > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 items-center justify-between gap-4 rounded-2xl border border-[#1E6F3D]/30 bg-white px-5 py-3.5 text-[#152218] shadow-2xl dark:border-[#2A5339] dark:bg-[#122017] dark:text-[#ECF5EE]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E6F3D] text-white dark:bg-[#238649]">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-bold">
                {cartItemCount} item(s) in cart • ₹{cart.pricing.total}
              </div>
              <div className="text-xs text-slate-500 dark:text-[#9BB5A4]">
                {cart.restaurant?.name ?? 'Your selected kitchen'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDoneToPreview}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#1BA672] px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
          >
            Done — View Bill
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
