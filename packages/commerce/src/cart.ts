import crypto from 'node:crypto';
import type { DatabaseClient } from '@twiggy/database';
import {
  CROSS_CONTAMINATION_DISCLOSURE,
  validateDishForUser,
} from '@twiggy/safety-engine';
import {
  computeDeliveryEta,
  computePricingBreakdown,
  type CartItemView,
  type CartView,
  type Dish,
  type Restaurant,
  type UserProfile,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';

interface CartRowJoined {
  dish_id: string;
  quantity: number;
  special_instructions: string | null;
  name: string;
  veg_type: Dish['veg_type'];
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  restaurant_id: string;
}

type RestaurantSummaryRow = Pick<
  Restaurant,
  'id' | 'name' | 'city' | 'cuisine' | 'is_open' | 'rating' | 'lat' | 'lng'
>;

function assembleCartView(params: {
  user: UserProfile;
  restaurant: RestaurantSummaryRow | null;
  itemRows: CartRowJoined[];
  budgetLimitOverride?: number | null;
}): CartView {
  const { user, restaurant, itemRows, budgetLimitOverride } = params;
  const items: CartItemView[] = itemRows.map((row) => ({
    dish_id: row.dish_id,
    name: row.name,
    veg_type: row.veg_type,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: Number(row.spice_level),
    allergens: row.allergens ?? [],
    unit_price: Number(row.price),
    quantity: Number(row.quantity),
    line_total: Number(row.price) * Number(row.quantity),
    prep_minutes: Number(row.prep_minutes),
    special_instructions: row.special_instructions,
  }));

  const subtotal = items.reduce((acc, item) => acc + item.line_total, 0);
  const pricing = computePricingBreakdown(subtotal);
  const itemCount = items.reduce((acc, item) => acc + item.quantity, 0);

  const maxPrep =
    items.length > 0 ? Math.max(...items.map((i) => i.prep_minutes)) : 0;

  const eta =
    restaurant && items.length > 0
      ? computeDeliveryEta({
          prepMinutes: maxPrep,
          userLat: user.lat,
          userLng: user.lng,
          restaurantLat: Number(restaurant.lat),
          restaurantLng: Number(restaurant.lng),
        })
      : null;

  const budgetLimit = budgetLimitOverride ?? user.default_budget ?? null;
  const remaining = budgetLimit !== null ? budgetLimit - pricing.total : null;
  const withinBudget = budgetLimit === null ? true : pricing.total <= budgetLimit;

  return {
    user_id: user.id,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          is_open: Boolean(restaurant.is_open),
          rating: Number(restaurant.rating),
        }
      : null,
    items,
    item_count: itemCount,
    pricing,
    eta,
    budget: {
      limit: budgetLimit,
      remaining,
      within_budget: withinBudget,
    },
    safety_disclosures: [CROSS_CONTAMINATION_DISCLOSURE],
  };
}

const CART_ITEMS_SELECT_SQL = `SELECT ci.dish_id, ci.quantity, ci.special_instructions,
            d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens,
            d.price, d.prep_minutes, d.rating, d.restaurant_id
     FROM cart_items ci
     JOIN dishes d ON d.id = ci.dish_id
     WHERE ci.user_id = $1
     ORDER BY ci.created_at ASC, ci.dish_id ASC`;

export async function viewCart(
  db: DatabaseClient,
  user: UserProfile,
  budgetLimitOverride?: number | null
): Promise<CartView> {
  const [cartRes, itemsRes] = await Promise.all([
    db.query<{
      restaurant_id: string | null;
      r_id: string | null;
      r_name: string | null;
      r_city: string | null;
      r_cuisine: string | null;
      r_is_open: boolean | null;
      r_rating: number | null;
      r_lat: number | null;
      r_lng: number | null;
    }>(
      `SELECT c.restaurant_id,
              r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
              r.is_open AS r_is_open, r.rating AS r_rating, r.lat AS r_lat, r.lng AS r_lng
       FROM carts c
       LEFT JOIN restaurants r ON r.id = c.restaurant_id
       WHERE c.user_id = $1`,
      [user.id]
    ),
    db.query<CartRowJoined>(CART_ITEMS_SELECT_SQL, [user.id]),
  ]);

  const row = cartRes.rows[0];
  const restaurant: RestaurantSummaryRow | null =
    row?.r_id && row.r_name !== null
      ? {
          id: row.r_id,
          name: row.r_name,
          city: row.r_city ?? '',
          cuisine: row.r_cuisine ?? '',
          is_open: Boolean(row.r_is_open),
          rating: Number(row.r_rating ?? 0),
          lat: Number(row.r_lat ?? 0),
          lng: Number(row.r_lng ?? 0),
        }
      : null;

  return assembleCartView({
    user,
    restaurant,
    itemRows: itemsRes.rows,
    budgetLimitOverride,
  });
}

export async function addToCart(
  db: DatabaseClient,
  user: UserProfile,
  params: {
    dish_id: string;
    quantity?: number;
    special_instructions?: string;
    replace_cart?: boolean;
  }
): Promise<CartView> {
  const quantity = Math.max(1, Math.round(params.quantity ?? 1));
  if (quantity > 50) {
    throw new CommerceError(400, 'INVALID_QUANTITY', 'Maximum quantity per dish is 50.');
  }

  const joinedRes = await db.query<
    Dish & {
      r_id: string | null;
      r_name: string | null;
      r_city: string | null;
      r_cuisine: string | null;
      r_description: string | null;
      r_lat: number | null;
      r_lng: number | null;
      r_rating: number | null;
      r_open_hours: string | null;
      r_is_open: boolean | null;
      r_price_band: number | null;
    }
  >(
    `SELECT d.*,
            r.id AS r_id, r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine,
            r.description AS r_description, r.lat AS r_lat, r.lng AS r_lng,
            r.rating AS r_rating, r.open_hours AS r_open_hours, r.is_open AS r_is_open,
            r.price_band AS r_price_band
     FROM dishes d
     LEFT JOIN restaurants r ON r.id = d.restaurant_id
     WHERE d.id = $1`,
    [params.dish_id.trim()]
  );
  if (joinedRes.rows.length === 0) {
    throw new CommerceError(404, 'DISH_NOT_FOUND', `Dish ${params.dish_id} not found.`);
  }
  const row = joinedRes.rows[0];
  if (!row.r_id) {
    throw new CommerceError(404, 'RESTAURANT_NOT_FOUND', 'Dish restaurant not found.');
  }

  const dish: Dish = row;
  const restaurant: Restaurant = {
    id: row.r_id,
    name: row.r_name ?? '',
    city: row.r_city ?? '',
    cuisine: row.r_cuisine ?? '',
    description: row.r_description ?? '',
    lat: Number(row.r_lat ?? 0),
    lng: Number(row.r_lng ?? 0),
    rating: Number(row.r_rating ?? 0),
    open_hours: row.r_open_hours ?? '',
    is_open: Boolean(row.r_is_open),
    price_band: Number(row.r_price_band ?? 1),
  };

  // Deterministic server-side safety check (cannot be bypassed by prompt injections)
  const safetyDecision = validateDishForUser({ user, dish, restaurant });
  if (!safetyDecision.allowed) {
    throw new CommerceError(
      422,
      safetyDecision.code ?? 'SAFETY_VIOLATION',
      safetyDecision.reason ?? 'Dish violates your safety or restaurant constraints.',
      {
        dish_id: dish.id,
        dish_name: dish.name,
        restaurant_id: restaurant.id,
        disclosures: safetyDecision.disclosures,
      }
    );
  }

  const itemRows = await db.withTransaction(async (tx) => {
    const cartRes = await tx.query<{
      restaurant_id: string | null;
      has_items: boolean;
    }>(
      `SELECT c.restaurant_id,
              EXISTS(SELECT 1 FROM cart_items ci WHERE ci.user_id = $1) AS has_items
       FROM carts c
       WHERE c.user_id = $1`,
      [user.id]
    );
    const currentRestaurantId = cartRes.rows[0]?.restaurant_id ?? null;

    if (currentRestaurantId && currentRestaurantId !== restaurant.id) {
      const hasItems = Boolean(cartRes.rows[0]?.has_items);
      if (hasItems && !params.replace_cart) {
        throw new CommerceError(
          409,
          'CONFLICT_RESTAURANT',
          `Your cart already contains items from restaurant ${currentRestaurantId}. Clear your cart or set replace_cart=true to order from ${restaurant.name} (${restaurant.id}).`,
          { current_restaurant_id: currentRestaurantId, requested_restaurant_id: restaurant.id }
        );
      }
      if (hasItems && params.replace_cart) {
        await tx.query('DELETE FROM cart_items WHERE user_id = $1', [user.id]);
      }
    }

    await tx.query(
      `INSERT INTO carts (user_id, restaurant_id, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET restaurant_id = EXCLUDED.restaurant_id, updated_at = NOW()`,
      [user.id, restaurant.id]
    );

    const updated = await tx.query<{ id: string }>(
      `UPDATE cart_items
       SET quantity = quantity + $3,
           special_instructions = COALESCE($4, special_instructions),
           updated_at = NOW()
       WHERE user_id = $1 AND dish_id = $2
       RETURNING id`,
      [user.id, dish.id, quantity, params.special_instructions ?? null]
    );

    if (updated.rows.length === 0) {
      await tx.query(
        `INSERT INTO cart_items (id, user_id, dish_id, quantity, special_instructions)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          crypto.randomUUID(),
          user.id,
          dish.id,
          quantity,
          params.special_instructions ?? null,
        ]
      );
    }

    const finalItems = await tx.query<CartRowJoined>(CART_ITEMS_SELECT_SQL, [user.id]);
    return finalItems.rows;
  });

  return assembleCartView({ user, restaurant, itemRows });
}

export async function updateCartItem(
  db: DatabaseClient,
  user: UserProfile,
  params: { dish_id: string; quantity: number; special_instructions?: string }
): Promise<CartView> {
  const dishId = params.dish_id.trim();
  const quantity = Math.round(params.quantity);

  const result = await db.withTransaction(async (tx) => {
    if (quantity <= 0) {
      await tx.query(`DELETE FROM cart_items WHERE user_id = $1 AND dish_id = $2`, [
        user.id,
        dishId,
      ]);
    } else {
      const res = await tx.query<{ id: string }>(
        `UPDATE cart_items
         SET quantity = $3,
             special_instructions = COALESCE($4, special_instructions),
             updated_at = NOW()
         WHERE user_id = $1 AND dish_id = $2
         RETURNING id`,
        [user.id, dishId, quantity, params.special_instructions ?? null]
      );
      if (res.rows.length === 0) {
        throw new CommerceError(404, 'CART_ITEM_NOT_FOUND', `Dish ${dishId} is not in your cart.`);
      }
    }

    const itemsRes = await tx.query<CartRowJoined>(CART_ITEMS_SELECT_SQL, [user.id]);
    if (itemsRes.rows.length === 0) {
      await tx.query(`UPDATE carts SET restaurant_id = NULL, updated_at = NOW() WHERE user_id = $1`, [
        user.id,
      ]);
      return { restaurant: null, itemRows: [] as CartRowJoined[] };
    }

    const restRes = await tx.query<RestaurantSummaryRow>(
      `SELECT id, name, city, cuisine, is_open, rating, lat, lng
       FROM restaurants
       WHERE id = $1`,
      [itemsRes.rows[0].restaurant_id]
    );
    return {
      restaurant: restRes.rows[0] ?? null,
      itemRows: itemsRes.rows,
    };
  });

  return assembleCartView({
    user,
    restaurant: result.restaurant,
    itemRows: result.itemRows,
  });
}

export async function clearCart(db: DatabaseClient, user: UserProfile): Promise<CartView> {
  await db.withTransaction(async (tx) => {
    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    await tx.query(`UPDATE carts SET restaurant_id = NULL, updated_at = NOW() WHERE user_id = $1`, [
      user.id,
    ]);
  });
  return assembleCartView({ user, restaurant: null, itemRows: [] });
}
