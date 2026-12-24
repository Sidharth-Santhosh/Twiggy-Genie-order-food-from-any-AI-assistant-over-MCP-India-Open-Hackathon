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

export async function viewCart(
  db: DatabaseClient,
  user: UserProfile,
  budgetLimitOverride?: number | null
): Promise<CartView> {
  const cartRes = await db.query<{ user_id: string; restaurant_id: string | null }>(
    `SELECT user_id, restaurant_id FROM carts WHERE user_id = $1`,
    [user.id]
  );

  const restaurantId = cartRes.rows[0]?.restaurant_id ?? null;

  let restaurant: Restaurant | null = null;
  if (restaurantId) {
    const restRes = await db.query<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [
      restaurantId,
    ]);
    restaurant = restRes.rows[0] ?? null;
  }

  const itemsRes = await db.query<CartRowJoined>(
    `SELECT ci.dish_id, ci.quantity, ci.special_instructions,
            d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens,
            d.price, d.prep_minutes, d.rating, d.restaurant_id
     FROM cart_items ci
     JOIN dishes d ON d.id = ci.dish_id
     WHERE ci.user_id = $1
     ORDER BY ci.created_at ASC, ci.dish_id ASC`,
    [user.id]
  );

  const items: CartItemView[] = itemsRes.rows.map((row) => ({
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

  const dishRes = await db.query<Dish>('SELECT * FROM dishes WHERE id = $1', [
    params.dish_id.trim(),
  ]);
  if (dishRes.rows.length === 0) {
    throw new CommerceError(404, 'DISH_NOT_FOUND', `Dish ${params.dish_id} not found.`);
  }
  const dish = dishRes.rows[0];

  const restRes = await db.query<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [
    dish.restaurant_id,
  ]);
  if (restRes.rows.length === 0) {
    throw new CommerceError(404, 'RESTAURANT_NOT_FOUND', 'Dish restaurant not found.');
  }
  const restaurant = restRes.rows[0];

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

  await db.withTransaction(async (tx) => {
    const cartRes = await tx.query<{ restaurant_id: string | null }>(
      `SELECT restaurant_id FROM carts WHERE user_id = $1`,
      [user.id]
    );
    const currentRestaurantId = cartRes.rows[0]?.restaurant_id ?? null;

    if (
      currentRestaurantId &&
      currentRestaurantId !== restaurant.id
    ) {
      const existingCountRes = await tx.query<{ count: string | number }>(
        `SELECT COUNT(*) AS count FROM cart_items WHERE user_id = $1`,
        [user.id]
      );
      const hasItems = Number(existingCountRes.rows[0]?.count ?? 0) > 0;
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

    const existingItem = await tx.query<{ id: string; quantity: number }>(
      `SELECT id, quantity FROM cart_items WHERE user_id = $1 AND dish_id = $2`,
      [user.id, dish.id]
    );

    if (existingItem.rows.length > 0) {
      const nextQty = existingItem.rows[0].quantity + quantity;
      await tx.query(
        `UPDATE cart_items
         SET quantity = $2,
             special_instructions = COALESCE($3, special_instructions),
             updated_at = NOW()
         WHERE id = $1`,
        [existingItem.rows[0].id, nextQty, params.special_instructions ?? null]
      );
    } else {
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
  });

  return viewCart(db, user);
}

export async function updateCartItem(
  db: DatabaseClient,
  user: UserProfile,
  params: { dish_id: string; quantity: number; special_instructions?: string }
): Promise<CartView> {
  const dishId = params.dish_id.trim();
  const quantity = Math.round(params.quantity);

  await db.withTransaction(async (tx) => {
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

    const remaining = await tx.query<{ count: string | number }>(
      `SELECT COUNT(*) AS count FROM cart_items WHERE user_id = $1`,
      [user.id]
    );
    if (Number(remaining.rows[0]?.count ?? 0) === 0) {
      await tx.query(`UPDATE carts SET restaurant_id = NULL, updated_at = NOW() WHERE user_id = $1`, [
        user.id,
      ]);
    }
  });

  return viewCart(db, user);
}

export async function clearCart(db: DatabaseClient, user: UserProfile): Promise<CartView> {
  await db.withTransaction(async (tx) => {
    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    await tx.query(`UPDATE carts SET restaurant_id = NULL, updated_at = NOW() WHERE user_id = $1`, [
      user.id,
    ]);
  });
  return viewCart(db, user);
}
