import {
  FREE_DELIVERY_THRESHOLD_INR,
  SMALL_ORDER_DELIVERY_FEE_INR,
  TAX_RATE,
} from './constants.js';
import type { PricingBreakdown } from './types.js';

export function computePricingBreakdown(subtotal: number): PricingBreakdown {
  const cleanSubtotal = Math.max(0, Math.round(subtotal));
  if (cleanSubtotal === 0) {
    return {
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      currency: 'INR',
      free_delivery_applied: false,
    };
  }

  const freeDeliveryApplied = cleanSubtotal >= FREE_DELIVERY_THRESHOLD_INR;
  const deliveryFee = freeDeliveryApplied ? 0 : SMALL_ORDER_DELIVERY_FEE_INR;
  const taxes = Math.round(cleanSubtotal * TAX_RATE);
  const total = cleanSubtotal + deliveryFee + taxes;

  return {
    subtotal: cleanSubtotal,
    delivery_fee: deliveryFee,
    taxes,
    total,
    currency: 'INR',
    free_delivery_applied: freeDeliveryApplied,
  };
}
