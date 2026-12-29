export interface MapCoord {
  lat: number;
  lng: number;
}

/**
 * Computes approximate planar distance in meters between two WGS-84 coordinates.
 */
export function computeMapCenterDistanceMeters(a: MapCoord, b: MapCoord): number {
  const rad = Math.PI / 180;
  const meanLat = ((a.lat + b.lat) * 0.5) * rad;
  const dLatMeters = (b.lat - a.lat) * 111_320;
  const dLngMeters = (b.lng - a.lng) * 111_320 * Math.cos(meanLat);
  return Math.hypot(dLatMeters, dLngMeters);
}

/**
 * Computes a zoom-adaptive tolerance in meters (roughly ~32 CSS pixels at the
 * given zoom level, clamped to >= 35 m) within which a map view counts as centered.
 */
export function getCenterToleranceMeters(lat: number, zoom: number): number {
  const safeZoom = Number.isFinite(zoom) ? Math.max(2, Math.min(22, zoom)) : 12;
  const metersPerPixel =
    (156_543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, safeZoom);
  return Math.max(35, metersPerPixel * 32);
}

/**
 * Returns true when `currentCenter` is within the zoom-adaptive tolerance of `targetCenter`.
 */
export function isMapCenterAligned(
  currentCenter: MapCoord,
  targetCenter: MapCoord,
  zoom: number
): boolean {
  if (
    !Number.isFinite(currentCenter.lat) ||
    !Number.isFinite(currentCenter.lng) ||
    !Number.isFinite(targetCenter.lat) ||
    !Number.isFinite(targetCenter.lng)
  ) {
    return true;
  }
  const distanceMeters = computeMapCenterDistanceMeters(currentCenter, targetCenter);
  const toleranceMeters = getCenterToleranceMeters(targetCenter.lat, zoom);
  return distanceMeters <= toleranceMeters;
}
