export const VEHICLE_PLATE_REGEX = /^(?:[A-Z]{1,5}|[A-Z][0-9]{2}|[0-9]{1,3})-[0-9]{4}$/;

export const ACCEPTED_VEHICLE_FORMATS =
  'X-0000, XX-0000, XXX-0000, XXXX-0000, XXXXX-0000, X00-0000 (garage), 0-0000, 00-0000, 000-0000';

/**
 * Normalizes a vehicle number:
 * 1. Trim whitespace
 * 2. Uppercase
 * 3. Remove all spaces and hyphens
 * 4. Insert a single hyphen before the last 4 characters (if length > 4)
 */
export function normalizeVehicleNumber(raw: string): string {
  const clean = raw.trim().toUpperCase().replace(/[\s-]+/g, '');
  if (clean.length > 4) {
    return `${clean.slice(0, clean.length - 4)}-${clean.slice(clean.length - 4)}`;
  }
  return clean;
}

export function isValidVehicleNumber(normalized: string): boolean {
  return VEHICLE_PLATE_REGEX.test(normalized);
}

export type VehicleValidationResult =
  | { ok: true; vehicle: string }
  | { ok: false; vehicle: string; error: string };

export function validateAndNormalizeVehicle(raw: string): VehicleValidationResult {
  const vehicle = normalizeVehicleNumber(raw);
  if (!isValidVehicleNumber(vehicle)) {
    return {
      ok: false,
      vehicle,
      error: `Use a valid Sri Lankan format: ${ACCEPTED_VEHICLE_FORMATS}.`,
    };
  }
  return { ok: true, vehicle };
}
