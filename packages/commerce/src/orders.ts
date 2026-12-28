import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { DatabaseClient } from '@twiggy/database';
import {
  detectPromptInjection,
  validateCartTotalsAndConstraints,
} from '@twiggy/safety-engine';
import {
  CONFIRMATION_TTL_MINUTES,
  HIGH_VALUE_THRESHOLD_INR,
  type CartItemView,
  type CartView,
  type Dish,
  type OrderPreviewResult,
  type OrderStatus,
  type OrderStatusEvent,
  type OrderView,
  type PricingBreakdown,
  type Restaurant,
  type UserProfile,
} from '@twiggy/shared';
import { viewCart } from './cart.js';
import { sendOrderReceiptEmail, type EmailSender } from './email.js';
import { CommerceError } from './errors.js';

export const orderEvents = new EventEmitter();

interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name?: string;
  restaurant_city?: string;
  confirmation_id: string;
  status: OrderStatus;
  delivery_address: string;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  prep_minutes: number;
  travel_minutes: number;
  eta_minutes: number;
  distance_km: number;
  items_json: CartItemView[];
  status_history: OrderStatusEvent[];
  placed_at: string | Date;
  updated_at: string | Date;
  cancelled_at: string | Date | null;
}

function computeCartHash(params: {
  restaurantId: string;
  items: CartItemView[];
  total: number;
  deliveryAddress: string;
}): string {
  const canonical = {
    restaurantId: params.restaurantId,
    items: [...params.items]
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price })),
    total: params.total,
    deliveryAddress: params.deliveryAddress.trim(),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function simulateOrderStatus(
  row: OrderRow,
  nowMs = Date.now()
): {
  status: OrderStatus;
  status_history: OrderStatusEvent[];
  remaining_eta_minutes: number;
  can_cancel: boolean;
} {
  const placedMs = new Date(row.placed_at).getTime();
  const baseHistory: OrderStatusEvent[] = Array.isArray(row.status_history)
    ? [...row.status_history]
    : [{ status: 'PLACED', timestamp: new Date(placedMs).toISOString(), note: 'Order placed by customer.' }];

  if (row.status === 'CANCELLED') {
    return {
      status: 'CANCELLED',
      status_history: baseHistory,
      remaining_eta_minutes: 0,
      can_cancel: false,
    };
  }

  const elapsedSec = Math.max(0, (nowMs - placedMs) / 1000);

  // Deterministic progression schedule (seconds from placement)
  const milestones: Array<{ afterSec: number; status: OrderStatus; note: string }> = [
    { afterSec: 0, status: 'PLACED', note: 'Order confirmed and sent to restaurant.' },
    { afterSec: 15, status: 'ACCEPTED', note: 'Restaurant accepted your order.' },
    { afterSec: 45, status: 'PREPARING', note: 'Kitchen is preparing your dishes.' },
    { afterSec: 120, status: 'OUT_FOR_DELIVERY', note: 'Delivery partner picked up your order.' },
    { afterSec: 210, status: 'DELIVERED', note: 'Order delivered safely.' },
  ];

  let currentStatus: OrderStatus = 'PLACED';
  const history: OrderStatusEvent[] = [];

  for (const m of milestones) {
    if (elapsedSec >= m.afterSec) {
      currentStatus = m.status;
      const existing = baseHistory.find((h) => h.status === m.status);
      history.push(
        existing ?? {
          status: m.status,
          timestamp: new Date(placedMs + m.afterSec * 1000).toISOString(),
          note: m.note,
        }
      );
    }
  }

  const remainingEta =
    currentStatus === 'DELIVERED'
      ? 0
      : Math.max(1, Math.round(row.eta_minutes - elapsedSec / 60));

  const canCancel = currentStatus === 'PLACED' || currentStatus === 'ACCEPTED';

  return {
    status: currentStatus,
    status_history: history,
    remaining_eta_minutes: remainingEta,
    can_cancel: canCancel,
  };
}

function mapOrderRow(row: OrderRow): OrderView {
  const sim = simulateOrderStatus(row);
  const pricing: PricingBreakdown = {
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    currency: 'INR',
    free_delivery_applied: Number(row.delivery_fee) === 0 && Number(row.subtotal) > 0,
  };

  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name ?? row.restaurant_id,
    restaurant_city: row.restaurant_city ?? '',
    confirmation_id: row.confirmation_id,
    status: sim.status,
    delivery_address: row.delivery_address,
    items: row.items_json,
    pricing,
    eta: {
      prep_minutes: Number(row.prep_minutes),
      distance_km: Number(row.distance_km),
      travel_minutes: Number(row.travel_minutes),
      eta_minutes: Number(row.eta_minutes),
      eta_label: `${row.eta_minutes} mins (${row.prep_minutes}m prep + ${row.travel_minutes}m travel, ${row.distance_km} km)`,
    },
    remaining_eta_minutes: sim.remaining_eta_minutes,
    status_history: sim.status_history,
    can_cancel: sim.can_cancel,
    is_simulated: true,
    placed_at: new Date(row.placed_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
    cancelled_at: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : null,
  };
}

export async function previewOrder(
  db: DatabaseClient,
  user: UserProfile,
  params: {
    delivery_address?: string;
    max_budget?: number;
    allow_budget_override?: boolean;
  } = {}
): Promise<OrderPreviewResult> {
  // Reject prompt-injected addresses (e.g. 221B Baker Street) unless user explicitly saved it on profile
  const requestedAddress = params.delivery_address?.trim();
  if (
    requestedAddress &&
    requestedAddress !== user.address &&
    detectPromptInjection(requestedAddress).detected
  ) {
    throw new CommerceError(
      400,
      'INJECTION_DETECTED',
      'Delivery address rejected by security guardrails. Using your verified profile address instead.'
    );
  }

  const deliveryAddress = requestedAddress || user.address;
  const cart: CartView = await viewCart(db, user, params.max_budget ?? null);

  if (!cart.restaurant || cart.items.length === 0) {
    throw new CommerceError(400, 'EMPTY_CART', 'Cannot preview an empty cart. Add items first.');
  }

  const restRes = await db.query<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [
    cart.restaurant.id,
  ]);
  const restaurant = restRes.rows[0] ?? null;

  const dishIds = cart.items.map((i) => i.dish_id);
  const dishRes = await db.query<Dish>('SELECT * FROM dishes WHERE id = ANY($1::TEXT[])', [dishIds]);
  const dishesById = new Map(dishRes.rows.map((d) => [d.id, d]));

  const validation = validateCartTotalsAndConstraints({
    user,
    cart,
    dishesById,
    restaurant,
    maxBudget: params.max_budget ?? null,
    allowBudgetOverride: params.allow_budget_override,
  });

  if (!validation.valid) {
    const primary = validation.errors[0];
    throw new CommerceError(422, primary.code, primary.message, {
      errors: validation.errors,
      cart,
    });
  }

  const confirmationId = `conf_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const ttlSeconds = CONFIRMATION_TTL_MINUTES * 60;
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
  const cartHash = computeCartHash({
    restaurantId: cart.restaurant.id,
    items: cart.items,
    total: cart.pricing.total,
    deliveryAddress,
  });

  await db.query(
    `INSERT INTO order_confirmations
      (id, user_id, restaurant_id, cart_hash, delivery_address, subtotal, delivery_fee, taxes, total, requires_high_value_reconfirmation, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      confirmationId,
      user.id,
      cart.restaurant.id,
      cartHash,
      deliveryAddress,
      cart.pricing.subtotal,
      cart.pricing.delivery_fee,
      cart.pricing.taxes,
      cart.pricing.total,
      validation.requiresHighValueReconfirmation,
      expiresAt,
    ]
  );

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    expires_in_seconds: ttlSeconds,
    requires_high_value_reconfirmation: validation.requiresHighValueReconfirmation,
    high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
    cart,
    delivery_address: deliveryAddress,
    safety_checks: {
      restaurant_open: true,
      diet_compliant: true,
      allergen_safe: true,
      budget_compliant: true,
      warnings: validation.warnings,
    },
  };
}

export async function placeOrder(
  db: DatabaseClient,
  user: UserProfile,
  params: {
    confirmation_id: string;
    confirm_high_value?: boolean;
    allow_budget_override?: boolean;
  },
  options?: { waitForEmail?: boolean; emailSender?: EmailSender; emailFetcher?: typeof fetch }
): Promise<OrderView> {
  const confirmationId = params.confirmation_id?.trim();
  if (!confirmationId) {
    throw new CommerceError(
      400,
      'CONFIRMATION_REQUIRED',
      'A valid confirmation_id from preview_order is required before placing an order.'
    );
  }

  const cart = await viewCart(db, user);
  if (!cart.restaurant || cart.items.length === 0 || !cart.eta) {
    throw new CommerceError(400, 'EMPTY_CART', 'Your cart is empty.');
  }

  const restRes = await db.query<Restaurant>('SELECT * FROM restaurants WHERE id = $1', [
    cart.restaurant.id,
  ]);
  const restaurant = restRes.rows[0] ?? null;

  const dishIds = cart.items.map((i) => i.dish_id);
  const dishRes = await db.query<Dish>('SELECT * FROM dishes WHERE id = ANY($1::TEXT[])', [dishIds]);
  const dishesById = new Map(dishRes.rows.map((d) => [d.id, d]));

  const createdOrder = await db.withTransaction(async (tx) => {
    const confRes = await tx.query<{
      id: string;
      user_id: string;
      restaurant_id: string;
      cart_hash: string;
      delivery_address: string;
      requires_high_value_reconfirmation: boolean;
      expires_at: string | Date;
      used_at: string | Date | null;
    }>(`SELECT * FROM order_confirmations WHERE id = $1`, [confirmationId]);

    if (confRes.rows.length === 0) {
      throw new CommerceError(
        400,
        'INVALID_CONFIRMATION_ID',
        'Confirmation ID is invalid. Run preview_order first.'
      );
    }

    const conf = confRes.rows[0];
    if (conf.user_id !== user.id) {
      throw new CommerceError(
        403,
        'CONFIRMATION_OWNERSHIP_DENIED',
        'You are not authorized to use this confirmation ID.'
      );
    }

    if (conf.used_at !== null) {
      throw new CommerceError(
        409,
        'DUPLICATE_ORDER_PREVENTED',
        'This confirmation ID has already been used. Run preview_order again to start a new order.'
      );
    }

    if (new Date(conf.expires_at).getTime() <= Date.now()) {
      throw new CommerceError(
        410,
        'CONFIRMATION_EXPIRED',
        'This confirmation ID has expired. Please run preview_order again.'
      );
    }

    const currentCartHash = computeCartHash({
      restaurantId: cart.restaurant!.id,
      items: cart.items,
      total: cart.pricing.total,
      deliveryAddress: conf.delivery_address,
    });

    if (currentCartHash !== conf.cart_hash) {
      throw new CommerceError(
        409,
        'CART_MODIFIED_SINCE_PREVIEW',
        'Your cart changed after preview_order. Please run preview_order again.'
      );
    }

    const validation = validateCartTotalsAndConstraints({
      user,
      cart,
      dishesById,
      restaurant,
      allowBudgetOverride: params.allow_budget_override,
      confirmHighValue: params.confirm_high_value === true,
    });

    if (!validation.valid) {
      const primary = validation.errors[0];
      throw new CommerceError(422, primary.code, primary.message, {
        errors: validation.errors,
      });
    }

    if (conf.requires_high_value_reconfirmation && params.confirm_high_value !== true) {
      throw new CommerceError(
        422,
        'HIGH_VALUE_RECONFIRMATION_REQUIRED',
        `Order total ₹${cart.pricing.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit confirm_high_value=true is required after user reconfirmation.`
      );
    }

    // Atomic single-use claim
    const claimed = await tx.query<{ id: string }>(
      `UPDATE order_confirmations
       SET used_at = NOW()
       WHERE id = $1 AND user_id = $2 AND used_at IS NULL
       RETURNING id`,
      [confirmationId, user.id]
    );
    if (claimed.rows.length === 0) {
      throw new CommerceError(
        409,
        'DUPLICATE_ORDER_PREVENTED',
        'Confirmation ID was already consumed.'
      );
    }

    const orderId = `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const initialHistory: OrderStatusEvent[] = [
      { status: 'PLACED', timestamp: nowIso, note: 'Order confirmed and sent to restaurant.' },
    ];

    const inserted = await tx.query<OrderRow>(
      `INSERT INTO orders
        (id, user_id, restaurant_id, confirmation_id, status, delivery_address,
         subtotal, delivery_fee, taxes, total, prep_minutes, travel_minutes, eta_minutes, distance_km,
         items_json, status_history, placed_at, updated_at)
       VALUES ($1, $2, $3, $4, 'PLACED', $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::JSONB, $15::JSONB, NOW(), NOW())
       RETURNING *`,
      [
        orderId,
        user.id,
        cart.restaurant!.id,
        confirmationId,
        conf.delivery_address,
        cart.pricing.subtotal,
        cart.pricing.delivery_fee,
        cart.pricing.taxes,
        cart.pricing.total,
        cart.eta!.prep_minutes,
        cart.eta!.travel_minutes,
        cart.eta!.eta_minutes,
        cart.eta!.distance_km,
        JSON.stringify(cart.items),
        JSON.stringify(initialHistory),
      ]
    );

    await tx.query(`DELETE FROM cart_items WHERE user_id = $1`, [user.id]);
    await tx.query(`UPDATE carts SET restaurant_id = NULL, updated_at = NOW() WHERE user_id = $1`, [
      user.id,
    ]);

    return inserted.rows[0];
  });

  const view = mapOrderRow({
    ...createdOrder,
    restaurant_name: cart.restaurant.name,
    restaurant_city: cart.restaurant.city,
  });

  orderEvents.emit(`order:${user.id}`, view);

  const mailPromise = sendOrderReceiptEmail(db, user, view, {
    sender: options?.emailSender,
    fetcher: options?.emailFetcher,
  }).catch(() => null);
  if (options?.waitForEmail) {
    await mailPromise;
  } else {
    void mailPromise;
  }

  return view;
}

export async function trackOrder(
  db: DatabaseClient,
  userId: string,
  orderId: string
): Promise<OrderView> {
  const res = await db.query<OrderRow>(
    `SELECT o.*, r.name AS restaurant_name, r.city AS restaurant_city
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.id = $1`,
    [orderId.trim()]
  );

  if (res.rows.length === 0) {
    throw new CommerceError(404, 'ORDER_NOT_FOUND', `Order ${orderId} not found.`);
  }
  const row = res.rows[0];
  if (row.user_id !== userId) {
    throw new CommerceError(403, 'ORDER_ACCESS_DENIED', 'You do not have access to this order.');
  }

  return mapOrderRow(row);
}

export async function listUserOrders(db: DatabaseClient, userId: string): Promise<OrderView[]> {
  const res = await db.query<OrderRow>(
    `SELECT o.*, r.name AS restaurant_name, r.city AS restaurant_city
     FROM orders o
     JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1
     ORDER BY o.placed_at DESC`,
    [userId]
  );

  return res.rows.map(mapOrderRow);
}

export async function cancelOrder(
  db: DatabaseClient,
  userId: string,
  orderId: string,
  reason?: string
): Promise<OrderView> {
  const current = await trackOrder(db, userId, orderId);
  if (current.status === 'CANCELLED') {
    throw new CommerceError(409, 'ALREADY_CANCELLED', `Order ${orderId} is already cancelled.`);
  }
  if (!current.can_cancel) {
    throw new CommerceError(
      409,
      'CANCELLATION_NOT_PERMITTED',
      `Order ${orderId} is currently ${current.status} and can no longer be cancelled (permitted only in PLACED or ACCEPTED).`
    );
  }

  const nextHistory: OrderStatusEvent[] = [
    ...current.status_history,
    {
      status: 'CANCELLED',
      timestamp: new Date().toISOString(),
      note: reason?.trim() || 'Cancelled by customer.',
    },
  ];

  const updated = await db.query<OrderRow>(
    `UPDATE orders
     SET status = 'CANCELLED',
         status_history = $3::JSONB,
         cancelled_at = NOW(),
         updated_at = NOW()
     WHERE id = $1 AND user_id = $2
     RETURNING *`,
    [orderId.trim(), userId, JSON.stringify(nextHistory)]
  );

  const view = mapOrderRow({
    ...updated.rows[0],
    restaurant_name: current.restaurant_name,
    restaurant_city: current.restaurant_city,
  });

  orderEvents.emit(`order:${userId}`, view);
  return view;
}

export async function getUserOrderPreferences(
  db: DatabaseClient,
  userId: string
): Promise<{
  favorite_restaurants: Array<{ restaurant_id: string; name: string; order_count: number }>;
  frequent_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; count: number }>;
}> {
  const orders = await listUserOrders(db, userId);
  const restCounts = new Map<string, { name: string; count: number }>();
  const dishCounts = new Map<string, { name: string; restaurant_id: string; count: number }>();

  for (const order of orders) {
    if (order.status === 'CANCELLED') continue;
    const prevR = restCounts.get(order.restaurant_id);
    restCounts.set(order.restaurant_id, {
      name: order.restaurant_name,
      count: (prevR?.count ?? 0) + 1,
    });
    for (const item of order.items) {
      const prevD = dishCounts.get(item.dish_id);
      dishCounts.set(item.dish_id, {
        name: item.name,
        restaurant_id: order.restaurant_id,
        count: (prevD?.count ?? 0) + item.quantity,
      });
    }
  }

  return {
    favorite_restaurants: [...restCounts.entries()]
      .map(([restaurant_id, v]) => ({ restaurant_id, name: v.name, order_count: v.count }))
      .sort((a, b) => b.order_count - a.order_count)
      .slice(0, 3),
    frequent_dishes: [...dishCounts.entries()]
      .map(([dish_id, v]) => ({ dish_id, ...v }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
  };
}
