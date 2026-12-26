import type { ChatCompletionTool } from 'groq-sdk/resources/chat/completions.js';

export const MCP_TOOL_DEFINITIONS: ChatCompletionTool[] = [
  {
    type: 'function',
    function: {
      name: 'search_restaurants',
      description:
        'Search restaurants by city, cuisine, dish query, rating, max ETA, spice, veg/jain, or max dish price. Omit cuisine for specific dish queries.',
      parameters: {
        type: 'object',
        properties: {
          city: { type: 'string' },
          cuisine: { type: 'string' },
          query: { type: 'string', description: 'Dish, ingredient, or kitchen name (no generic words like food/lunch).' },
          max_price_band: { type: 'integer', minimum: 1, maximum: 5 },
          min_rating: { type: 'number', minimum: 1, maximum: 5 },
          max_eta_minutes: { type: 'integer', minimum: 5 },
          only_open: { type: 'boolean' },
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
      description: 'Get menu dishes for restaurant_id with is_safe_for_user flags, prices, spice, allergens, and ETA.',
      parameters: {
        type: 'object',
        properties: {
          restaurant_id: { type: 'string' },
          veg_type: { type: 'string', enum: ['veg', 'egg', 'nonveg'] },
          jain_friendly: { type: 'boolean' },
          max_price: { type: 'number' },
          min_spice: { type: 'integer', minimum: 0, maximum: 5 },
          max_spice: { type: 'integer', minimum: 0, maximum: 5 },
          query: { type: 'string' },
          safe_only: { type: 'boolean' },
        },
        required: ['restaurant_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_to_cart',
      description: 'Add dish_id to cart. Server enforces open kitchen, diet, allergens, and single-restaurant cart.',
      parameters: {
        type: 'object',
        properties: {
          dish_id: { type: 'string' },
          quantity: { type: 'integer', minimum: 1, maximum: 50 },
          special_instructions: { type: 'string' },
          replace_cart: { type: 'boolean' },
        },
        required: ['dish_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'view_cart',
      description: 'View cart items, pricing breakdown, ETA, and budget status.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'preview_order',
      description: 'Validate cart and generate expiring confirmation_id before place_order.',
      parameters: {
        type: 'object',
        properties: {
          delivery_address: { type: 'string' },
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
      description: 'Place order with unexpired confirmation_id ONLY after explicit user confirmation.',
      parameters: {
        type: 'object',
        properties: {
          confirmation_id: { type: 'string' },
          confirm_high_value: { type: 'boolean' },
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
      description: 'Track order status and remaining ETA by order_id.',
      parameters: {
        type: 'object',
        properties: { order_id: { type: 'string' } },
        required: ['order_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'cancel_order',
      description: 'Cancel order by order_id (PLACED or ACCEPTED only).',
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
