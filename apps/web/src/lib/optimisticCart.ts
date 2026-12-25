import type {
  CartItemView,
  CartView,
  DishItem,
  PricingBreakdown,
  RestaurantItem,
} from '../types';
import { api, ApiError } from './api';

const FREE_DELIVERY_THRESHOLD_INR = 199;
const SMALL_ORDER_DELIVERY_FEE_INR = 15;
const TAX_RATE = 0.05;
const DEFAULT_DISCLOSURE =
  'Cross-contamination cannot be ruled out: kitchen preparation surfaces are not independently certified allergen-free.';

export function computeClientPricingBreakdown(subtotal: number): PricingBreakdown {
  const cleanSubtotal = Math.max(0, Math.round(subtotal));
  if (cleanSubtotal === 0) {
    return {
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      currency: 'INR',
      free_delivery_applied: false,
    };
  }
  const freeDeliveryApplied = cleanSubtotal >= FREE_DELIVERY_THRESHOLD_INR;
  const deliveryFee = freeDeliveryApplied ? 0 : SMALL_ORDER_DELIVERY_FEE_INR;
  const taxes = Math.round(cleanSubtotal * TAX_RATE);
  return {
    subtotal: cleanSubtotal,
    delivery_fee: deliveryFee,
    taxes,
    total: cleanSubtotal + deliveryFee + taxes,
    currency: 'INR',
    free_delivery_applied: freeDeliveryApplied,
  };
}

export function buildOptimisticCartFromItems(
  baseCart: CartView,
  nextItems: CartItemView[],
  restaurantOverride?: RestaurantItem
): CartView {
  const filtered = nextItems.filter((item) => item.quantity > 0);
  if (filtered.length === 0) {
    const pricing = computeClientPricingBreakdown(0);
    return {
      ...baseCart,
      restaurant: null,
      items: [],
      item_count: 0,
      pricing,
      eta: null,
      budget: {
        limit: baseCart.budget.limit,
        remaining: baseCart.budget.limit,
        within_budget: true,
      },
    };
  }

  const subtotal = filtered.reduce((acc, item) => acc + item.line_total, 0);
  const pricing = computeClientPricingBreakdown(subtotal);
  const itemCount = filtered.reduce((acc, item) => acc + item.quantity, 0);
  const maxPrep = Math.max(...filtered.map((item) => item.prep_minutes));

  const distanceKm = restaurantOverride?.distance_km ?? baseCart.eta?.distance_km ?? 2.5;
  const travelMinutes = restaurantOverride?.travel_minutes ?? baseCart.eta?.travel_minutes ?? 10;
  const etaMinutes = maxPrep + travelMinutes;

  const limit = baseCart.budget.limit;
  const remaining = limit !== null ? limit - pricing.total : null;
  const withinBudget = limit === null ? true : pricing.total <= limit;

  return {
    ...baseCart,
    restaurant: restaurantOverride
      ? {
          id: restaurantOverride.id,
          name: restaurantOverride.name,
          city: restaurantOverride.city,
          cuisine: restaurantOverride.cuisine,
          is_open: restaurantOverride.is_open,
          rating: restaurantOverride.rating,
        }
      : baseCart.restaurant,
    items: filtered,
    item_count: itemCount,
    pricing,
    eta: {
      prep_minutes: maxPrep,
      distance_km: distanceKm,
      travel_minutes: travelMinutes,
      eta_minutes: etaMinutes,
      eta_label: `~${etaMinutes} min`,
    },
    budget: {
      limit,
      remaining,
      within_budget: withinBudget,
    },
  };
}

export function applyOptimisticQuantity(
  cart: CartView,
  dishId: string,
  nextQty: number
): CartView {
  const cleanQty = Math.max(0, Math.min(50, Math.round(nextQty)));
  const nextItems =
    cleanQty <= 0
      ? cart.items.filter((i) => i.dish_id !== dishId)
      : cart.items.map((i) =>
          i.dish_id === dishId
            ? { ...i, quantity: cleanQty, line_total: i.unit_price * cleanQty }
            : i
        );
  return buildOptimisticCartFromItems(cart, nextItems);
}

export function applyOptimisticAddDish(
  cart: CartView | null,
  userId: string,
  dish: DishItem,
  restaurant: RestaurantItem,
  quantity = 1,
  budgetLimit: number | null = null
): CartView {
  const baseCart: CartView = cart ?? {
    user_id: userId,
    restaurant: null,
    items: [],
    item_count: 0,
    pricing: computeClientPricingBreakdown(0),
    eta: null,
    budget: {
      limit: budgetLimit,
      remaining: budgetLimit,
      within_budget: true,
    },
    safety_disclosures: [DEFAULT_DISCLOSURE],
  };

  const existing = baseCart.items.find((i) => i.dish_id === dish.id);
  const nextItems: CartItemView[] = existing
    ? baseCart.items.map((i) =>
        i.dish_id === dish.id
          ? {
              ...i,
              quantity: Math.min(50, i.quantity + quantity),
              line_total: i.unit_price * Math.min(50, i.quantity + quantity),
            }
          : i
      )
    : [
        ...baseCart.items,
        {
          dish_id: dish.id,
          name: dish.name,
          veg_type: dish.veg_type,
          jain_friendly: dish.jain_friendly,
          spice_level: dish.spice_level,
          allergens: dish.allergens,
          unit_price: dish.price,
          quantity,
          line_total: dish.price * quantity,
          prep_minutes: dish.prep_minutes,
          special_instructions: null,
        },
      ];

  return buildOptimisticCartFromItems(baseCart, nextItems, restaurant);
}

// Single-flight coalescing sync per dish so rapid + / - clicks update UI in 0ms
// and never suffer stale out-of-order HTTP responses overwriting newer clicks.
interface DishSyncState {
  epoch: number;
  inFlight: boolean;
  latestQty: number;
  rollbackCart: CartView;
  onSync: (cart: CartView) => void;
  onError: (err: unknown) => void;
}

const dishSyncMap = new Map<string, DishSyncState>();
const activeAddPromises = new Map<string, Promise<unknown>>();
let globalCartEpoch = 0;

export function bumpCartMutationEpoch(): number {
  globalCartEpoch += 1;
  return globalCartEpoch;
}

async function flushDishSync(dishId: string): Promise<void> {
  const state = dishSyncMap.get(dishId);
  if (!state || state.inFlight) return;

  state.inFlight = true;
  while (true) {
    // Wait for any in-flight addToCart on this dish so the row exists before PUT/DELETE runs
    const pendingAdd = activeAddPromises.get(dishId);
    if (pendingAdd) {
      await pendingAdd.catch(() => {});
    }

    const targetQty = state.latestQty;
    const sentEpoch = state.epoch;
    const sentGlobalEpoch = globalCartEpoch;

    try {
      const res = await api.updateCartItem(dishId, targetQty);
      if (state.epoch === sentEpoch && globalCartEpoch === sentGlobalEpoch) {
        state.onSync(res.cart);
        break;
      }
      if (globalCartEpoch !== sentGlobalEpoch) {
        break;
      }
      // User clicked again while request was in flight; loop and sync latestQty
    } catch (err) {
      if (state.epoch === sentEpoch && globalCartEpoch === sentGlobalEpoch) {
        state.onSync(state.rollbackCart);
        state.onError(err);
      }
      break;
    }
  }

  state.inFlight = false;
  if (dishSyncMap.get(dishId)?.epoch === state.epoch) {
    dishSyncMap.delete(dishId);
  } else {
    void flushDishSync(dishId);
  }
}

export function optimisticUpdateQuantity(params: {
  cart: CartView;
  dishId: string;
  nextQty: number;
  setCartDirect: (cart: CartView) => void;
  onServerSynced?: (cart: CartView) => void;
  onError?: (err: unknown) => void;
}): CartView {
  const { cart, dishId, nextQty, setCartDirect, onServerSynced, onError } = params;
  const cleanQty = Math.max(0, Math.min(50, Math.round(nextQty)));
  const optimistic = applyOptimisticQuantity(cart, dishId, cleanQty);
  setCartDirect(optimistic);

  const myGlobalEpoch = bumpCartMutationEpoch();
  const existing = dishSyncMap.get(dishId);
  if (existing) {
    existing.epoch += 1;
    existing.latestQty = cleanQty;
    existing.onSync = (synced) => {
      if (globalCartEpoch === myGlobalEpoch) {
        setCartDirect(synced);
        onServerSynced?.(synced);
      }
    };
    existing.onError = (err) => {
      onError?.(err);
    };
  } else {
    dishSyncMap.set(dishId, {
      epoch: 1,
      inFlight: false,
      latestQty: cleanQty,
      rollbackCart: cart,
      onSync: (synced) => {
        if (globalCartEpoch === myGlobalEpoch) {
          setCartDirect(synced);
          onServerSynced?.(synced);
        }
      },
      onError: (err) => {
        onError?.(err);
      },
    });
  }

  void flushDishSync(dishId);
  return optimistic;
}

export async function optimisticClearCart(params: {
  cart: CartView;
  setCartDirect: (cart: CartView) => void;
  onError?: (err: unknown) => void;
}): Promise<boolean> {
  const { cart, setCartDirect, onError } = params;
  dishSyncMap.clear();
  const epoch = bumpCartMutationEpoch();
  const cleared = buildOptimisticCartFromItems(cart, []);
  setCartDirect(cleared);

  try {
    const res = await api.clearCart();
    if (globalCartEpoch === epoch) {
      setCartDirect(res.cart);
    }
    return true;
  } catch (err) {
    if (globalCartEpoch === epoch) {
      setCartDirect(cart);
    }
    onError?.(err);
    return false;
  }
}

export async function optimisticAddDish(params: {
  cart: CartView | null;
  userId: string;
  dish: DishItem;
  restaurant: RestaurantItem;
  quantity?: number;
  budgetLimit?: number | null;
  replaceCart?: boolean;
  setCartDirect: (cart: CartView | null) => void;
  onConflict?: () => void;
  onSuccess?: (cart: CartView) => void;
  onError?: (message: string) => void;
}): Promise<CartView | null> {
  const {
    cart,
    userId,
    dish,
    restaurant,
    quantity = 1,
    budgetLimit = null,
    replaceCart = false,
    setCartDirect,
    onConflict,
    onSuccess,
    onError,
  } = params;

  const canOptimisticallyApply =
    dish.is_safe_for_user &&
    restaurant.is_open &&
    (!cart?.restaurant || cart.restaurant.id === restaurant.id || replaceCart);

  const prevCart = cart;
  const epoch = bumpCartMutationEpoch();

  if (canOptimisticallyApply) {
    const baseForOptimistic =
      replaceCart && cart?.restaurant && cart.restaurant.id !== restaurant.id
        ? buildOptimisticCartFromItems(cart, [])
        : cart;
    const optimistic = applyOptimisticAddDish(
      baseForOptimistic,
      userId,
      dish,
      restaurant,
      quantity,
      budgetLimit
    );
    setCartDirect(optimistic);
  }

  const reqPromise = api.addToCart({
    dish_id: dish.id,
    quantity,
    replace_cart: replaceCart,
  });
  activeAddPromises.set(dish.id, reqPromise);

  try {
    const res = await reqPromise;
    if (globalCartEpoch === epoch) {
      setCartDirect(res.cart);
    }
    onSuccess?.(res.cart);
    return res.cart;
  } catch (err) {
    if (canOptimisticallyApply && globalCartEpoch === epoch) {
      setCartDirect(prevCart);
    }
    if (err instanceof ApiError && err.code === 'CONFLICT_RESTAURANT' && onConflict) {
      onConflict();
      return null;
    }
    const message = err instanceof Error ? err.message : 'Unable to add item to cart.';
    onError?.(message);
    return null;
  } finally {
    if (activeAddPromises.get(dish.id) === reqPromise) {
      activeAddPromises.delete(dish.id);
    }
  }
}
