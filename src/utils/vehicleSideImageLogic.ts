import type { GarageVehicleRecord } from './garageLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';

export type VehicleBodyArchetype =
  | 'sedan'
  | 'hatchback'
  | 'suv'
  | 'pickup'
  | 'moto_naked'
  | 'moto_scooter'
  | 'moto_adventure'
  | 'moto_sport';

export type VehiclePowertrainType = 'combustion' | 'hibrido' | 'electrico';

export type VehicleImageVerificationStatus =
  | 'verified'
  | 'representative_unverified'
  | 'user_confirmed'
  | 'pending';

export interface VehicleVisualSpec {
  vehicleType: 'carro' | 'moto';
  brand: string;
  line: string;
  model: string;
  year: string;
  color: string;
  bodywork: string;
  version: string;
  trimLevel?: string;
  generation?: string;
  powertrain?: VehiclePowertrainType;
  engineSpec?: string;
  vehicleClassLabel: string;
  displacementCc: string;
}

export type VehiclePaintMode = 'white' | 'black' | 'silver' | 'gray' | 'chromatic';

export interface VehiclePaintTarget {
  colorKey: string;
  displayLabel: string;
  mode: VehiclePaintMode;
  hue: number; // 0..360 (used when mode === 'chromatic')
  saturation: number; // 0..1
  lightnessShift: number; // -0.25..0.25
}

export type VehicleImagePrioritySource =
  | 'user_photo'
  | 'manufacturer_official'
  | 'authorized_catalog'
  | 'gemini_representative'
  | 'generic_silhouette';

export type VehicleSideImageSourceTag =
  | VehicleImagePrioritySource
  | 'studio_default'
  | 'user_url'
  | 'provider_catalog'
  | 'carimages_api';

export interface VehicleImageAttribution {
  source: VehicleImagePrioritySource;
  priorityTier: 1 | 2 | 3 | 4 | 5;
  isRepresentative: boolean;
  label: string;
  notice: string;
}

export interface ResolvedVehicleStudioPlan {
  archetype: VehicleBodyArchetype;
  assetPath: string;
  paint: VehiclePaintTarget;
  renderKey: string;
  facingDirection: 'left';
  spec: VehicleVisualSpec;
}

export const VEHICLE_IMAGE_PRIORITY_ORDER: readonly VehicleImagePrioritySource[] = [
  'user_photo',
  'manufacturer_official',
  'authorized_catalog',
  'gemini_representative',
  'generic_silhouette',
] as const;

export const STUDIO_ARCHETYPE_ASSETS: Record<VehicleBodyArchetype, string> = {
  sedan: '/assets/vehicles/sedan.jpg',
  hatchback: '/assets/vehicles/hatchback.jpg',
  suv: '/assets/vehicles/suv.jpg',
  pickup: '/assets/vehicles/pickup.jpg',
  moto_naked: '/assets/vehicles/moto_naked.jpg',
  moto_scooter: '/assets/vehicles/moto_scooter.jpg',
  moto_adventure: '/assets/vehicles/moto_adventure.jpg',
  moto_sport: '/assets/vehicles/moto_sport.jpg',
};

const RENDER_ENGINE_VERSION = 'v5';

export function isValidVehicleImageVerificationStatus(
  val: unknown
): val is VehicleImageVerificationStatus {
  return (
    val === 'verified' ||
    val === 'representative_unverified' ||
    val === 'user_confirmed' ||
    val === 'pending'
  );
}

export function isValidVehicleSideImageSource(
  val: unknown
): val is VehicleSideImageSourceTag {
  return (
    val === 'user_photo' ||
    val === 'manufacturer_official' ||
    val === 'authorized_catalog' ||
    val === 'gemini_representative' ||
    val === 'generic_silhouette' ||
    val === 'studio_default' ||
    val === 'user_url' ||
    val === 'provider_catalog' ||
    val === 'carimages_api'
  );
}

export function isUserProvidedVehiclePhoto(
  source?: VehicleSideImageSourceTag | null,
  storagePath?: string | null
): boolean {
  if (source === 'user_photo' || source === 'user_url') return true;
  if (typeof storagePath === 'string' && storagePath.includes('/photos/')) return true;
  return false;
}

export function describeVehicleImageSource(
  source?: VehicleSideImageSourceTag | null
): VehicleImageAttribution {
  switch (source) {
    case 'user_photo':
    case 'user_url':
      return {
        source: 'user_photo',
        priorityTier: 1,
        isRepresentative: false,
        label: 'Fotografía real del propietario',
        notice: 'Fotografía real proporcionada por ti para este vehículo.',
      };
    case 'manufacturer_official':
      return {
        source: 'manufacturer_official',
        priorityTier: 2,
        isRepresentative: false,
        label: 'Imagen oficial del fabricante',
        notice: 'Imagen oficial del fabricante con licencia de uso.',
      };
    case 'authorized_catalog':
    case 'provider_catalog':
    case 'carimages_api':
      return {
        source: 'authorized_catalog',
        priorityTier: 3,
        isRepresentative: true,
        label:
          source === 'carimages_api'
            ? 'Catálogo automotriz oficial (CarImages API)'
            : 'Catálogo automotriz autorizado',
        notice:
          'Imagen representativa de catálogo automotriz autorizado. No es una fotografía real de tu vehículo.',
      };
    case 'gemini_representative':
      return {
        source: 'gemini_representative',
        priorityTier: 4,
        isRepresentative: true,
        label: 'Imagen representativa generada',
        notice:
          'Imagen representativa generada con IA según los datos disponibles. No es una fotografía real de tu vehículo.',
      };
    case 'generic_silhouette':
    case 'studio_default':
    default:
      return {
        source: 'generic_silhouette',
        priorityTier: 5,
        isRepresentative: true,
        label: 'Silueta representativa del tipo de vehículo',
        notice:
          'Imagen representativa genérica del tipo de vehículo. No es una fotografía real de tu vehículo.',
      };
  }
}

export type VehicleMissingIdentityField = 'brand' | 'line' | 'year' | 'color';

/**
 * Returns the list of indispensable identity fields missing from a vehicle spec
 * so Troppa can prompt the user ONLY for missing data without inventing anything.
 */
export function getMissingVehicleIdentityFields(
  spec: Pick<VehicleVisualSpec, 'brand' | 'line' | 'model' | 'year' | 'color'>
): VehicleMissingIdentityField[] {
  const missing: VehicleMissingIdentityField[] = [];
  if (cleanToken(spec.brand, 60).length < 2) missing.push('brand');
  const resolvedLine = cleanToken(spec.line || spec.model, 60);
  if (resolvedLine.length < 1 || /^\d{4}$/.test(resolvedLine)) missing.push('line');
  const yearDigits = cleanToken(spec.year, 8).replace(/\D/g, '');
  if (yearDigits.length !== 4) missing.push('year');
  if (cleanToken(spec.color, 48).length < 2) missing.push('color');
  return missing;
}

/**
 * Returns true only when concrete vehicle identity fields (brand + model/line) exist,
 * preventing Gemini generation or catalog APIs from resolving by brand or type alone.
 */
export function hasSufficientSpecsForGemini(spec: VehicleVisualSpec): boolean {
  const brand = cleanToken(spec.brand, 60);
  const modelOrLine = cleanToken(spec.model || spec.line, 60);
  if (brand.length < 2 || modelOrLine.length < 1) return false;
  // Block brand-only or year-as-line accidents
  if (/^\d{4}$/.test(modelOrLine)) return false;
  return true;
}

/**
 * Conservatively identifies the factory generation of widely registered Colombian vehicles
 * ONLY when brand, model, and year match a well-known production run.
 * Returns '' whenever uncertain so Troppa NEVER invents or hallucinates a generation.
 */
export function inferVehicleGeneration(params: {
  brand?: string | null;
  model?: string | null;
  line?: string | null;
  year?: string | null;
  explicitGeneration?: string | null;
}): string {
  const explicit = cleanToken(params.explicitGeneration, 48);
  if (explicit) return explicit;

  const rawYear = cleanToken(params.year, 8).replace(/[^0-9]/g, '');
  const yearNum = Number(rawYear);
  if (rawYear.length !== 4 || !Number.isFinite(yearNum) || yearNum < 1990 || yearNum > 2035) {
    return '';
  }

  const brand = normalizeAsciiLower(params.brand ?? '');
  const modelText = normalizeAsciiLower(
    [params.model, params.line].filter(Boolean).join(' ')
  );
  if (!brand || !modelText) return '';

  // Motorcycles — exact model isolation (e.g. Yamaha MT-03 vs MT-07)
  if (brand.includes('yamaha')) {
    if (/\bmt[\s-]?0?3\b/.test(modelText)) {
      if (yearNum >= 2020) return '2nd Gen';
      if (yearNum >= 2016) return '1st Gen';
    }
    if (/\bmt[\s-]?0?7\b/.test(modelText)) {
      if (yearNum >= 2021) return '3rd Gen';
      if (yearNum >= 2018) return '2nd Gen';
      if (yearNum >= 2014) return '1st Gen';
    }
    if (/\bnmax\b/.test(modelText)) {
      if (yearNum >= 2020) return '2nd Gen';
      if (yearNum >= 2015) return '1st Gen';
    }
    if (/\bxtz[\s-]?125\b/.test(modelText) && yearNum >= 2015) {
      return '1st Gen';
    }
    if (/\byzf[\s-]?r3\b|\br3\b/.test(modelText)) {
      if (yearNum >= 2019) return '2nd Gen';
      if (yearNum >= 2015) return '1st Gen';
    }
  }

  if (brand.includes('bajaj')) {
    if (/\bpulsar\s*ns\s*200\b/.test(modelText)) {
      if (yearNum >= 2024) return '2024 Facelift';
      if (yearNum >= 2012) return '1st Gen';
    }
  }

  if (brand.includes('bmw')) {
    if (/\bs\s*1000\s*rr\b/.test(modelText)) {
      if (yearNum >= 2019) return 'K67 (2019–2026)';
      if (yearNum >= 2010) return 'K46 (2010–2018)';
    }
    if (/\br\s*1300\s*gs\b/.test(modelText) && yearNum >= 2024) return '1st Gen';
    if (/\br\s*1250\s*gs\b/.test(modelText) && yearNum >= 2019) return '1st Gen';
  }

  if (brand.includes('suzuki')) {
    if (/\bgixxer\s*250\b/.test(modelText) && yearNum >= 2019) return '1st Gen';
    if (/\bswift\b/.test(modelText)) {
      if (yearNum >= 2024) return '4th Gen';
      if (yearNum >= 2018) return '3rd Gen';
    }
  }

  // Cars, SUVs, Pickups & Electric Vehicles popular in Colombia
  if (brand.includes('mazda')) {
    if (/\bmazda\s*3\b|\b^3$\b|\b3\b/.test(modelText) && !/\bcx[\s-]?3/.test(modelText)) {
      if (yearNum >= 2019) return '4th Gen (BP)';
      if (yearNum >= 2014) return '3rd Gen (BM)';
    }
    if (/\bcx[\s-]?30\b/.test(modelText) && yearNum >= 2020) {
      return '1st Gen (DM)';
    }
    if (/\bcx[\s-]?5\b/.test(modelText)) {
      if (yearNum >= 2017) return '2nd Gen (KF)';
      if (yearNum >= 2012) return '1st Gen (KE)';
    }
    if (/\bmazda\s*2\b|\b^2$\b/.test(modelText)) {
      if (yearNum >= 2015) return '3rd Gen (DJ)';
    }
  }

  if (brand.includes('toyota')) {
    if (/\bhilux\b/.test(modelText)) {
      if (yearNum >= 2016) return '8th Gen (AN120)';
      if (yearNum >= 2005) return '7th Gen (AN10)';
    }
    if (/\bcorolla\s*cross\b/.test(modelText) && yearNum >= 2021) {
      return '1st Gen (XG10)';
    }
    if (/\bcorolla\b/.test(modelText) && !/\bcross\b/.test(modelText)) {
      if (yearNum >= 2019) return '12th Gen (E210)';
      if (yearNum >= 2014) return '11th Gen (E170)';
    }
    if (/\brav\s*4\b/.test(modelText)) {
      if (yearNum >= 2019) return '5th Gen (XA50)';
      if (yearNum >= 2013) return '4th Gen (XA40)';
    }
    if (/\bfortuner\b|\bsw4\b/.test(modelText) && yearNum >= 2016) {
      return '2nd Gen (AN160)';
    }
  }

  if (brand.includes('renault')) {
    if (/\bduster\b/.test(modelText)) {
      if (yearNum >= 2021) return '2nd Gen';
      if (yearNum >= 2012) return '1st Gen';
    }
    if (/\bkwid\b/.test(modelText) && yearNum >= 2019) {
      return '1st Gen';
    }
    if (/\blogan\b|\bsandero\b|\bstepway\b/.test(modelText) && yearNum >= 2015) {
      return '2nd Gen';
    }
  }

  if (brand.includes('chevrolet')) {
    if (/\bonix\b/.test(modelText)) {
      if (yearNum >= 2020) return '2nd Gen';
      if (yearNum >= 2013) return '1st Gen';
    }
    if (/\btracker\b/.test(modelText)) {
      if (yearNum >= 2020) return '2nd Gen';
      if (yearNum >= 2013) return '1st Gen';
    }
  }

  if (brand.includes('kia')) {
    if (/\bpicanto\b/.test(modelText)) {
      if (yearNum >= 2018) return '3rd Gen (JA)';
      if (yearNum >= 2012) return '2nd Gen (TA)';
    }
    if (/\bsportage\b/.test(modelText)) {
      if (yearNum >= 2022) return '5th Gen (NQ5)';
      if (yearNum >= 2016) return '4th Gen (QL)';
    }
  }

  if (brand.includes('byd')) {
    if (/\byuan\s*up\b|\batto\s*2\b/.test(modelText) && yearNum >= 2024) {
      return '1st Gen';
    }
    if (/\byuan\s*plus\b|\batto\s*3\b/.test(modelText) && yearNum >= 2022) {
      return '1st Gen';
    }
    if (/\bseagull\b|\bdolphin\s*mini\b/.test(modelText) && yearNum >= 2023) {
      return '1st Gen';
    }
    if (/\bdolphin\b/.test(modelText) && !/\bmini\b/.test(modelText) && yearNum >= 2021) {
      return '1st Gen';
    }
    if (/\bsong\s*plus\b/.test(modelText) && yearNum >= 2021) {
      return '1st Gen';
    }
  }

  if (brand.includes('tesla')) {
    if (/\bmodel\s*3\b/.test(modelText)) {
      if (yearNum >= 2024) return 'Highland Refresh';
      if (yearNum >= 2018) return '1st Gen';
    }
    if (/\bmodel\s*y\b/.test(modelText) && yearNum >= 2020) {
      return yearNum >= 2025 ? 'Juniper Refresh' : '1st Gen';
    }
  }

  if (brand.includes('nissan')) {
    if (/\bfrontier\b|\bnp300\b/.test(modelText) && yearNum >= 2015) {
      return '3rd Gen (D23)';
    }
    if (/\bleaf\b/.test(modelText)) {
      if (yearNum >= 2018) return '2nd Gen (ZE1)';
    }
    if (/\bversa\b/.test(modelText) && yearNum >= 2020) {
      return '3rd Gen (N18)';
    }
  }

  if (brand.includes('hyundai')) {
    if (/\bkona\b/.test(modelText)) {
      if (yearNum >= 2024) return '2nd Gen (SX2)';
      if (yearNum >= 2018) return '1st Gen (OS)';
    }
    if (/\btucson\b/.test(modelText)) {
      if (yearNum >= 2022) return '4th Gen (NX4)';
      if (yearNum >= 2016) return '3rd Gen (TL)';
    }
  }

  if (brand.includes('mazda')) {
    if (/\bcx[\s-]?30\b/.test(modelText) && yearNum >= 2020) {
      return '1st Gen (DM)';
    }
    if (/\bcx[\s-]?5\b/.test(modelText)) {
      if (yearNum >= 2017) return '2nd Gen (KF)';
      if (yearNum >= 2012) return '1st Gen (KE)';
    }
    if (/\b(?:mazda\s*)?3\b/.test(modelText) && !/\bcx[\s-]?30?\b/.test(modelText)) {
      if (yearNum >= 2019) return '4th Gen (BP)';
      if (yearNum >= 2014) return '3rd Gen (BM/BN)';
    }
  }

  if (brand.includes('bajaj')) {
    if (/\b(?:pulsar\s*)?ns[\s-]?200\b/.test(modelText)) {
      if (yearNum >= 2020) return 'NS 200 FI / BS6';
      if (yearNum >= 2012) return 'NS 200 1st Gen';
    }
    if (/\b(?:pulsar\s*)?ns[\s-]?160\b/.test(modelText) && yearNum >= 2017) {
      return 'NS 160';
    }
    if (/\b(?:pulsar\s*)?rs[\s-]?200\b/.test(modelText) && yearNum >= 2015) {
      return 'RS 200';
    }
  }

  return '';
}

/**
 * Dynamically builds the exact required catalog photography prompt using EXCLUSIVELY
 * available vehicle attributes — never inventing unknown years, versions, generations, or colors.
 */
export function buildVehicleImageGenerationPrompt(spec: VehicleVisualSpec): string {
  const rawYear = cleanToken(spec.year, 8).replace(/[^0-9]/g, '');
  const yearNum = Number(rawYear);
  const year =
    rawYear.length === 4 && Number.isFinite(yearNum) && yearNum >= 1950 && yearNum <= 2035
      ? rawYear
      : '';

  const brand = cleanToken(spec.brand, 60);
  let model = cleanToken(spec.model || spec.line, 60);

  // Avoid repeating brand inside model (e.g., brand "MAZDA" + model "MAZDA 3" -> "3", or "YAMAHA" + "YAMAHA MT-03" -> "MT-03")
  if (brand && model && normalizeAsciiLower(model).startsWith(normalizeAsciiLower(brand) + ' ')) {
    model = model.slice(brand.length).trim();
  }

  let version = cleanToken(spec.version, 48);
  if (
    version &&
    model &&
    normalizeAsciiLower(model).includes(normalizeAsciiLower(version))
  ) {
    version = '';
  }

  let generation = cleanToken(
    spec.generation ||
      inferVehicleGeneration({
        brand,
        model: spec.model,
        line: spec.line,
        year,
      }),
    48
  );
  if (
    generation &&
    (normalizeAsciiLower(model).includes(normalizeAsciiLower(generation)) ||
      normalizeAsciiLower(version).includes(normalizeAsciiLower(generation)))
  ) {
    generation = '';
  }

  const color = cleanToken(spec.color, 48);
  const trimLevel = cleanToken(spec.trimLevel, 48);
  const trimClean =
    trimLevel &&
    !normalizeAsciiLower(model).includes(normalizeAsciiLower(trimLevel)) &&
    !normalizeAsciiLower(version).includes(normalizeAsciiLower(trimLevel))
      ? trimLevel
      : '';
  const engineSpec = cleanToken(spec.engineSpec, 48);
  const engineClean =
    engineSpec &&
    !normalizeAsciiLower(model).includes(normalizeAsciiLower(engineSpec)) &&
    !normalizeAsciiLower(version).includes(normalizeAsciiLower(engineSpec))
      ? engineSpec
      : '';
  const displacementClause =
    spec.vehicleType === 'moto' && spec.displacementCc && !model.includes(spec.displacementCc.replace(/\D/g, ''))
      ? `${spec.displacementCc.replace(/\D/g, '')}cc`
      : '';

  const vehicleParts = [year, brand, model, version, trimClean, generation, displacementClause, engineClean].filter(Boolean);
  const subject =
    vehicleParts.length > 0
      ? vehicleParts.join(' ')
      : spec.vehicleType === 'carro'
        ? 'modern car'
        : 'modern motorcycle';

  const colorClause = color ? ` in ${color}` : '';

  return `Create a highly accurate photorealistic automotive catalog image of a ${subject}${colorClause}. Exact manufacturer body design, realistic proportions, accurate headlights, wheels, mirrors and original components. Perfect full side profile facing left. Entire vehicle visible. Isolated vehicle with a completely transparent background and real alpha channel. No scenery, no floor, no people, no text, no watermark. Professional automotive product photography.`;
}

function cleanToken(val: unknown, maxLen = 60): string {
  return String(val ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeAsciiLower(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugSegment(raw: string, maxLen = 20): string {
  return normalizeAsciiLower(raw)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
}

/**
 * Extracts a trim / version cue (e.g. "Grand Touring LX", "RS", "ABS FI", "4x4")
 * from Fasecolda reference strings or RUNT line descriptions when available.
 */
export function extractVehicleVersionHint(params: {
  line?: string | null;
  model?: string | null;
  fasecoldaReferencia?: string | null;
  explicitVersion?: string | null;
}): string {
  const explicit = cleanToken(params.explicitVersion, 48);
  if (explicit) return explicit;

  const ref = cleanToken(params.fasecoldaReferencia, 80);
  if (ref) {
    const baseLine = normalizeAsciiLower(cleanToken(params.line ?? params.model, 60));
    const refNorm = normalizeAsciiLower(ref);
    if (baseLine && refNorm.startsWith(baseLine)) {
      const remainder = ref.slice(baseLine.length).replace(/^[\s\-/]+/, '').trim();
      if (remainder.length >= 2) return remainder.slice(0, 48);
    }
    return ref.slice(0, 48);
  }

  const combined = cleanToken(params.line || params.model, 80);
  if (!combined) return '';
  const trimMatch = combined.match(
    /\b(grand\s+touring(?:\s+lx)?|touring|prime|premier|limited|platinum|titanium|exclusive|luxury|highline|comfortline|trendline|sportline|adventure|heritage|scrambler|rally|x-?line|gt-?line|rs|lx|ex|glx|gls|se|xle|xse|ltz|lt|ls|abs|fi|4x4|awd|hybrid|hibrido|ev|turbo|pro|max|plus)\b/i
  );
  return trimMatch ? trimMatch[0].trim().slice(0, 48) : '';
}

/**
 * Infers powertrain ('electrico' | 'hibrido' | 'combustion') from fuelType or model text.
 */
export function inferVehiclePowertrain(params: {
  explicitPowertrain?: VehiclePowertrainType | null;
  fuelType?: string | null;
  model?: string | null;
  line?: string | null;
}): VehiclePowertrainType {
  if (
    params.explicitPowertrain === 'electrico' ||
    params.explicitPowertrain === 'hibrido'
  ) {
    return params.explicitPowertrain;
  }
  const combined = normalizeAsciiLower(
    [params.fuelType, params.model, params.line].filter(Boolean).join(' ')
  );
  if (
    /\b(electrico|electrica|electric|bev|e-?tech|ev|tesla|byd\s*(yuan|dolphin|seagull|seal|atto))\b/.test(
      combined
    )
  ) {
    return 'electrico';
  }
  if (/\b(hibrido|hibrida|hybrid|phev|hev|mhev|e-?power)\b/.test(combined)) {
    return 'hibrido';
  }
  return 'combustion';
}

/**
 * Builds a normalized visual specification from a GarageVehicleRecord (already synced with PlacApi).
 */
export function extractVehicleVisualSpecFromGarage(
  vehicle: GarageVehicleRecord
): VehicleVisualSpec {
  const brand = cleanToken(vehicle.profile.vehicle.brand, 60);
  const line = cleanToken(vehicle.meta.line || vehicle.profile.vehicle.model, 60);
  const model = cleanToken(vehicle.profile.vehicle.model || vehicle.meta.line, 60);
  const year = cleanToken(vehicle.profile.vehicle.year, 8);
  const explicitVersion = cleanToken(
    (vehicle.meta as { version?: string }).version ?? '',
    48
  );
  const explicitGeneration = cleanToken(
    (vehicle.meta as { generation?: string }).generation ?? '',
    48
  );
  const powertrain = inferVehiclePowertrain({
    explicitPowertrain: vehicle.meta.powertrain,
    fuelType: vehicle.meta.fuelType,
    model,
    line,
  });

  const explicitTrimLevel = cleanToken(
    (vehicle.meta as { trimLevel?: string }).trimLevel ?? '',
    48
  );
  const explicitEngineSpec = cleanToken(
    (vehicle.meta as { engineSpec?: string }).engineSpec ?? '',
    48
  );
  const resolvedVersion = extractVehicleVersionHint({
    line,
    model,
    explicitVersion,
  });

  return {
    vehicleType: vehicle.profile.vehicle.type === 'carro' ? 'carro' : 'moto',
    brand,
    line,
    model,
    year,
    color: cleanToken(vehicle.meta.color, 48),
    bodywork: cleanToken(vehicle.meta.bodywork, 60),
    version: resolvedVersion,
    trimLevel: explicitTrimLevel || resolvedVersion,
    generation: inferVehicleGeneration({
      brand,
      model,
      line,
      year,
      explicitGeneration,
    }),
    powertrain,
    engineSpec: explicitEngineSpec || cleanToken(vehicle.meta.fuelType, 40),
    vehicleClassLabel: cleanToken(vehicle.meta.vehicleClassLabel, 60),
    displacementCc: cleanToken(vehicle.profile.vehicle.displacementCc, 24),
  };
}

/**
 * Builds a normalized visual specification directly from a PlacApiFullBundle response.
 */
export function extractVehicleVisualSpecFromPlacApi(
  bundle: PlacApiFullBundle
): VehicleVisualSpec {
  const v = bundle.vehicle;
  const claseNorm = normalizeAsciiLower(v.claseVehiculo ?? '');
  const isMoto =
    v.tipoVehiculoDetectado === 'moto' ||
    claseNorm.includes('moto') ||
    claseNorm.includes('ciclomotor') ||
    claseNorm.includes('cuatrimoto');

  const brand = cleanToken(v.marca, 60);
  const line = cleanToken(v.linea, 60);
  const year = cleanToken(v.modelo, 8);
  const powertrain = inferVehiclePowertrain({
    fuelType: v.combustible,
    model: line,
    line,
  });

  const resolvedVersion = extractVehicleVersionHint({
    line,
    fasecoldaReferencia: bundle.fasecolda?.referencia ?? null,
  });

  return {
    vehicleType: isMoto ? 'moto' : 'carro',
    brand,
    line,
    model: line,
    year,
    color: cleanToken(v.color, 48),
    bodywork: cleanToken(v.carroceria, 60),
    version: resolvedVersion,
    trimLevel: resolvedVersion,
    generation: inferVehicleGeneration({
      brand,
      model: line,
      line,
      year,
    }),
    powertrain,
    engineSpec: cleanToken(v.combustible, 40),
    vehicleClassLabel: cleanToken(v.claseVehiculo, 60),
    displacementCc: v.cilindraje !== null ? String(v.cilindraje) : '',
  };
}

/**
 * Classifies any Colombian car or motorcycle into its closest photographic studio body archetype
 * using PlacApi bodywork (`carrocería`), vehicle class, brand, line, and version signals.
 */
export function classifyVehicleBodyArchetype(spec: VehicleVisualSpec): VehicleBodyArchetype {
  const haystack = normalizeAsciiLower(
    [
      spec.bodywork,
      spec.vehicleClassLabel,
      spec.brand,
      spec.line,
      spec.model,
      spec.version,
    ]
      .filter(Boolean)
      .join(' ')
  );

  if (spec.vehicleType === 'moto') {
    const scooterPatterns = [
      /\bscooter\b/,
      /\bmoped\b/,
      /\bciclomotor\b/,
      /\bnmax\b/,
      /\bxmax\b/,
      /\btmax\b/,
      /\bpcx\b/,
      /\badv\s*1[56]0\b/,
      /\bburgman\b/,
      /\bagility\b/,
      /\bbws\b/,
      /\bvespa\b/,
      /\bdynamic\b/,
      /\bkymco\b/,
      /\bsym\b/,
      /\bcruisym\b/,
      /\bclick\b/,
      /\bdio\b/,
      /\bjet\s*\d*\b/,
      /\bautomatica\b/,
      /\baerox\b/,
      /\bneo'?s\b/,
      /\bntorq\b/,
      /\baccess\s*125\b/,
      /\bavenis\b/,
    ];
    if (scooterPatterns.some((re) => re.test(haystack))) {
      return 'moto_scooter';
    }

    const adventurePatterns = [
      /\badventure\b/,
      /\benduro\b/,
      /\bdoble\s*proposito\b/,
      /\btrail\b/,
      /\btouring\b/,
      /\bxtz\b/,
      /\bxre\b/,
      /\bxr\s*1[59]0\b/,
      /\bdr\s*(150|200|650)\b/,
      /\bdrz\b/,
      /\bklx\b/,
      /\bklr\b/,
      /\bversys\b/,
      /\bv-?strom\b/,
      /\btenere\b/,
      /\b(f|r|g)\s*(310|750|800|850|900|1200|1250|1300)\s*gs\b/,
      /\btiger\b/,
      /\bhimalayan\b/,
      /\btt\s*(125|150|200|250)\b/,
      /\bttr\b/,
      /\bttx\b/,
      /\bnxr\b/,
      /\bbros\b/,
      /\bcrf\b/,
      /\bafrica\s*twin\b/,
      /\btransalp\b/,
      /\bmultistrada\b/,
      /\btrk\b/,
      /\b(450|700|800)\s*mt\b/,
      /\bnc\s*750\s*x\b/,
      /\bcb\s*500\s*x\b/,
      /\bnx\s*500\b/,
      /\bxpulse\b/,
    ];
    if (adventurePatterns.some((re) => re.test(haystack))) {
      return 'moto_adventure';
    }

    const sportPatterns = [
      /\bdeportiv/,
      /\bsupersport\b/,
      /\bsport\b/,
      /\bcarenad/,
      /\byzf\b/,
      /\br15\b/,
      /\br3\b/,
      /\br6\b/,
      /\br7\b/,
      /\br1\b/,
      /\bninja\b/,
      /\bzx-?\d+\b/,
      /\bcbr\b/,
      /\bgsx-?r\b/,
      /\bgixxer\s*sf\b/,
      /\brc\s*(125|200|390)\b/,
      /\brs\s*200\b/,
      /\bapache\s*rr\b/,
      /\bs\s*1000\s*rr\b/,
      /\bpanigale\b/,
      /\bdaytona\b/,
      /\b(250|300|450)\s*sr\b/,
      /\bvoge\s*\d+\s*rr\b/,
    ];
    if (sportPatterns.some((re) => re.test(haystack))) {
      return 'moto_sport';
    }

    return 'moto_naked';
  }

  // Cars / Automóviles & Camionetas
  const pickupPatterns = [
    /\bpick-?\s*up\b/,
    /\bplaton\b/,
    /\bestacas\b/,
    /\bdoble\s*cabina\b/,
    /\bhilux\b/,
    /\branger\b/,
    /\bfrontier\b/,
    /\bnp300\b/,
    /\bd-?max\b/,
    /\bl200\b/,
    /\btriton\b/,
    /\bamarok\b/,
    /\bcolorado\b/,
    /\bsilverado\b/,
    /\bf-?150\b/,
    /\bram\b/,
    /\boroch\b/,
    /\bmontana\b/,
    /\bsaveiro\b/,
    /\bstrada\b/,
    /\balaskan\b/,
    /\bbt-?50\b/,
    /\bpoer\b/,
    /\bwingle\b/,
    /\btacoma\b/,
    /\bgladiator\b/,
    /\bmaverick\b/,
  ];
  if (pickupPatterns.some((re) => re.test(haystack))) {
    return 'pickup';
  }

  const suvPatterns = [
    /\bsuv\b/,
    /\bcamioneta\b/,
    /\bwagon\b/,
    /\bstation\b/,
    /\bcabinado\b/,
    /\bcampero\b/,
    /\bcrossover\b/,
    /\btodoterreno\b/,
    /\bcx-?(3|30|5|50|60|70|9|90)\b/,
    /\bduster\b/,
    /\bkoleos\b/,
    /\bcaptur\b/,
    /\bkardian\b/,
    /\btracker\b/,
    /\bcaptiva\b/,
    /\btrailblazer\b/,
    /\bblazer\b/,
    /\btahoe\b/,
    /\bcorolla\s*cross\b/,
    /\byaris\s*cross\b/,
    /\brav\s*4\b/,
    /\bfortuner\b/,
    /\bprado\b/,
    /\bland\s*cruiser\b/,
    /\b4runner\b/,
    /\bsportage\b/,
    /\bseltos\b/,
    /\bsonet\b/,
    /\bstonic\b/,
    /\bsorento\b/,
    /\bniro\b/,
    /\btucson\b/,
    /\bkona\b/,
    /\bcreta\b/,
    /\bvenue\b/,
    /\bsanta\s*fe\b/,
    /\bpalisade\b/,
    /\bkicks\b/,
    /\bqashqai\b/,
    /\bx-?trail\b/,
    /\bpathfinder\b/,
    /\bvitara\b/,
    /\bjimny\b/,
    /\bfronx\b/,
    /\bs-?cross\b/,
    /\bt-?cross\b/,
    /\bnivus\b/,
    /\btaos\b/,
    /\btiguan\b/,
    /\bteramont\b/,
    /\b(cr|hr|zr|wr)-?v\b/,
    /\bpilot\b/,
    /\bescape\b/,
    /\bbronco\b/,
    /\bexplorer\b/,
    /\bedge\b/,
    /\bterritory\b/,
    /\becosport\b/,
    /\b(2008|3008|5008)\b/,
    /\baircross\b/,
    /\bcompass\b/,
    /\brenegade\b/,
    /\bwrangler\b/,
    /\bcherokee\b/,
    /\bforester\b/,
    /\bcrosstrek\b/,
    /\boutback\b/,
    /\btiggo\b/,
    /\bjolion\b/,
    /\bsong\b/,
    /\byuan\b/,
    /\batto\b/,
    /\bseal\s*u\b/,
    /\bx[1234567]\b/,
    /\bq[23578]\b/,
    /\bgl[abceks]\b/,
    /\bcayenne\b/,
    /\bmacan\b/,
    /\bxc(40|60|90)\b/,
  ];
  if (suvPatterns.some((re) => re.test(haystack))) {
    return 'suv';
  }

  const hatchbackPatterns = [
    /\bhatchback\b/,
    /\bhatch\b/,
    /\b5\s*puertas\b/,
    /\bcompacto\b/,
    /\bpicanto\b/,
    /\bmorning\b/,
    /\bspark\b/,
    /\bbeat\b/,
    /\bonix\s*hb\b/,
    /\bsandero\b/,
    /\bstepway\b/,
    /\bkwid\b/,
    /\bclio\b/,
    /\btwingo\b/,
    /\bswift\b/,
    /\bbaleno\b/,
    /\bcelerio\b/,
    /\balto\b/,
    /\bs-?presso\b/,
    /\bi10\b/,
    /\bi20\b/,
    /\bhb20(?!\s*s)\b/,
    /\bmarch\b/,
    /\btiida\b/,
    /\bgol\b/,
    /\bpolo\b/,
    /\bgolf\b/,
    /\b208\b/,
    /\bc3\b/,
    /\bfiesta\b/,
    /\bmazda\s*2\b/,
    /\bfit\b/,
    /\bjazz\b/,
    /\bcooper\b/,
    /\ba1\b/,
    /\bseagull\b/,
    /\bdolphin\b/,
  ];
  if (hatchbackPatterns.some((re) => re.test(haystack))) {
    return 'hatchback';
  }

  return 'sedan';
}

/**
 * Resolves Colombian RUNT / PlacApi paint color descriptions (including metallic shades
 * and dual-tone names like "BLANCO PERLADO / NEGRO") into a calibrated photographic paint target.
 */
export function resolveVehiclePaintTarget(colorRaw?: string | null): VehiclePaintTarget {
  const raw = cleanToken(colorRaw, 48);
  if (!raw) {
    return {
      colorKey: 'plata_studio',
      displayLabel: 'Plata',
      mode: 'silver',
      hue: 210,
      saturation: 0.04,
      lightnessShift: 0,
    };
  }

  // For dual-tone strings ("ROJO / NEGRO" or "BLANCO - TECHO NEGRO"), prioritize the primary body paint
  const primarySegment = raw.split(/[/-]/)[0]?.trim() || raw;
  const norm = normalizeAsciiLower(primarySegment);

  // White / Pearl
  if (/\b(blanco|blanca|perla|perlado|nieve|marfil|hueso|glaciar|alpino|polar|ivory|white)\b/.test(norm)) {
    return {
      colorKey: 'blanco',
      displayLabel: raw,
      mode: 'white',
      hue: 210,
      saturation: 0.03,
      lightnessShift: 0.22,
    };
  }

  // Black / Obsidian
  if (/\b(negro|negra|ebano|obsidiana|carbon|onice|azabache|nebulosa|black|jet|nocturno)\b/.test(norm)) {
    return {
      colorKey: 'negro',
      displayLabel: raw,
      mode: 'black',
      hue: 215,
      saturation: 0.05,
      lightnessShift: -0.22,
    };
  }

  // Wine / Burgundy / Maroon (check BEFORE generic red!)
  if (/\b(vinotinto|vino|burdeos|granate|borgona|guinda|burgundy|maroon)\b/.test(norm)) {
    return {
      colorKey: 'vinotinto',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 344,
      saturation: 0.72,
      lightnessShift: -0.14,
    };
  }

  // Red / Crimson
  if (/\b(rojo|roja|carmes|escarlata|rubi|alma|cereza|ferrari|fuego|bermellon|red)\b/.test(norm)) {
    return {
      colorKey: 'rojo',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 356,
      saturation: 0.86,
      lightnessShift: -0.02,
    };
  }

  // Silver / Aluminum (check BEFORE generic gray!)
  if (/\b(plata|plateado|plateada|aluminio|cromo|silver|mercurio|satelite|estelar)\b/.test(norm)) {
    return {
      colorKey: 'plata',
      displayLabel: raw,
      mode: 'silver',
      hue: 210,
      saturation: 0.04,
      lightnessShift: 0.08,
    };
  }

  // Gray / Graphite / Gunmetal
  if (/\b(gris|grafito|plomo|raton|ceniza|antracita|titanio|maquina|humo|acero|pizarra|gray|grey|gunmetal)\b/.test(norm)) {
    const isDarkGray = /\b(oscuro|grafito|antracita|plomo|maquina|carbon|humo)\b/.test(norm);
    return {
      colorKey: isDarkGray ? 'gris_oscuro' : 'gris',
      displayLabel: raw,
      mode: 'gray',
      hue: 212,
      saturation: 0.06,
      lightnessShift: isDarkGray ? -0.1 : 0,
    };
  }

  // Sky / Light Blue vs Navy / Deep Blue vs Cobalt Blue
  if (/\b(azul|zafiro|cobalto|celeste|turquesa|cian|petroleo|indigo|marino|blue|navy)\b/.test(norm)) {
    if (/\b(celeste|cielo|claro|agua|turquesa|cian|ice)\b/.test(norm)) {
      return {
        colorKey: 'azul_celeste',
        displayLabel: raw,
        mode: 'chromatic',
        hue: 198,
        saturation: 0.78,
        lightnessShift: 0.1,
      };
    }
    if (/\b(marino|oscuro|profundo|noche|petroleo|medianoche|navy)\b/.test(norm)) {
      return {
        colorKey: 'azul_marino',
        displayLabel: raw,
        mode: 'chromatic',
        hue: 220,
        saturation: 0.74,
        lightnessShift: -0.15,
      };
    }
    return {
      colorKey: 'azul',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 213,
      saturation: 0.84,
      lightnessShift: -0.02,
    };
  }

  // Green (Lime / Olive / Emerald)
  if (/\b(verde|esmeralda|oliva|militar|bosque|lima|menta|jade|botella|green|khaki|caqui)\b/.test(norm)) {
    if (/\b(lima|limon|neon|acido|fosforescente)\b/.test(norm)) {
      return {
        colorKey: 'verde_lima',
        displayLabel: raw,
        mode: 'chromatic',
        hue: 84,
        saturation: 0.76,
        lightnessShift: 0.08,
      };
    }
    if (/\b(militar|oliva|caqui|khaki|selva)\b/.test(norm)) {
      return {
        colorKey: 'verde_oliva',
        displayLabel: raw,
        mode: 'chromatic',
        hue: 94,
        saturation: 0.36,
        lightnessShift: -0.12,
      };
    }
    return {
      colorKey: 'verde',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 146,
      saturation: 0.68,
      lightnessShift: -0.08,
    };
  }

  // Yellow
  if (/\b(amarillo|amarilla|taxi|mostaza|canario|limon|yellow)\b/.test(norm)) {
    return {
      colorKey: 'amarillo',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 46,
      saturation: 0.92,
      lightnessShift: 0.09,
    };
  }

  // Orange / Copper
  if (/\b(naranja|anaranjado|mandarina|cobre|terracota|orange|copper)\b/.test(norm)) {
    return {
      colorKey: 'naranja',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 22,
      saturation: 0.88,
      lightnessShift: 0.03,
    };
  }

  // Gold / Champagne / Beige / Sand
  if (/\b(dorado|oro|champana|champagne|beige|arena|crema|habano|gold|sand)\b/.test(norm)) {
    return {
      colorKey: 'beige_dorado',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 38,
      saturation: 0.38,
      lightnessShift: 0.12,
    };
  }

  // Brown / Bronze / Coffee
  if (/\b(cafe|marron|chocolate|castano|tabaco|bronce|brown|bronze)\b/.test(norm)) {
    return {
      colorKey: 'cafe',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 24,
      saturation: 0.45,
      lightnessShift: -0.16,
    };
  }

  // Purple / Violet / Pink
  if (/\b(morado|violeta|purpura|lila|uva|ciruela|purple|violet)\b/.test(norm)) {
    return {
      colorKey: 'morado',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 274,
      saturation: 0.64,
      lightnessShift: -0.08,
    };
  }

  if (/\b(rosa|rosado|fucsia|magenta|pink)\b/.test(norm)) {
    return {
      colorKey: 'rosado',
      displayLabel: raw,
      mode: 'chromatic',
      hue: 330,
      saturation: 0.72,
      lightnessShift: 0.08,
    };
  }

  return {
    colorKey: slugSegment(primarySegment, 16) || 'plata_studio',
    displayLabel: raw,
    mode: 'silver',
    hue: 210,
    saturation: 0.04,
    lightnessShift: 0,
  };
}

/**
 * Deterministic render key incorporating engine version, body archetype, target paint color,
 * brand, exact model/line, year, version, generation, and powertrain so different vehicles
 * NEVER collide and Troppa NEVER regenerates an already-stored vehicle render.
 */
export function buildVehicleVisualRenderKey(
  spec: VehicleVisualSpec,
  archetype?: VehicleBodyArchetype,
  paint?: VehiclePaintTarget
): string {
  const resolvedArchetype = archetype ?? classifyVehicleBodyArchetype(spec);
  const resolvedPaint = paint ?? resolveVehiclePaintTarget(spec.color);
  const parts = [
    RENDER_ENGINE_VERSION,
    resolvedArchetype,
    resolvedPaint.colorKey,
    slugSegment(spec.brand, 14) || 'gen',
    slugSegment(spec.model || spec.line, 18) || 'std',
    slugSegment(spec.year, 6) || 'any',
  ];
  const versionSlug = slugSegment(spec.version, 10);
  if (versionSlug) {
    parts.push(versionSlug);
  }
  const genSlug = slugSegment(
    spec.generation ||
      inferVehicleGeneration({
        brand: spec.brand,
        model: spec.model,
        line: spec.line,
        year: spec.year,
      }),
    10
  );
  if (genSlug) {
    parts.push(genSlug);
  }
  const bodyworkSlug = slugSegment(spec.bodywork, 10);
  if (bodyworkSlug) {
    parts.push(bodyworkSlug);
  }
  if (spec.powertrain === 'electrico' || spec.powertrain === 'hibrido') {
    parts.push(spec.powertrain === 'electrico' ? 'ev' : 'hev');
  }
  return parts.join('_').slice(0, 96);
}

/**
 * Resolves the complete deterministic side-profile studio plan for a vehicle.
 */
export function resolveVehicleStudioPlan(spec: VehicleVisualSpec): ResolvedVehicleStudioPlan {
  const archetype = classifyVehicleBodyArchetype(spec);
  const paint = resolveVehiclePaintTarget(spec.color);
  const renderKey = buildVehicleVisualRenderKey(spec, archetype, paint);
  return {
    archetype,
    assetPath: STUDIO_ARCHETYPE_ASSETS[archetype],
    paint,
    renderKey,
    facingDirection: 'left',
    spec,
  };
}

/**
 * Checks whether an existing saved cloud storagePath already matches the vehicle's current
 * visual render key (preventing unnecessary regeneration when reopening Troppa).
 */
export function isSavedSideRenderCurrent(
  savedStoragePath: string | null | undefined,
  expectedRenderKey: string
): boolean {
  if (!savedStoragePath || !expectedRenderKey) return false;
  return (
    savedStoragePath.includes(`/side-renders/${expectedRenderKey}.webp`) ||
    savedStoragePath.includes(`/side-renders/${expectedRenderKey}.png`)
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;

  if (d === 0) return [0, 0, l];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  if (s <= 0) {
    const v = Math.round(Math.min(1, Math.max(0, l)) * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return [
    Math.round(Math.min(1, Math.max(0, hue2rgb(hn + 1 / 3))) * 255),
    Math.round(Math.min(1, Math.max(0, hue2rgb(hn))) * 255),
    Math.round(Math.min(1, Math.max(0, hue2rgb(hn - 1 / 3))) * 255),
  ];
}

function clamp01(val: number): number {
  return Math.min(1, Math.max(0, val));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Pure selective bodywork paint transfer engine:
 * Remaps ONLY the cobalt-blue painted bodywork panels (H ≈ 180°–252°) of our studio vehicle base
 * to the exact target PlacApi paint color while leaving tires, alloy rims, windows, red taillights,
 * amber indicators, headlights, chrome trim, and soft bottom shadow 100% untouched.
 */
export function recolorStudioVehiclePixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  paint: VehiclePaintTarget
): { recoloredPixels: number } {
  const totalPixels = Math.min(width * height, Math.floor(rgba.length / 4));
  let recoloredPixels = 0;

  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    const a = rgba[idx + 3];
    if (a < 8) continue;

    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];

    // Fast skip for non-blue neutral/warm pixels (tires, wheels, windows, taillights, white bg)
    if (b <= r + 10 || b < 24) continue;

    const [h, s, l] = rgbToHsl(r, g, b);
    if (h < 172 || h > 262 || s < 0.13) continue;

    // Smooth hue & saturation weights prevent edge fringing around reflections and door seams
    const hueLow = smoothstep(172, 194, h);
    const hueHigh = 1 - smoothstep(240, 262, h);
    const satWeight = smoothstep(0.13, 0.30, s);
    const blueDom = smoothstep(10, 34, b - r);
    const paintWeight = hueLow * hueHigh * satWeight * blueDom;
    if (paintWeight <= 0.01) continue;

    let outH = paint.hue;
    let outS = paint.saturation;
    let outL = l;

    if (paint.mode === 'white') {
      // Pearlescent studio white preserving subtle door panel contours & specular highlights
      outH = 212;
      outS = 0.02 + (1 - l) * 0.03;
      outL = clamp01(0.68 + l * 0.31);
    } else if (paint.mode === 'black') {
      // Glossy obsidian clearcoat preserving crisp studio highlight reflections
      outH = 216;
      outS = 0.05;
      const specular = smoothstep(0.62, 0.92, l) * 0.42;
      outL = clamp01(0.05 + l * 0.24 + specular);
    } else if (paint.mode === 'silver') {
      // Metallic liquid aluminum silver
      outH = 210;
      outS = 0.04;
      outL = clamp01(0.36 + l * 0.56);
    } else if (paint.mode === 'gray') {
      // Metallic gunmetal / graphite gray
      outH = 212;
      outS = 0.06;
      outL = clamp01(0.18 + paint.lightnessShift * 0.4 + l * 0.52);
    } else {
      // Chromatic metallic paint: preserve studio lighting highlights naturally
      outH = paint.hue;
      const highlightDesat = smoothstep(0.74, 0.96, l) * 0.45;
      outS = clamp01(paint.saturation * Math.min(1.08, 0.55 + s * 0.65) * (1 - highlightDesat));
      outL = clamp01(l + paint.lightnessShift * (1 - Math.abs(l - 0.5) * 1.1));
    }

    const [nr, ng, nb] = hslToRgb(outH, outS, outL);
    rgba[idx] = Math.round(r + (nr - r) * paintWeight);
    rgba[idx + 1] = Math.round(g + (ng - g) * paintWeight);
    rgba[idx + 2] = Math.round(b + (nb - b) * paintWeight);
    recoloredPixels++;
  }

  return { recoloredPixels };
}

/**
 * Pure shadow-preserving studio cutout:
 * Strips the pure white (#FFFFFF) studio backdrop to 100% transparent alpha (`alpha = 0`),
 * while converting the soft neutral ground shadow directly beneath the tires into smooth
 * semi-transparent dark alpha pixels so the vehicle integrates naturally on ANY background.
 */
export function extractTransparentStudioCutoutWithShadow(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): {
  transparentPixels: number;
  shadowPixels: number;
  hasTransparency: boolean;
} {
  if (width <= 4 || height <= 4 || rgba.length < width * height * 4) {
    return { transparentPixels: 0, shadowPixels: 0, hasTransparency: false };
  }

  // If image already has transparent corners (e.g., native transparent PNG from studio API), preserve it as-is
  const corners: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let transparentCorners = 0;
  let brightWhiteCorners = 0;
  for (const [cx, cy] of corners) {
    const idx = (cy * width + cx) * 4;
    if (rgba[idx + 3] < 20) transparentCorners++;
    if (rgba[idx] >= 235 && rgba[idx + 1] >= 235 && rgba[idx + 2] >= 235) {
      brightWhiteCorners++;
    }
  }
  if (transparentCorners >= 3) {
    return { transparentPixels: 0, shadowPixels: 0, hasTransparency: true };
  }
  if (brightWhiteCorners < 3) {
    return { transparentPixels: 0, shadowPixels: 0, hasTransparency: false };
  }

  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  // Floor shadow band: bottom 26% of image where soft neutral contact shadow sits under tires
  const shadowStartY = Math.floor(height * 0.72);

  const canFloodPixel = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const minC = Math.min(r, g, b);
    const maxC = Math.max(r, g, b);
    const chroma = maxC - minC;
    const lum = (r + g + b) / 3;

    // Pure white / near-white studio background anywhere
    if (lum >= 242 && chroma <= 14) return true;
    // Soft anti-aliased bright edge around white backdrop
    if (lum >= 228 && chroma <= 12) return true;
    // Soft neutral ground shadow under the tires in the bottom band (never enters dark black tires lum < 115)
    if (y >= shadowStartY && lum >= 122 && chroma <= 14) return true;
    return false;
  };

  const enqueue = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    if (!canFloodPixel(x, y)) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  let transparentPixels = 0;
  let shadowPixels = 0;

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    const idx = pos * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const lum = (r + g + b) / 3;

    if (lum >= 244) {
      rgba[idx + 3] = 0;
      transparentPixels++;
    } else if (y >= shadowStartY && lum >= 122) {
      // Convert soft white-floor shadow into genuine semi-transparent contact shadow
      const darkness = clamp01((246 - lum) / 130);
      const shadowAlpha = Math.round(Math.pow(darkness, 1.15) * 165);
      rgba[idx] = 18;
      rgba[idx + 1] = 20;
      rgba[idx + 2] = 24;
      rgba[idx + 3] = shadowAlpha;
      if (shadowAlpha <= 2) {
        transparentPixels++;
      } else {
        shadowPixels++;
      }
    } else {
      // Subtle edge feathering near bright white backdrop
      const alphaFactor = clamp01((244 - lum) / 18);
      rgba[idx + 3] = Math.round(rgba[idx + 3] * alphaFactor);
      if (rgba[idx + 3] < 12) {
        rgba[idx + 3] = 0;
        transparentPixels++;
      }
    }

    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  return {
    transparentPixels,
    shadowPixels,
    hasTransparency: transparentPixels > 0,
  };
}
