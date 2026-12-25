import type { DietType, OrderStatus, VegType } from './constants.js';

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

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantWithEta extends Restaurant {
  distance_km: number;
  travel_minutes: number;
  estimated_prep_minutes: number;
  eta_minutes: number;
  eta_label: string;
  safe_dish_count?: number;
  injection_flagged?: boolean;
  sanitized_description?: string;
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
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

export interface CartItemView {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  special_instructions: string | null;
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

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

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
  status_history: OrderStatusEvent[];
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
  veg_type: VegType;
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
