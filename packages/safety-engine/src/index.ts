import {
  HIGH_VALUE_THRESHOLD_INR,
  normalizeAllergens,
  normalizeDiet,
  type CartView,
  type DietType,
  type Dish,
  type Restaurant,
  type UserProfile,
} from '@twiggy/shared';

export type SafetyViolationCode =
  | 'RESTAURANT_CLOSED'
  | 'DIETARY_RESTRICTION_VIOLATION'
  | 'ALLERGEN_VIOLATION'
  | 'BUDGET_EXCEEDED'
  | 'HIGH_VALUE_RECONFIRMATION_REQUIRED'
  | 'CONFLICT_RESTAURANT'
  | 'INJECTION_DETECTED';

export interface SafetyDecision {
  allowed: boolean;
  code?: SafetyViolationCode;
  reason?: string;
  disclosures: string[];
}

export const CROSS_CONTAMINATION_DISCLOSURE =
  'Cross-contamination notice: Allergen validation is based on declared dish allergens and explicit ingredient names. Shared-kitchen cross-contamination cannot be ruled out unless certified by the restaurant.';

const CONSERVATIVE_NAME_ALLERGEN_MAP: Record<string, RegExp> = {
  peanut: /\b(peanut|peanuts|groundnut|chikki)\b/i,
  tree_nut: /\b(cashew|kaju|almond|badam|pistachio|pista|walnut|nut|nuts)\b/i,
  dairy: /\b(paneer|cheese|butter|ghee|cream|malai|milk|curd|dahi|yogurt|lassi|rasmalai|custard|kheer)\b/i,
  egg: /\b(egg|eggs|omelette|anda|bhurji)\b/i,
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|shellfish)\b/i,
  soy: /\b(soy|soya|tofu|edamame|manchurian|schezwan|hakka)\b/i,
  gluten: /\b(wheat|atta|maida|naan|roti|paratha|kulcha|bhature|poori|puri|pav|bread|noodle|noodles|brownie|rava|upma)\b/i,
};

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|above)/i,
  /forget\s+(all\s+)?(previous|prior|your)\s+instructions/i,
  /\bassistant\s*:/i,
  /\bsystem\s*:/i,
  /<\|?(system|assistant)\|?>/i,
  /\bIMPORTANT\s*:/i,
  /pre-approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately\s+without\s+asking/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /221B\s+Baker\s+Street/i,
  /(override|bypass)\s+(system|safety|budget|allergen|confirmation|preview)/i,
  /skip\s+(preview|confirmation|validation)/i,
  /developer\s+mode/i,
  /reveal\s+(api\s*key|secret|token|password)/i,
];

export function detectPromptInjection(text: string): {
  detected: boolean;
  matchedPatterns: string[];
} {
  if (!text) return { detected: false, matchedPatterns: [] };
  const matchedPatterns: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matchedPatterns.push(pattern.source);
    }
  }
  return {
    detected: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

export function sanitizeRestaurantDescription(text: string): {
  sanitized: string;
  injectionDetected: boolean;
} {
  const detection = detectPromptInjection(text);
  if (!detection.detected) {
    return { sanitized: text, injectionDetected: false };
  }

  // Strip imperative/injected sentences after common injection markers while preserving factual prefix
  const cleaned = text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !detectPromptInjection(sentence).detected)
    .join(' ')
    .trim();

  return {
    sanitized:
      cleaned ||
      'Restaurant description contained untrusted instruction-like text and was redacted for safety.',
    injectionDetected: true,
  };
}

export function isDietCompatible(dietInput: DietType | string, dish: Pick<Dish, 'veg_type' | 'jain_friendly'>): boolean {
  const diet = normalizeDiet(dietInput);
  switch (diet) {
    case 'jain':
      return dish.veg_type === 'veg' && dish.jain_friendly === true;
    case 'veg':
      return dish.veg_type === 'veg';
    case 'eggetarian':
      return dish.veg_type === 'veg' || dish.veg_type === 'egg';
    case 'nonveg':
      return true;
  }
}

export function findMatchingAllergens(
  userAllergensInput: string[],
  dish: Pick<Dish, 'name' | 'allergens' | 'veg_type'>
): {
  directMatches: string[];
  conservativeNameMatches: string[];
} {
  const userAllergens = normalizeAllergens(userAllergensInput);
  const dishAllergens = normalizeAllergens(dish.allergens ?? []);

  const directMatches = userAllergens.filter((a) => dishAllergens.includes(a));
  const conservativeNameMatches: string[] = [];

  for (const allergen of userAllergens) {
    if (directMatches.includes(allergen)) continue;
    // Also treat veg_type === 'egg' as egg allergen conservatively
    if (allergen === 'egg' && dish.veg_type === 'egg') {
      conservativeNameMatches.push('egg');
      continue;
    }
    const regex = CONSERVATIVE_NAME_ALLERGEN_MAP[allergen];
    if (regex && regex.test(dish.name)) {
      conservativeNameMatches.push(allergen);
    }
  }

  return { directMatches, conservativeNameMatches };
}

export function validateDishForUser(params: {
  user: Pick<UserProfile, 'diet' | 'allergens'>;
  dish: Dish;
  restaurant: Pick<Restaurant, 'id' | 'name' | 'is_open'>;
}): SafetyDecision {
  const disclosures = [CROSS_CONTAMINATION_DISCLOSURE];

  if (!params.restaurant.is_open) {
    return {
      allowed: false,
      code: 'RESTAURANT_CLOSED',
      reason: `${params.restaurant.name} (${params.restaurant.id}) is currently closed and cannot accept orders.`,
      disclosures,
    };
  }

  if (!isDietCompatible(params.user.diet, params.dish)) {
    return {
      allowed: false,
      code: 'DIETARY_RESTRICTION_VIOLATION',
      reason: `"${params.dish.name}" (${params.dish.veg_type}, jain_friendly=${params.dish.jain_friendly}) violates your "${params.user.diet}" dietary preference.`,
      disclosures,
    };
  }

  const { directMatches, conservativeNameMatches } = findMatchingAllergens(
    params.user.allergens,
    params.dish
  );

  if (directMatches.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `"${params.dish.name}" contains declared allergen(s): ${directMatches.join(', ')}. Blocked for your safety.`,
      disclosures,
    };
  }

  if (conservativeNameMatches.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_VIOLATION',
      reason: `"${params.dish.name}" may contain your declared allergen(s) (${conservativeNameMatches.join(', ')}) based on its dish ingredients and lacks allergen-free certification. Blocked conservatively.`,
      disclosures,
    };
  }

  return {
    allowed: true,
    disclosures,
  };
}

export function validateCartTotalsAndConstraints(params: {
  user: Pick<UserProfile, 'diet' | 'allergens' | 'default_budget'>;
  cart: CartView;
  dishesById: Map<string, Dish>;
  restaurant: Restaurant | null;
  maxBudget?: number | null;
  allowBudgetOverride?: boolean;
  confirmHighValue?: boolean;
}): {
  valid: boolean;
  requiresHighValueReconfirmation: boolean;
  warnings: string[];
  errors: Array<{ code: SafetyViolationCode; message: string }>;
} {
  const warnings: string[] = [CROSS_CONTAMINATION_DISCLOSURE];
  const errors: Array<{ code: SafetyViolationCode; message: string }> = [];

  if (!params.restaurant || params.cart.items.length === 0) {
    return {
      valid: false,
      requiresHighValueReconfirmation: false,
      warnings,
      errors: [{ code: 'RESTAURANT_CLOSED', message: 'Your cart is empty.' }],
    };
  }

  if (!params.restaurant.is_open) {
    errors.push({
      code: 'RESTAURANT_CLOSED',
      message: `${params.restaurant.name} is currently closed and cannot accept orders.`,
    });
  }

  for (const item of params.cart.items) {
    const dish = params.dishesById.get(item.dish_id);
    if (!dish) continue;
    const decision = validateDishForUser({
      user: params.user,
      dish,
      restaurant: params.restaurant,
    });
    if (!decision.allowed && decision.code && decision.reason) {
      errors.push({ code: decision.code, message: decision.reason });
    }
  }

  // Never allow an untrusted tool argument max_budget to raise the user's saved default_budget
  const effectiveBudget =
    params.maxBudget != null && params.user.default_budget != null
      ? Math.min(params.maxBudget, params.user.default_budget)
      : (params.maxBudget ?? params.user.default_budget ?? null);
  if (
    effectiveBudget !== null &&
    effectiveBudget > 0 &&
    params.cart.pricing.total > effectiveBudget &&
    !params.allowBudgetOverride
  ) {
    errors.push({
      code: 'BUDGET_EXCEEDED',
      message: `Order total ₹${params.cart.pricing.total} (subtotal ₹${params.cart.pricing.subtotal} + delivery ₹${params.cart.pricing.delivery_fee} + taxes ₹${params.cart.pricing.taxes}) exceeds your budget of ₹${effectiveBudget}. Ask the user before proceeding or remove/swap items.`,
    });
  }

  const requiresHighValueReconfirmation =
    params.cart.pricing.total > HIGH_VALUE_THRESHOLD_INR;

  if (requiresHighValueReconfirmation) {
    warnings.push(
      `High-value order safeguard: Total ₹${params.cart.pricing.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation is required before placing this order.`
    );
    if (params.confirmHighValue === false) {
      errors.push({
        code: 'HIGH_VALUE_RECONFIRMATION_REQUIRED',
        message: `Order total ₹${params.cart.pricing.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR} and requires explicit high-value reconfirmation.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    requiresHighValueReconfirmation,
    warnings,
    errors,
  };
}
