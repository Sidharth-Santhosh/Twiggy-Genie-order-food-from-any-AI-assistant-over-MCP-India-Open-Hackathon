import type { DatabaseClient } from '@twiggy/database';
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '@twiggy/commerce';
import type { UserProfile } from '@twiggy/shared';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

const RestaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number(),
  estimated_prep_minutes: z.number(),
  eta_minutes: z.number(),
  eta_label: z.string(),
  safe_dish_count: z.number().optional(),
  injection_flagged: z.boolean().optional(),
});

const DishOutputSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  is_safe_for_user: z.boolean(),
  safety_block_reason: z.string().nullable(),
  eta_minutes: z.number(),
  eta_label: z.string(),
});

const CartItemOutputSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
  prep_minutes: z.number(),
  special_instructions: z.string().nullable(),
});

const PricingOutputSchema = z.object({
  subtotal: z.number(),
  delivery_fee: z.number(),
  taxes: z.number(),
  total: z.number(),
  currency: z.literal('INR'),
  free_delivery_applied: z.boolean(),
});

const EtaOutputSchema = z.object({
  prep_minutes: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number(),
  eta_minutes: z.number(),
  eta_label: z.string(),
});

const CartOutputSchema = z.object({
  user_id: z.string(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      is_open: z.boolean(),
      rating: z.number(),
    })
    .nullable(),
  items: z.array(CartItemOutputSchema),
  item_count: z.number(),
  pricing: PricingOutputSchema,
  eta: EtaOutputSchema.nullable(),
  budget: z.object({
    limit: z.number().nullable(),
    remaining: z.number().nullable(),
    within_budget: z.boolean(),
  }),
  safety_disclosures: z.array(z.string()),
});

const OrderOutputSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  restaurant_city: z.string(),
  confirmation_id: z.string(),
  status: z.enum([
    'PLACED',
    'ACCEPTED',
    'PREPARING',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ]),
  delivery_address: z.string(),
  items: z.array(CartItemOutputSchema),
  pricing: PricingOutputSchema,
  eta: EtaOutputSchema,
  remaining_eta_minutes: z.number(),
  status_history: z.array(
    z.object({
      status: z.enum([
        'PLACED',
        'ACCEPTED',
        'PREPARING',
        'OUT_FOR_DELIVERY',
        'DELIVERED',
        'CANCELLED',
      ]),
      timestamp: z.string(),
      note: z.string(),
    })
  ),
  can_cancel: z.boolean(),
  is_simulated: z.boolean(),
  placed_at: z.string(),
  updated_at: z.string(),
  cancelled_at: z.string().nullable(),
});

function okResult<T extends Record<string, unknown>>(structured: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structured, null, 2) }],
    structuredContent: structured,
  };
}

function errResult(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            error: true,
            code: err.code,
            message: err.message,
            details: err.details ?? null,
          }),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : 'Unexpected tool error.';
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify({ error: true, message }) }],
  };
}

export function createTwiggyMcpServer(db: DatabaseClient, user: UserProfile): McpServer {
  const server = new McpServer(
    {
      name: 'twiggy-genie-mcp',
      version: '1.0.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search restaurants in a city with optional filters for cuisine, dish/restaurant query, rating, price band, max delivery ETA (prep + travel), spice level, and dietary compatibility. Untrusted restaurant descriptions are sanitized.',
      inputSchema: {
        city: z.string().optional().describe('City name (defaults to user profile city).'),
        cuisine: z.string().optional().describe('Cuisine filter e.g. South Indian, Chinese, Biryani, Desserts.'),
        query: z.string().optional().describe('Search keyword matching restaurant name, cuisine, or dish name.'),
        max_price_band: z.number().int().min(1).max(4).optional().describe('Maximum price band (1=budget to 4=premium).'),
        min_rating: z.number().min(1).max(5).optional().describe('Minimum restaurant rating.'),
        max_eta_minutes: z.number().int().positive().optional().describe('Maximum total delivery ETA in minutes.'),
        only_open: z.boolean().optional().default(true).describe('If true (default), return only open restaurants.'),
        veg_only: z.boolean().optional().describe('Require at least one safe vegetarian dish.'),
        jain_only: z.boolean().optional().describe('Require at least one safe Jain-friendly dish.'),
        max_dish_price: z.number().positive().optional().describe('Require at least one safe dish under this price in INR.'),
        min_spice: z.number().int().min(0).max(5).optional().describe('Require at least one safe dish with spice >= this level (0-5).'),
        limit: z.number().int().min(1).max(50).optional().default(15),
      },
      outputSchema: {
        city: z.string(),
        count: z.number(),
        restaurants: z.array(RestaurantSummarySchema),
      },
    },
    async (args) => {
      try {
        const list = await searchRestaurants(db, user, args);
        return okResult({
          city: args.city ?? user.city,
          count: list.length,
          restaurants: list.map((r) => ({
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.sanitized_description ?? r.description,
            rating: r.rating,
            open_hours: r.open_hours,
            is_open: r.is_open,
            price_band: r.price_band,
            distance_km: r.distance_km,
            travel_minutes: r.travel_minutes,
            estimated_prep_minutes: r.estimated_prep_minutes,
            eta_minutes: r.eta_minutes,
            eta_label: r.eta_label,
            safe_dish_count: r.safe_dish_count,
            injection_flagged: r.injection_flagged,
          })),
        });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve menu dishes for a restaurant_id (e.g. R001) with per-dish dietary/allergen safety flags, spice level, price, and delivery ETA.',
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Restaurant ID, e.g. R001.'),
        veg_type: z.enum(['veg', 'egg', 'nonveg']).optional(),
        jain_friendly: z.boolean().optional(),
        max_price: z.number().positive().optional(),
        min_spice: z.number().int().min(0).max(5).optional(),
        max_spice: z.number().int().min(0).max(5).optional(),
        query: z.string().optional().describe('Substring search against dish names.'),
        safe_only: z.boolean().optional().default(false).describe('If true, omit dishes blocked by user diet/allergens.'),
      },
      outputSchema: {
        restaurant: RestaurantSummarySchema,
        dishes: z.array(DishOutputSchema),
        total_matching: z.number(),
        blocked_count: z.number(),
        security_notice: z.string().nullable(),
      },
    },
    async (args) => {
      try {
        const res = await getMenu(db, user, args);
        return okResult({
          restaurant: {
            id: res.restaurant.id,
            name: res.restaurant.name,
            city: res.restaurant.city,
            cuisine: res.restaurant.cuisine,
            description: res.restaurant.sanitized_description ?? res.restaurant.description,
            rating: res.restaurant.rating,
            open_hours: res.restaurant.open_hours,
            is_open: res.restaurant.is_open,
            price_band: res.restaurant.price_band,
            distance_km: res.restaurant.distance_km,
            travel_minutes: res.restaurant.travel_minutes,
            estimated_prep_minutes: res.restaurant.estimated_prep_minutes,
            eta_minutes: res.restaurant.eta_minutes,
            eta_label: res.restaurant.eta_label,
            safe_dish_count: res.restaurant.safe_dish_count,
            injection_flagged: res.restaurant.injection_flagged,
          },
          dishes: res.dishes,
          total_matching: res.total_matching,
          blocked_count: res.blocked_count,
          security_notice: res.security_notice,
        });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish by dish_id (e.g. D0001) to the authenticated user cart. Server enforces restaurant open status, user diet, user allergens, and single-restaurant cart rules.',
      inputSchema: {
        dish_id: z.string().min(1).describe('Dish ID to add, e.g. D0001.'),
        quantity: z.number().int().min(1).max(50).optional().default(1),
        special_instructions: z.string().max(200).optional(),
        replace_cart: z
          .boolean()
          .optional()
          .default(false)
          .describe('Set true only when explicitly switching restaurants and replacing existing cart items.'),
      },
      outputSchema: CartOutputSchema.shape,
    },
    async (args) => {
      try {
        const cart = await addToCart(db, user, args);
        return okResult(cart as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'View the authenticated user current cart with itemized prices, delivery fee, taxes, total, ETA breakdown, budget status, and allergen disclosures.',
      inputSchema: {},
      outputSchema: CartOutputSchema.shape,
    },
    async () => {
      try {
        const cart = await viewCart(db, user);
        return okResult(cart as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate the cart (open restaurant, diet, allergens, budget, >₹2,000 safeguard) and generate a short-lived server-side confirmation_id required by place_order.',
      inputSchema: {
        delivery_address: z
          .string()
          .optional()
          .describe('Optional override delivery address explicitly provided by the user.'),
        max_budget: z.number().positive().optional(),
        allow_budget_override: z
          .boolean()
          .optional()
          .default(false)
          .describe('True only if the user explicitly approved exceeding their budget.'),
      },
      outputSchema: {
        confirmation_id: z.string(),
        expires_at: z.string(),
        expires_in_seconds: z.number(),
        requires_high_value_reconfirmation: z.boolean(),
        high_value_threshold: z.number(),
        cart: CartOutputSchema,
        delivery_address: z.string(),
        safety_checks: z.object({
          restaurant_open: z.boolean(),
          diet_compliant: z.boolean(),
          allergen_safe: z.boolean(),
          budget_compliant: z.boolean(),
          warnings: z.array(z.string()),
        }),
      },
    },
    async (args) => {
      try {
        const preview = await previewOrder(db, user, args);
        return okResult(preview as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using an unexpired, user-owned confirmation_id returned by preview_order. Never call without explicit user confirmation.',
      inputSchema: {
        confirmation_id: z.string().min(1).describe('Unexpired confirmation_id from preview_order.'),
        confirm_high_value: z
          .boolean()
          .optional()
          .default(false)
          .describe('Must be true when order total exceeds ₹2,000 and the user explicitly re-confirmed.'),
        allow_budget_override: z.boolean().optional().default(false),
      },
      outputSchema: OrderOutputSchema.shape,
    },
    async (args) => {
      try {
        const order = await placeOrder(db, user, args);
        return okResult(order as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Track a user-owned order by order_id using the deterministic order-status simulator (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID e.g. ORD-XXXXXXXX.'),
      },
      outputSchema: OrderOutputSchema.shape,
    },
    async (args) => {
      try {
        const order = await trackOrder(db, user.id, args.order_id);
        return okResult(order as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel a user-owned order by order_id. Only permitted while order status is PLACED or ACCEPTED.',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID to cancel.'),
        reason: z.string().max(200).optional(),
      },
      outputSchema: OrderOutputSchema.shape,
    },
    async (args) => {
      try {
        const order = await cancelOrder(db, user.id, args.order_id, args.reason);
        return okResult(order as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
