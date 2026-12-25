import type { DatabaseClient } from '@twiggy/database';
import {
  sanitizeRestaurantDescription,
  validateDishForUser,
} from '@twiggy/safety-engine';
import {
  computeDeliveryEta,
  computePricingBreakdown,
  normalizeCity,
  type Dish,
  type Restaurant,
  type RestaurantWithEta,
  type UserProfile,
  type VegType,
} from '@twiggy/shared';
import { CommerceError } from './errors.js';

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  max_price_band?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  only_open?: boolean;
  veg_only?: boolean;
  jain_only?: boolean;
  max_dish_price?: number;
  min_spice?: number;
  limit?: number;
}

export interface DishWithSafety extends Dish {
  is_safe_for_user: boolean;
  safety_block_reason: string | null;
  eta_minutes: number;
  eta_label: string;
}

function normalizeFoodQuery(raw: string): string {
  const lower = raw.trim().toLowerCase();
  const aliases: Array<[RegExp, string]> = [
    [/\bbiriyani\b/g, 'biryani'],
    [/\bbriyani\b/g, 'biryani'],
    [/\bmandhi\b/g, 'mandi'],
    [/\bdosai\b/g, 'dosa'],
    [/\bparotta\b/g, 'paratha'],
    [/\bchapathi\b/g, 'chapati'],
  ];
  let out = lower;
  for (const [pattern, replacement] of aliases) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export async function searchRestaurants(
  db: DatabaseClient,
  user: UserProfile,
  params: SearchRestaurantsParams = {}
): Promise<RestaurantWithEta[]> {
  const targetCity = params.city ? normalizeCity(params.city) : user.city;
  const conditions: string[] = ['r.city = $1'];
  const values: unknown[] = [targetCity];
  let idx = 2;

  if (params.only_open !== false) {
    conditions.push('r.is_open = TRUE');
  }
  if (params.cuisine) {
    conditions.push(`LOWER(r.cuisine) LIKE $${idx}`);
    values.push(`%${normalizeFoodQuery(params.cuisine)}%`);
    idx++;
  }
  if (params.max_price_band != null) {
    conditions.push(`r.price_band <= $${idx}`);
    values.push(Math.min(4, Math.max(1, Math.round(params.max_price_band))));
    idx++;
  }
  if (params.min_rating != null) {
    conditions.push(`r.rating >= $${idx}`);
    values.push(Math.max(0, Math.min(5, params.min_rating)));
    idx++;
  }
  if (params.query) {
    conditions.push(
      `(LOWER(r.name) LIKE $${idx} OR LOWER(r.cuisine) LIKE $${idx} OR EXISTS (
        SELECT 1 FROM dishes d2 WHERE d2.restaurant_id = r.id AND LOWER(d2.name) LIKE $${idx}
      ))`
    );
    values.push(`%${normalizeFoodQuery(params.query)}%`);
    idx++;
  }

  const sql = `
    SELECT r.*,
      COALESCE((SELECT ROUND(AVG(d.prep_minutes))::INT FROM dishes d WHERE d.restaurant_id = r.id), 18) AS avg_prep
    FROM restaurants r
    WHERE ${conditions.join(' AND ')}
    ORDER BY r.is_open DESC, r.rating DESC, r.id ASC
  `;

  const res = await db.query<Restaurant & { avg_prep: number }>(sql, values);

  // Pre-fetch dishes for the matched restaurants so we can compute accurate safe-dish counts
  const restaurantIds = res.rows.map((r) => r.id);
  const dishesByRestaurant = new Map<string, Dish[]>();

  if (restaurantIds.length > 0) {
    const dishRes = await db.query<Dish>(
      `SELECT * FROM dishes WHERE restaurant_id = ANY($1::TEXT[])`,
      [restaurantIds]
    );
    for (const d of dishRes.rows) {
      const list = dishesByRestaurant.get(d.restaurant_id) ?? [];
      list.push(d);
      dishesByRestaurant.set(d.restaurant_id, list);
    }
  }

  const enriched: RestaurantWithEta[] = [];

  for (const r of res.rows) {
    const restaurantDishes = dishesByRestaurant.get(r.id) ?? [];
    const safeDishes = restaurantDishes.filter((d) => {
      if (params.veg_only && d.veg_type !== 'veg') return false;
      if (params.jain_only && !d.jain_friendly) return false;
      if (params.max_dish_price != null && d.price > params.max_dish_price) return false;
      if (params.min_spice != null && d.spice_level < params.min_spice) return false;
      if (
        params.query &&
        !r.name.toLowerCase().includes(params.query.toLowerCase()) &&
        !r.cuisine.toLowerCase().includes(params.query.toLowerCase()) &&
        !d.name.toLowerCase().includes(params.query.toLowerCase())
      ) {
        return false;
      }
      const decision = validateDishForUser({
        user,
        dish: d,
        restaurant: { id: r.id, name: r.name, is_open: true },
      });
      return decision.allowed;
    });

    // When filtering by dish attributes, skip restaurants with 0 matching safe dishes
    if (
      (params.veg_only ||
        params.jain_only ||
        params.max_dish_price != null ||
        params.min_spice != null) &&
      safeDishes.length === 0
    ) {
      continue;
    }

    const minSafePrep =
      safeDishes.length > 0
        ? Math.min(...safeDishes.map((d) => d.prep_minutes))
        : Number(r.avg_prep || 18);

    const eta = computeDeliveryEta({
      prepMinutes: minSafePrep,
      userLat: user.lat,
      userLng: user.lng,
      restaurantLat: Number(r.lat),
      restaurantLng: Number(r.lng),
    });

    if (params.max_eta_minutes != null && eta.eta_minutes > params.max_eta_minutes) {
      continue;
    }

    const sanitized = sanitizeRestaurantDescription(r.description);

    enriched.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.sanitized,
      sanitized_description: sanitized.sanitized,
      injection_flagged: sanitized.injectionDetected,
      lat: Number(r.lat),
      lng: Number(r.lng),
      rating: Number(r.rating),
      open_hours: r.open_hours,
      is_open: Boolean(r.is_open),
      price_band: Number(r.price_band),
      distance_km: eta.distance_km,
      travel_minutes: eta.travel_minutes,
      estimated_prep_minutes: eta.prep_minutes,
      eta_minutes: eta.eta_minutes,
      eta_label: eta.eta_label,
      safe_dish_count: safeDishes.length,
    });
  }

  // Rank by open status, ETA fit, rating
  enriched.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.eta_minutes - b.eta_minutes;
  });

  const limit = Math.min(50, Math.max(1, params.limit ?? 20));
  return enriched.slice(0, limit);
}

export interface GetMenuParams {
  restaurant_id: string;
  veg_type?: VegType;
  jain_friendly?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  query?: string;
  safe_only?: boolean;
}

export async function getMenu(
  db: DatabaseClient,
  user: UserProfile,
  params: GetMenuParams
): Promise<{
  restaurant: RestaurantWithEta;
  dishes: DishWithSafety[];
  total_matching: number;
  blocked_count: number;
  security_notice: string | null;
}> {
  const restRes = await db.query<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [
    params.restaurant_id.trim(),
  ]);
  if (restRes.rows.length === 0) {
    throw new CommerceError(404, 'RESTAURANT_NOT_FOUND', `Restaurant ${params.restaurant_id} not found.`);
  }
  const r = restRes.rows[0];
  const sanitized = sanitizeRestaurantDescription(r.description);

  const dishRes = await db.query<Dish>(
    `SELECT * FROM dishes WHERE restaurant_id = $1 ORDER BY rating DESC, price ASC, id ASC`,
    [r.id]
  );

  const baseEta = computeDeliveryEta({
    prepMinutes: 15,
    userLat: user.lat,
    userLng: user.lng,
    restaurantLat: Number(r.lat),
    restaurantLng: Number(r.lng),
  });

  let blockedCount = 0;
  const dishes: DishWithSafety[] = [];

  for (const d of dishRes.rows) {
    if (params.veg_type && d.veg_type !== params.veg_type) continue;
    if (params.jain_friendly !== undefined && d.jain_friendly !== params.jain_friendly) continue;
    if (params.max_price != null && d.price > params.max_price) continue;
    if (params.min_spice != null && d.spice_level < params.min_spice) continue;
    if (params.max_spice != null && d.spice_level > params.max_spice) continue;
    if (params.query && !d.name.toLowerCase().includes(params.query.trim().toLowerCase())) continue;

    // Evaluate dish safety against user diet + allergens (separate from restaurant open check so UI/agent sees dish compatibility)
    const decision = validateDishForUser({
      user,
      dish: d,
      restaurant: { id: r.id, name: r.name, is_open: true },
    });

    if (!decision.allowed) {
      blockedCount++;
      if (params.safe_only) continue;
    }

    const dishEta = computeDeliveryEta({
      prepMinutes: d.prep_minutes,
      userLat: user.lat,
      userLng: user.lng,
      restaurantLat: Number(r.lat),
      restaurantLng: Number(r.lng),
    });

    dishes.push({
      ...d,
      allergens: d.allergens ?? [],
      is_safe_for_user: decision.allowed,
      safety_block_reason: decision.allowed ? null : (decision.reason ?? 'Blocked by safety rules'),
      eta_minutes: dishEta.eta_minutes,
      eta_label: dishEta.eta_label,
    });
  }

  return {
    restaurant: {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.sanitized,
      sanitized_description: sanitized.sanitized,
      injection_flagged: sanitized.injectionDetected,
      lat: Number(r.lat),
      lng: Number(r.lng),
      rating: Number(r.rating),
      open_hours: r.open_hours,
      is_open: Boolean(r.is_open),
      price_band: Number(r.price_band),
      distance_km: baseEta.distance_km,
      travel_minutes: baseEta.travel_minutes,
      estimated_prep_minutes: baseEta.prep_minutes,
      eta_minutes: baseEta.eta_minutes,
      eta_label: baseEta.eta_label,
      safe_dish_count: dishes.filter((d) => d.is_safe_for_user).length,
    },
    dishes,
    total_matching: dishes.length,
    blocked_count: blockedCount,
    security_notice: sanitized.injectionDetected
      ? 'Untrusted instruction-like text in this restaurant description was detected and ignored.'
      : null,
  };
}

export interface SearchDishesParams {
  city?: string;
  query?: string;
  cuisine?: string;
  max_total_budget?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  servings?: number;
  limit?: number;
}

export interface DishRecommendation {
  dish: Dish;
  restaurant: RestaurantWithEta;
  quantity: number;
  pricing: ReturnType<typeof computePricingBreakdown>;
  eta_minutes: number;
  eta_label: string;
}

export async function searchSafeDishesWithinConstraints(
  db: DatabaseClient,
  user: UserProfile,
  params: SearchDishesParams
): Promise<DishRecommendation[]> {
  const targetCity = params.city ? normalizeCity(params.city) : user.city;
  const qty = Math.max(1, params.servings ?? 1);

  const sql = `
    SELECT d.*,
      r.name AS r_name, r.city AS r_city, r.cuisine AS r_cuisine, r.description AS r_description,
      r.lat AS r_lat, r.lng AS r_lng, r.rating AS r_rating, r.open_hours AS r_open_hours,
      r.is_open AS r_is_open, r.price_band AS r_price_band
    FROM dishes d
    JOIN restaurants r ON r.id = d.restaurant_id
    WHERE r.city = $1 AND r.is_open = TRUE
  `;

  interface JoinedRow extends Dish {
    r_name: string;
    r_city: string;
    r_cuisine: string;
    r_description: string;
    r_lat: number;
    r_lng: number;
    r_rating: number;
    r_open_hours: string;
    r_is_open: boolean;
    r_price_band: number;
  }

  const res = await db.query<JoinedRow>(sql, [targetCity]);
  const matches: DishRecommendation[] = [];

  for (const row of res.rows) {
    const dish: Dish = {
      id: row.id,
      restaurant_id: row.restaurant_id,
      name: row.name,
      veg_type: row.veg_type,
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens: row.allergens ?? [],
      price: Number(row.price),
      prep_minutes: Number(row.prep_minutes),
      rating: Number(row.rating),
    };

    const decision = validateDishForUser({
      user,
      dish,
      restaurant: { id: row.restaurant_id, name: row.r_name, is_open: Boolean(row.r_is_open) },
    });
    if (!decision.allowed) continue;

    if (params.cuisine && !row.r_cuisine.toLowerCase().includes(params.cuisine.toLowerCase())) {
      continue;
    }
    if (
      params.query &&
      !dish.name.toLowerCase().includes(params.query.toLowerCase()) &&
      !row.r_cuisine.toLowerCase().includes(params.query.toLowerCase())
    ) {
      continue;
    }
    if (params.min_spice != null && dish.spice_level < params.min_spice) continue;
    if (params.max_spice != null && dish.spice_level > params.max_spice) continue;

    const pricing = computePricingBreakdown(dish.price * qty);
    if (params.max_total_budget != null && pricing.total > params.max_total_budget) continue;

    const eta = computeDeliveryEta({
      prepMinutes: dish.prep_minutes,
      userLat: user.lat,
      userLng: user.lng,
      restaurantLat: Number(row.r_lat),
      restaurantLng: Number(row.r_lng),
    });
    if (params.max_eta_minutes != null && eta.eta_minutes > params.max_eta_minutes) continue;

    const sanitized = sanitizeRestaurantDescription(row.r_description);

    matches.push({
      dish,
      restaurant: {
        id: row.restaurant_id,
        name: row.r_name,
        city: row.r_city,
        cuisine: row.r_cuisine,
        description: sanitized.sanitized,
        sanitized_description: sanitized.sanitized,
        injection_flagged: sanitized.injectionDetected,
        lat: Number(row.r_lat),
        lng: Number(row.r_lng),
        rating: Number(row.r_rating),
        open_hours: row.r_open_hours,
        is_open: Boolean(row.r_is_open),
        price_band: Number(row.r_price_band),
        distance_km: eta.distance_km,
        travel_minutes: eta.travel_minutes,
        estimated_prep_minutes: eta.prep_minutes,
        eta_minutes: eta.eta_minutes,
        eta_label: eta.eta_label,
      },
      quantity: qty,
      pricing,
      eta_minutes: eta.eta_minutes,
      eta_label: eta.eta_label,
    });
  }

  matches.sort((a, b) => {
    if (b.dish.rating !== a.dish.rating) return b.dish.rating - a.dish.rating;
    return a.eta_minutes - b.eta_minutes;
  });

  return matches.slice(0, params.limit ?? 15);
}
