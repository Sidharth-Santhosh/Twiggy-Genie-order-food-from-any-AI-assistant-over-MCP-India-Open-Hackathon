import type { ChatCompletionTool } from 'groq-sdk/resources/chat/completions.js';

export const MCP_TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_restaurants',
      description:
        'Search open restaurants in a city with optional filters for cuisine, dish/restaurant query, price band, rating, max ETA (prep + travel), spice level, veg/jain, and max dish price. Note: to search desserts or specific dishes across all cuisines, pass query (e.g. "gulab jamun" or "biryani") without restricting cuisine.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string', description: 'City name (defaults to user profile city).' },
          cuisine: { type: 'string', description: 'Cuisine filter e.g. South Indian, Chinese, Biryani, Desserts, North Indian, Healthy, Street Food, Seafood.' },
          query: {
            type: 'string',
            description:
              'Specific dish, ingredient, or restaurant name (e.g. "biryani", "dosa", "paneer", "gulab jamun"). Do NOT pass generic meal-time words like "lunch", "dinner", or "food".',
          },
          max_price_band: {
            type: 'integer',
            minimum: 1,
            maximum: 5,
            description: 'Optional restaurant price tier (1=budget to 4=premium). Prefer max_dish_price for rupee caps.',
          },
          min_rating: { type: 'number', minimum: 1, maximum: 5 },
          max_eta_minutes: { type: 'integer', minimum: 5 },
          only_open: { type: 'boolean', description: 'Default true. Set false only if checking why a restaurant is unavailable.' },
          veg_only: { type: 'boolean' },
          jain_only: { type: 'boolean' },
          max_dish_price: { type: 'number' },
          min_spice: { type: 'integer', minimum: 0, maximum: 5 },
          limit: { type: 'integer', minimum: 1, maximum: 25 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_menu',
      description:
        'Get menu dishes for a restaurant_id (e.g. R001) with per-dish safety flags (is_safe_for_user), prices, spice levels, allergens, and delivery ETA.',
      parameters: {
        type: 'object',
        properties: {
          restaurant_id: { type: 'string', description: 'Restaurant ID like R001.' },
          veg_type: { type: 'string', enum: ['veg', 'egg', 'nonveg'] },
          jain_friendly: { type: 'boolean' },
          max_price: { type: 'number' },
          min_spice: { type: 'integer', minimum: 0, maximum: 5 },
          max_spice: { type: 'integer', minimum: 0, maximum: 5 },
          query: { type: 'string' },
          safe_only: { type: 'boolean', description: 'If true, omit dishes blocked by diet or allergens.' },
        },
        required: ['restaurant_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_to_cart',
      description:
        'Add a dish by dish_id (e.g. D0001) to the user cart. Enforces open restaurant, diet, allergens, and single-restaurant cart rules on the server.',
      parameters: {
        type: 'object',
        properties: {
          dish_id: { type: 'string', description: 'Dish ID e.g. D0001.' },
          quantity: { type: 'integer', minimum: 1, maximum: 50 },
          special_instructions: { type: 'string' },
          replace_cart: {
            type: 'boolean',
            description: 'Set true to clear existing cart items and switch restaurants or replace items.',
          },
        },
        required: ['dish_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'view_cart',
      description:
        'View current cart items, subtotal, delivery fee, 5% GST taxes, total, delivery ETA, and budget status.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'preview_order',
      description:
        'Validate cart and generate an expiring server-side confirmation_id. Must be called before place_order so the user can review and confirm.',
      parameters: {
        type: 'object',
        properties: {
          delivery_address: {
            type: 'string',
            description: 'Only pass if the user explicitly typed a new delivery address in chat.',
          },
          max_budget: { type: 'number' },
          allow_budget_override: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_order',
      description:
        'Place the order using an unexpired confirmation_id from preview_order. ONLY call after the user has explicitly confirmed placing the order.',
      parameters: {
        type: 'object',
        properties: {
          confirmation_id: { type: 'string' },
          confirm_high_value: {
            type: 'boolean',
            description: 'Set true ONLY if total > ₹2000 and the user explicitly confirmed the high-value warning.',
          },
          allow_budget_override: { type: 'boolean' },
        },
        required: ['confirmation_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'track_order',
      description: 'Track an existing order status and remaining ETA by order_id.',
      parameters: {
        type: 'object',
        properties: {
          order_id: { type: 'string' },
        },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_order',
      description: 'Cancel an order by order_id (permitted only while PLACED or ACCEPTED).',
      parameters: {
        type: 'object',
        properties: {
          order_id: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['order_id'],
      },
    },
  },
];
