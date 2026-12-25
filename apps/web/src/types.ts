export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  default_budget: number | null;
  is_eval_user: boolean;
  created_at: string;
}

export interface RestaurantItem {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  sanitized_description?: string;
  injection_flagged?: boolean;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  distance_km: number;
  travel_minutes: number;
  estimated_prep_minutes: number;
  eta_minutes: number;
  eta_label: string;
  safe_dish_count?: number;
}

export interface DishItem {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  is_safe_for_user: boolean;
  safety_block_reason: string | null;
  eta_minutes: number;
  eta_label: string;
}

export interface CartItemView {
  dish_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  special_instructions: string | null;
}

export interface PricingBreakdown {
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  currency: 'INR';
  free_delivery_applied: boolean;
}

export interface EtaBreakdown {
  prep_minutes: number;
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  eta_label: string;
}

export interface CartView {
  user_id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
  } | null;
  items: CartItemView[];
  item_count: number;
  pricing: PricingBreakdown;
  eta: EtaBreakdown | null;
  budget: {
    limit: number | null;
    remaining: number | null;
    within_budget: boolean;
  };
  safety_disclosures: string[];
}

export interface OrderPreviewResult {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  requires_high_value_reconfirmation: boolean;
  high_value_threshold: number;
  cart: CartView;
  delivery_address: string;
  safety_checks: {
    restaurant_open: boolean;
    diet_compliant: boolean;
    allergen_safe: boolean;
    budget_compliant: boolean;
    warnings: string[];
  };
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: string;
  confirmation_id: string;
  status: OrderStatus;
  delivery_address: string;
  items: CartItemView[];
  pricing: PricingBreakdown;
  eta: EtaBreakdown;
  remaining_eta_minutes: number;
  status_history: Array<{ status: OrderStatus; timestamp: string; note: string }>;
  can_cancel: boolean;
  is_simulated: boolean;
  placed_at: string;
  updated_at: string;
  cancelled_at: string | null;
}

export interface ToolTraceDishCard {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  price: number;
  eta_minutes: number;
  rating: number;
  is_safe_for_user: boolean;
}

export interface ToolTraceRestaurantCard {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  eta_minutes: number;
  safe_dish_count: number;
}

export interface ToolTraceStep {
  id: string;
  step: string;
  tool_name: string;
  status: 'running' | 'success' | 'blocked' | 'error';
  summary: string;
  duration_ms?: number;
  timestamp: string;
  args?: Record<string, unknown>;
  result_preview?: string;
  structured_data?: {
    restaurants?: ToolTraceRestaurantCard[];
    dishes?: ToolTraceDishCard[];
  };
}

export interface ConversationItem {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tool_trace: ToolTraceStep[];
  created_at: string;
}
