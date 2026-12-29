import type { GarageVehicleRecord } from './garageLogic.ts';
import {
  extractVehicleVisualSpecFromGarage,
  getMissingVehicleIdentityFields,
  hasSufficientSpecsForGemini,
  isUserProvidedVehiclePhoto,
  type VehicleMissingIdentityField,
} from './vehicleSideImageLogic.ts';

export type ExistingVehicleAuditStatus =
  | 'ok'
  | 'needs_image_upgrade'
  | 'needs_transparency_fix'
  | 'needs_user_confirmation'
  | 'needs_missing_specs';

export interface ExistingVehicleAuditItem {
  vehicleId: string;
  plate: string;
  status: ExistingVehicleAuditStatus;
  missingFields: VehicleMissingIdentityField[];
  missingFieldLabels: string[];
  hasGenericOrUnverifiedImage: boolean;
  hasVisibleBackgroundOrUnverifiedAlpha: boolean;
  hasGenerationOrIdentityMismatch: boolean;
  needsUserConfirmation: boolean;
  preservesUserPhoto: boolean;
  canAutoResolveImageWithoutPaidCalls: boolean;
}

const MISSING_FIELD_LABELS: Record<VehicleMissingIdentityField, string> = {
  brand: 'Marca',
  line: 'Línea o referencia comercial',
  year: 'Año del modelo',
  color: 'Color',
};

/**
 * Pure non-destructive audit for already-registered vehicles in the user's garage.
 * - NEVER deletes any vehicle, document, history, purchase, or user-provided photo.
 * - NEVER triggers paid PlacApi calls.
 * - Detects:
 *   1. Vehicles missing exact brand/line/year/color specs (`needs_missing_specs`).
 *   2. Vehicles with generic, wrong-generation, or unverified images (`needs_image_upgrade`).
 *   3. Vehicles whose current non-user image has unverified transparency / visible background (`needs_transparency_fix`).
 *   4. Vehicles whose representative image still awaits user visual confirmation (`needs_user_confirmation`).
 */
export function auditExistingGarageVehicle(
  vehicle: GarageVehicleRecord
): ExistingVehicleAuditItem {
  const spec = extractVehicleVisualSpecFromGarage(vehicle);
  const missingFields = getMissingVehicleIdentityFields(spec);
  const isUserPhoto = isUserProvidedVehiclePhoto(
    vehicle.meta.sideImageSource,
    vehicle.meta.sideImageStoragePath
  );

  const hasExactIdentity = hasSufficientSpecsForGemini(spec);
  const hasVerifiedCarImages = vehicle.meta.carImagesRef?.verifiedFound === true;

  // Detect generation/year mismatch between persisted CarImages ref and current vehicle specs
  const refYear = vehicle.meta.carImagesRef?.year ?? '';
  const hasGenerationOrIdentityMismatch =
    !isUserPhoto &&
    Boolean(
      vehicle.meta.carImagesRef &&
        ((refYear && spec.year && refYear !== spec.year) ||
          (vehicle.meta.carImagesRef.make &&
            spec.brand &&
            !spec.brand.toLowerCase().includes(vehicle.meta.carImagesRef.make.toLowerCase()) &&
            !vehicle.meta.carImagesRef.make.toLowerCase().includes(spec.brand.toLowerCase())))
    );

  const hasGenericOrUnverifiedImage =
    !isUserPhoto &&
    !hasVerifiedCarImages &&
    (!vehicle.meta.sideImageSource ||
      vehicle.meta.sideImageSource === 'generic_silhouette' ||
      vehicle.meta.sideImageSource === 'studio_default');

  const imageUrlLower = (vehicle.meta.sideImageUrl ?? '').toLowerCase();
  const hasVisibleBackgroundOrUnverifiedAlpha =
    !isUserPhoto &&
    (vehicle.meta.imageTransparentVerified === false ||
      imageUrlLower.endsWith('.jpg') ||
      imageUrlLower.endsWith('.jpeg'));

  const needsUserConfirmation =
    !isUserPhoto &&
    (vehicle.meta.imageRequiresUserConfirmation === true ||
      vehicle.meta.imageVerificationStatus === 'representative_unverified');

  let status: ExistingVehicleAuditStatus = 'ok';
  if (!hasExactIdentity) {
    status = 'needs_missing_specs';
  } else if (hasGenericOrUnverifiedImage || hasGenerationOrIdentityMismatch) {
    status = 'needs_image_upgrade';
  } else if (hasVisibleBackgroundOrUnverifiedAlpha) {
    status = 'needs_transparency_fix';
  } else if (needsUserConfirmation) {
    status = 'needs_user_confirmation';
  }

  return {
    vehicleId: vehicle.id,
    plate: vehicle.plate,
    status,
    missingFields,
    missingFieldLabels: missingFields.map((f) => MISSING_FIELD_LABELS[f]),
    hasGenericOrUnverifiedImage,
    hasVisibleBackgroundOrUnverifiedAlpha,
    hasGenerationOrIdentityMismatch,
    needsUserConfirmation,
    preservesUserPhoto: isUserPhoto,
    canAutoResolveImageWithoutPaidCalls:
      !isUserPhoto &&
      hasExactIdentity &&
      (hasGenericOrUnverifiedImage ||
        hasGenerationOrIdentityMismatch ||
        hasVisibleBackgroundOrUnverifiedAlpha),
  };
}

/**
 * Audits all registered vehicles in a garage non-destructively.
 */
export function auditExistingGarageVehicles(
  vehicles: readonly GarageVehicleRecord[]
): ExistingVehicleAuditItem[] {
  return vehicles.map((v) => auditExistingGarageVehicle(v));
}
