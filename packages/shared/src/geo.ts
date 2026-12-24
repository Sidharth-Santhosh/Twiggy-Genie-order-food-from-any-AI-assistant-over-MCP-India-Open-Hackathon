import type { EtaBreakdown } from './types.js';

const EARTH_RADIUS_KM = 6371;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100;
}

/**
 * Computes delivery ETA strictly from prep_minutes + distance-based travel time.
 * Assumes ~24 km/h urban courier speed (~2.5 min/km) + 3 min pickup/handoff buffer, minimum 5 min travel.
 */
export function computeDeliveryEta(params: {
  prepMinutes: number;
  userLat: number;
  userLng: number;
  restaurantLat: number;
  restaurantLng: number;
}): EtaBreakdown {
  const distanceKm = haversineDistanceKm(
    params.userLat,
    params.userLng,
    params.restaurantLat,
    params.restaurantLng
  );
  const travelMinutes = Math.max(5, Math.round(distanceKm * 2.5 + 3));
  const prepMinutes = Math.max(0, Math.round(params.prepMinutes));
  const etaMinutes = prepMinutes + travelMinutes;

  return {
    prep_minutes: prepMinutes,
    distance_km: distanceKm,
    travel_minutes: travelMinutes,
    eta_minutes: etaMinutes,
    eta_label: `${etaMinutes} mins (${prepMinutes}m prep + ${travelMinutes}m travel, ${distanceKm} km)`,
  };
}
