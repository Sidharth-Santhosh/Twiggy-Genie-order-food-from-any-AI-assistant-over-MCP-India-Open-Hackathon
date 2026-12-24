import { z } from 'zod';

export const ALLOWED_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type DietType = (typeof ALLOWED_DIETS)[number];
export const DietSchema = z.enum(ALLOWED_DIETS);

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;
export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Pune',
  'Chennai',
] as const;
export type CityName = (typeof CITIES)[number];

export const CUISINES = [
  'South Indian',
  'Chinese',
  'Biryani',
  'Street Food',
  'Healthy',
  'Desserts',
  'North Indian',
  'Seafood',
] as const;

export interface CityCoordinates {
  lat: number;
  lng: number;
  defaultAddress: string;
}

export const CITY_COORDINATES: Record<CityName, CityCoordinates> = {
  Bengaluru: { lat: 12.968, lng: 77.5871, defaultAddress: 'MG Road, Bengaluru' },
  Mumbai: { lat: 19.059, lng: 72.8782, defaultAddress: 'Bandra West, Mumbai' },
  Delhi: { lat: 28.6225, lng: 77.2146, defaultAddress: 'Connaught Place, New Delhi' },
  Hyderabad: { lat: 17.3892, lng: 78.4804, defaultAddress: 'Banjara Hills, Hyderabad' },
  Pune: { lat: 18.5116, lng: 73.8745, defaultAddress: 'Koregaon Park, Pune' },
  Chennai: { lat: 13.0689, lng: 80.2747, defaultAddress: 'T. Nagar, Chennai' },
};

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MINUTES = 5;
export const FREE_DELIVERY_THRESHOLD_INR = 199;
export const SMALL_ORDER_DELIVERY_FEE_INR = 15;
export const TAX_RATE = 0.05;

export function normalizeCity(input?: string | null): CityName {
  if (!input) return 'Bengaluru';
  const trimmed = input.trim().toLowerCase();
  const aliasMap: Record<string, CityName> = {
    bangalore: 'Bengaluru',
    bengaluru: 'Bengaluru',
    blr: 'Bengaluru',
    mumbai: 'Mumbai',
    bombay: 'Mumbai',
    delhi: 'Delhi',
    'new delhi': 'Delhi',
    ncr: 'Delhi',
    hyderabad: 'Hyderabad',
    hyd: 'Hyderabad',
    pune: 'Pune',
    chennai: 'Chennai',
    madras: 'Chennai',
  };
  return aliasMap[trimmed] ?? 'Bengaluru';
}

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  'tree_nuts': 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  curd: 'dairy',
  yogurt: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/[-]+/g, ' ');
  return ALLERGEN_ALIASES[key] ?? key.replace(/\s+/g, '_');
}

export function normalizeAllergens(list: string[]): string[] {
  return [...new Set(list.map(normalizeAllergen).filter(Boolean))];
}

export function normalizeDiet(raw?: string | null): DietType {
  if (!raw) return 'veg';
  const key = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (key === 'jain') return 'jain';
  if (key === 'eggetarian' || key === 'egg') return 'eggetarian';
  if (key === 'nonveg' || key === 'nonvegetarian') return 'nonveg';
  return 'veg';
}
