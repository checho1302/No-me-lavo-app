import {
  createDefaultVehicleProfile,
  evaluateDocumentStatus,
  evaluateOilChangeStatus,
  formatCop,
  formatKm,
  formatShortDisplayDate,
  generateLocalId,
  getTodayIsoDate,
  loadVehicleProfileState,
  parseLocalDateOnly,
  parseVehicleProfileState,
  type VehicleProfileState,
  type VehicleType,
} from './vehicleLogic.ts';
import {
  isValidVehicleImageVerificationStatus,
  isValidVehicleSideImageSource,
  type VehicleImageVerificationStatus,
  type VehicleSideImageSourceTag,
} from './vehicleSideImageLogic.ts';
import type {
  CarImagesPersistedRef,
  Vehicle3DPersistedRef,
} from './carImagesNormalization.ts';

export type TrafficLightTone = 'green' | 'yellow' | 'red';

export type ColombianCityCode =
  | 'bogota'
  | 'medellin'
  | 'cali'
  | 'barranquilla'
  | 'bucaramanga'
  | 'cartagena'
  | 'pereira'
  | 'manizales'
  | 'otra';

export interface ColombianCityOption {
  code: ColombianCityCode;
  label: string;
  mobilityAuthority: string;
  mobilityUrl: string;
  taxAuthority: string;
  taxUrl: string;
}

export const COLOMBIAN_CITIES: ColombianCityOption[] = [
  {
    code: 'bogota',
    label: 'Bogotá D.C.',
    mobilityAuthority: 'Secretaría Distrital de Movilidad',
    mobilityUrl: 'https://www.movilidadbogota.gov.co/',
    taxAuthority: 'Secretaría Distrital de Hacienda (Bogotá)',
    taxUrl: 'https://www.haciendabogota.gov.co/',
  },
  {
    code: 'medellin',
    label: 'Medellín / Valle de Aburrá',
    mobilityAuthority: 'Secretaría de Movilidad de Medellín',
    mobilityUrl: 'https://www.medellin.gov.co/es/secretaria-de-movilidad/',
    taxAuthority: 'Gobernación de Antioquia · Impuesto Vehicular',
    taxUrl: 'https://www.vehiculosantioquia.com/',
  },
  {
    code: 'cali',
    label: 'Cali',
    mobilityAuthority: 'Secretaría de Movilidad de Cali',
    mobilityUrl: 'https://www.cali.gov.co/movilidad/',
    taxAuthority: 'Gobernación del Valle · Impuesto Automotor',
    taxUrl: 'https://www.vehiculosvalle.com.co/',
  },
  {
    code: 'barranquilla',
    label: 'Barranquilla',
    mobilityAuthority: 'Secretaría de Tránsito y Seguridad Vial',
    mobilityUrl: 'https://www.barranquilla.gov.co/transito',
    taxAuthority: 'Gobernación del Atlántico · Impuestos',
    taxUrl: 'https://www.atlantico.gov.co/',
  },
  {
    code: 'bucaramanga',
    label: 'Bucaramanga',
    mobilityAuthority: 'Dirección de Tránsito de Bucaramanga',
    mobilityUrl: 'https://www.transitobucaramanga.gov.co/',
    taxAuthority: 'Gobernación de Santander · Impuesto Vehicular',
    taxUrl: 'https://www.santander.gov.co/',
  },
  {
    code: 'cartagena',
    label: 'Cartagena',
    mobilityAuthority: 'DATT Cartagena',
    mobilityUrl: 'https://www.transitocartagena.gov.co/',
    taxAuthority: 'Gobernación de Bolívar · Impuestos',
    taxUrl: 'https://www.bolivar.gov.co/',
  },
  {
    code: 'pereira',
    label: 'Pereira',
    mobilityAuthority: 'Instituto de Movilidad de Pereira',
    mobilityUrl: 'https://www.movilidadpereira.gov.co/',
    taxAuthority: 'Gobernación de Risaralda · Impuesto Vehicular',
    taxUrl: 'https://www.risaralda.gov.co/',
  },
  {
    code: 'manizales',
    label: 'Manizales',
    mobilityAuthority: 'Secretaría de Movilidad de Manizales',
    mobilityUrl: 'https://manizales.gov.co/',
    taxAuthority: 'Gobernación de Caldas · Impuesto Vehicular',
    taxUrl: 'https://caldas.gov.co/',
  },
  {
    code: 'otra',
    label: 'Otra ciudad de Colombia',
    mobilityAuthority: 'RUNT · Consulta Nacional',
    mobilityUrl: 'https://www.runt.gov.co/consultaCiudadana/',
    taxAuthority: 'Consulta Gobernación / Secretaría de Hacienda',
    taxUrl: 'https://www.runt.gov.co/consultaCiudadana/',
  },
];

export interface OfficialConsultationSource {
  id: 'runt' | 'simit' | 'fasecolda' | 'hacienda' | 'movilidad' | 'cda';
  name: string;
  shortName: string;
  description: string;
  url: string;
  covers: string;
}

export const OFFICIAL_VEHICLE_SOURCES: OfficialConsultationSource[] = [
  {
    id: 'runt',
    name: 'RUNT · Consulta por Placa',
    shortName: 'RUNT Oficial',
    description: 'Verifica marca, línea, modelo, color, SOAT y Revisión Tecnomecánica directamente en el registro único nacional.',
    url: 'https://www.runt.gov.co/consultaCiudadana/',
    covers: 'Ficha técnica, SOAT y RTM',
  },
  {
    id: 'simit',
    name: 'SIMIT · Federación Colombiana de Municipios',
    shortName: 'SIMIT Multas',
    description: 'Consulta comparendos, fotomultas y acuerdos de pago vigentes a nivel nacional.',
    url: 'https://www.fcm.org.co/simit/#/home-public',
    covers: 'Multas y comparendos',
  },
  {
    id: 'fasecolda',
    name: 'SOAT Virtual / RUNT Pólizas',
    shortName: 'Consulta SOAT',
    description: 'Verifica la vigencia actual de tu póliza SOAT y entidad aseguradora autorizada.',
    url: 'https://www.runt.gov.co/consultaCiudadana/#/consultaVehiculo',
    covers: 'Estado del SOAT',
  },
  {
    id: 'hacienda',
    name: 'Impuesto Vehicular (Hacienda / Gobernación)',
    shortName: 'Impuestos',
    description: 'Consulta liquidación, fechas con descuento y estado de pago del impuesto automotor.',
    url: 'https://www.haciendabogota.gov.co/',
    covers: 'Impuestos vehiculares',
  },
  {
    id: 'movilidad',
    name: 'Secretaría de Movilidad · Pico y Placa',
    shortName: 'Pico y Placa',
    description: 'Consulta decretos vigentes, rotaciones locales y excepciones como Pico y Placa Solidario.',
    url: 'https://www.movilidadbogota.gov.co/',
    covers: 'Restricción vehicular',
  },
  {
    id: 'cda',
    name: 'Directorio de CDA Habilitados (RUNT)',
    shortName: 'Centros CDA',
    description: 'Ubica Centros de Diagnóstico Automotor autorizados por el Ministerio de Transporte.',
    url: 'https://www.runt.gov.co/directorio-de-actores',
    covers: 'Revisión Tecnomecánica',
  },
];

export type ConsultationState = 'pending' | 'verified';

export interface FineRecord {
  id: string;
  comparendoNumber: string;
  date: string; // YYYY-MM-DD
  reason: string;
  amountCop: number;
  discountDeadline?: string | null; // YYYY-MM-DD
  status: 'pendiente' | 'acuerdo_pago' | 'pagado';
}

export interface FinesObligation {
  consultationStatus: ConsultationState;
  lastCheckedAt: string | null; // YYYY-MM-DD
  sourceLabel: string;
  items: FineRecord[];
}

export type TaxPaymentStatus = 'pending_query' | 'paid' | 'due_soon' | 'overdue' | 'exempt';

export interface TaxObligation {
  consultationStatus: ConsultationState;
  year: number;
  status: TaxPaymentStatus;
  dueDate: string | null; // YYYY-MM-DD
  discountDueDate: string | null; // YYYY-MM-DD
  amountCop: number | null;
  lastCheckedAt: string | null; // YYYY-MM-DD
  sourceLabel: string;
}

export interface MaintenanceReminderItem {
  id: string;
  title: string;
  category: 'frenos' | 'llantas' | 'bateria' | 'cadena_correa' | 'filtros' | 'general';
  dueDate: string | null; // YYYY-MM-DD
  dueKm: number | null;
  notes?: string;
  completedAt?: string | null;
}

export interface VehicleAuthorizedTechnicalInfo {
  organismoTransito?: string;
  fechaMatricula?: string;
  numeroLicenciaTransito?: string;
  estadoVehiculo?: string;
  maskedVin?: string;
  maskedNumeroMotor?: string;
  maskedNumeroChasis?: string;
  maskedNumeroSerie?: string;
  capacidadCargaKg?: number | null;
  pesoBrutoKg?: number | null;
  pasajeros?: number | null;
  puertas?: number | null;
  ejes?: number | null;
  valorComercialFasecolda?: number | null;
  codigoFasecolda?: string;
  sourceProvider?: string;
  verifiedAt?: string;
}

export interface VehicleLookupHistoryItem {
  id: string;
  consultedAt: string;
  provider: string;
  summary: string;
  cached: boolean;
  sourcesCount: number;
}

export type VehicleCatalogProviderTag =
  | 'troppa_catalog_co'
  | 'carimages_api'
  | 'placapi'
  | 'verifik'
  | 'manufacturer_official'
  | 'manual';

export type VehicleCatalogValidationStatus =
  | 'catalog_verified'
  | 'pending_validation'
  | 'provider_verified'
  | 'user_confirmed';

export interface VehicleExtendedMeta {
  catalogId?: string; // ID canónico del catálogo Troppa CO cuando aplica (ej. "mazda-cx-30")
  line: string; // Línea (ej. "Touring", "NS 200 FI", "Grand Touring")
  version?: string; // Versión / referencia comercial cuando esté disponible (PlacApi / Fasecolda)
  trimLevel?: string; // Nivel de equipamiento (ej. "Grand Touring", "Intens", "LTZ", "ABS FI")
  generation?: string; // Generación del modelo cuando esté confirmada
  engineSpec?: string; // Motorización (ej. "2.0 Skyactiv-G", "1.3T", "Eléctrico 130 kW")
  transmission?: string; // Transmisión (ej. "Automática 6 vel.", "Mecánica 6 vel.", "e-CVT")
  batteryCapacityKwh?: string; // Capacidad de batería EV / PHEV (ej. "45.1 kWh (Blade LFP)")
  catalogProvider?: VehicleCatalogProviderTag;
  catalogValidationStatus?: VehicleCatalogValidationStatus;
  color: string; // Color (ej. "Negro Nebulosa", "Gris Máquina")
  vehicleClassLabel?: string; // Clase de vehículo (ej. "Automóvil", "Motocicleta", "Camioneta / SUV")
  bodywork?: string; // Carrocería (ej. "Sedán", "Hatchback", "SUV", "Naked", "Scooter")
  fuelType?: string; // Combustible (ej. "Gasolina", "Diésel", "Eléctrico", "Híbrido", "GNV")
  sideImageStoragePath?: string | null; // Private Firebase Storage path of transparent PNG/WebP side render
  sideImageUrl?: string | null; // Last resolved image URL / catalog render path
  sideImageSource?: VehicleSideImageSourceTag;
  imageCreatedAt?: string | null; // ISO timestamp when the vehicle's image was saved
  imageVerificationStatus?: VehicleImageVerificationStatus;
  imageIsRepresentative?: boolean;
  imageTransparentVerified?: boolean;
  imageRequiresUserConfirmation?: boolean;
  carImagesRef?: CarImagesPersistedRef | null; // Persisted verified CarImages API 2D reference
  model3DRef?: Vehicle3DPersistedRef | null; // Persisted lazy on-demand CarImages API 3D reference
  maskedOwnerDoc?: string;
  authorizedTechnicalInfo?: VehicleAuthorizedTechnicalInfo | null;
  lookupHistory?: VehicleLookupHistoryItem[];
  city: ColombianCityCode;
  serviceType: 'particular' | 'publico';
  powertrain?: 'combustion' | 'hibrido' | 'electrico';
  specsStatus: ConsultationState;
  specsCheckedAt: string | null;
  soatInsurer: string;
  soatCheckedAt: string | null;
  rtmCdaName: string;
  rtmCheckedAt: string | null;
  fines: FinesObligation;
  taxes: TaxObligation;
  maintenanceReminders: MaintenanceReminderItem[];
}

export interface GarageVehicleRecord {
  id: string;
  plate: string; // Normalized uppercase e.g. ABC123 or ABC12D
  createdAt: string;
  updatedAt?: string;
  profile: VehicleProfileState;
  meta: VehicleExtendedMeta;
}

export interface VirtualGarageState {
  version: 2;
  activeVehicleId: string | null;
  vehicles: GarageVehicleRecord[];
}

export interface ObligationEvaluation {
  id: 'soat' | 'rtm' | 'fines' | 'pico_y_placa' | 'taxes' | 'maintenance';
  title: string;
  tone: TrafficLightTone;
  statusLabel: string;
  detail: string;
  isPendingQuery: boolean;
  daysRemaining: number | null;
  dueDate: string | null;
  sourceName: string;
  sourceUrl: string;
}

export interface UpcomingDeadlineItem {
  id: string;
  category: 'SOAT' | 'Tecnomecánica' | 'Impuestos' | 'Comparendo' | 'Mantenimiento';
  title: string;
  tone: TrafficLightTone;
  dueDate: string | null;
  daysRemaining: number | null;
  dueKm: number | null;
  kmRemaining: number | null;
  summary: string;
}

export interface OverallVehicleHealth {
  tone: TrafficLightTone;
  headline: string;
  subline: string;
  greenCount: number;
  yellowCount: number;
  redCount: number;
  pendingCount: number;
}

export interface PicoYPlacaEvaluation {
  tone: TrafficLightTone;
  statusLabel: string;
  detail: string;
  schedule: string;
  appliesToday: boolean;
  isExempt: boolean;
  needsLocalVerification: boolean;
  lastDigit: number | null;
  cityLabel: string;
  authorityUrl: string;
}

export interface PlateValidationResult {
  valid: boolean;
  normalized: string;
  formatted: string;
  detectedType: VehicleType | null;
  error?: string;
}

export const GARAGE_STORAGE_KEY = 'nomelavo_virtual_garage_v2';

/**
 * Normalizes and validates Colombian car & motorcycle plates.
 * - Carro: 3 letters + 3 digits (e.g., ABC123)
 * - Moto: 3 letters + 2 digits + 1 letter (e.g., ABC12D) or legacy 3 letters + 2 digits (ABC12)
 */
export function validateColombianPlate(
  rawInput: string,
  preferredType?: VehicleType
): PlateValidationResult {
  const normalized = rawInput
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);

  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      formatted: '',
      detectedType: null,
      error: 'Ingresa la placa del vehículo (ej. ABC123 o ABC12D).',
    };
  }

  const carPattern = /^[A-Z]{3}\d{3}$/;
  const motoModernPattern = /^[A-Z]{3}\d{2}[A-Z]$/;
  const motoLegacyPattern = /^[A-Z]{3}\d{2}$/;

  if (carPattern.test(normalized)) {
    return {
      valid: true,
      normalized,
      formatted: `${normalized.slice(0, 3)}·${normalized.slice(3)}`,
      detectedType: preferredType ?? 'carro',
    };
  }

  if (motoModernPattern.test(normalized) || motoLegacyPattern.test(normalized)) {
    return {
      valid: true,
      normalized,
      formatted: `${normalized.slice(0, 3)}·${normalized.slice(3)}`,
      detectedType: 'moto',
    };
  }

  return {
    valid: false,
    normalized,
    formatted: normalized,
    detectedType: null,
    error: 'Formato de placa colombiana inválido. Usa 3 letras y 3 números para carro (ABC123) o 3 letras, 2 números y 1 letra para moto (ABC12D).',
  };
}

export function formatPlateDisplay(plate: string): string {
  const clean = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}·${clean.slice(3)}`;
}

export function extractPlateLastNumericDigit(plate: string): number | null {
  const digits = plate.replace(/\D/g, '');
  if (!digits) return null;
  const last = Number(digits[digits.length - 1]);
  return Number.isFinite(last) ? last : null;
}

export function extractPlateFirstNumericDigit(plate: string): number | null {
  const digits = plate.replace(/\D/g, '');
  if (!digits) return null;
  const first = Number(digits[0]);
  return Number.isFinite(first) ? first : null;
}

export function getCityOption(code: ColombianCityCode): ColombianCityOption {
  return COLOMBIAN_CITIES.find((c) => c.code === code) ?? COLOMBIAN_CITIES[0];
}

/**
 * Evaluates today's Pico y Placa strictly from plate digits, vehicle type, city, and date.
 * Never fabricates unknown local decrees: for cities with rotating decrees, marks as
 * "Verificar decreto local" with the official mobility portal link.
 */
export function evaluatePicoYPlacaToday(
  plate: string,
  vehicleType: VehicleType,
  cityCode: ColombianCityCode,
  now: Date = new Date()
): PicoYPlacaEvaluation {
  const city = getCityOption(cityCode);
  const lastDigit = extractPlateLastNumericDigit(plate);
  const dayOfWeek = now.getDay(); // 0=Sun, 6=Sat
  const dayOfMonth = now.getDate();
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  if (lastDigit === null) {
    return {
      tone: 'yellow',
      statusLabel: 'Placa sin dígito',
      detail: 'Registra una placa válida para calcular el Pico y Placa del día.',
      schedule: 'Pendiente',
      appliesToday: false,
      isExempt: false,
      needsLocalVerification: true,
      lastDigit: null,
      cityLabel: city.label,
      authorityUrl: city.mobilityUrl,
    };
  }

  // Bogotá D.C. (Decreto vigente: motos exentas; carros particulares par/impar lun-vie 6:00 a.m. - 9:00 p.m.)
  if (cityCode === 'bogota') {
    if (vehicleType === 'moto') {
      return {
        tone: 'green',
        statusLabel: 'Exento hoy',
        detail: 'Las motocicletas están exentas de Pico y Placa en Bogotá D.C.',
        schedule: 'Sin restricción',
        appliesToday: false,
        isExempt: true,
        needsLocalVerification: false,
        lastDigit,
        cityLabel: city.label,
        authorityUrl: city.mobilityUrl,
      };
    }

    if (isWeekend) {
      return {
        tone: 'green',
        statusLabel: 'Circula sin restricción',
        detail: 'Fin de semana sin Pico y Placa regular para vehículos particulares en Bogotá (verifica plan retorno si aplica en festivos).',
        schedule: 'Libre hoy',
        appliesToday: false,
        isExempt: true,
        needsLocalVerification: false,
        lastDigit,
        cityLabel: city.label,
        authorityUrl: city.mobilityUrl,
      };
    }

    const isOddDay = dayOfMonth % 2 === 1;
    // En Bogotá: días impares circulan placas terminadas en 1, 2, 3, 4, 5 (restricción para 6, 7, 8, 9, 0)
    // Días pares circulan placas terminadas en 6, 7, 8, 9, 0 (restricción para 1, 2, 3, 4, 5)
    const allowedOnOdd = [1, 2, 3, 4, 5];
    const canCirculate = isOddDay
      ? allowedOnOdd.includes(lastDigit)
      : !allowedOnOdd.includes(lastDigit);

    if (canCirculate) {
      return {
        tone: 'green',
        statusLabel: 'Circula hoy',
        detail: `Día ${isOddDay ? 'impar' : 'par'} (${dayOfMonth}): placas terminadas en ${
          isOddDay ? '1-2-3-4-5' : '6-7-8-9-0'
        } pueden circular en Bogotá.`,
        schedule: 'Sin restricción hoy',
        appliesToday: false,
        isExempt: false,
        needsLocalVerification: false,
        lastDigit,
        cityLabel: city.label,
        authorityUrl: city.mobilityUrl,
      };
    }

    return {
      tone: 'red',
      statusLabel: 'Tiene Pico y Placa hoy',
      detail: `Día ${isOddDay ? 'impar' : 'par'} (${dayOfMonth}): placas terminadas en ${
        isOddDay ? '6-7-8-9-0' : '1-2-3-4-5'
      } tienen restricción en Bogotá.`,
      schedule: '6:00 a.m. – 9:00 p.m.',
      appliesToday: true,
      isExempt: false,
      needsLocalVerification: false,
      lastDigit,
      cityLabel: city.label,
      authorityUrl: city.mobilityUrl,
    };
  }

  // Barranquilla: carros particulares y motos particulares sin pico y placa general
  if (cityCode === 'barranquilla') {
    return {
      tone: 'green',
      statusLabel: 'Sin restricción general',
      detail: 'Barranquilla no aplica Pico y Placa general a vehículos particulares; verifica medidas especiales en tránsito.',
      schedule: 'Libre (verificar excepciones)',
      appliesToday: false,
      isExempt: true,
      needsLocalVerification: false,
      lastDigit,
      cityLabel: city.label,
      authorityUrl: city.mobilityUrl,
    };
  }

  // Other cities (Medellín, Cali, Bucaramanga, Cartagena, Otra) rotate by municipal decree every semester
  if (isWeekend) {
    return {
      tone: 'green',
      statusLabel: 'Fin de semana libre',
      detail: `Fin de semana sin Pico y Placa regular en ${city.label}. Verifica medidas locales especiales.`,
      schedule: 'Libre hoy',
      appliesToday: false,
      isExempt: true,
      needsLocalVerification: false,
      lastDigit,
      cityLabel: city.label,
      authorityUrl: city.mobilityUrl,
    };
  }

  const keyDigit =
    cityCode === 'medellin' && vehicleType === 'moto'
      ? extractPlateFirstNumericDigit(plate)
      : lastDigit;

  return {
    tone: 'yellow',
    statusLabel: 'Pendiente de verificar decreto',
    detail: `La rotación de Pico y Placa en ${city.label} cambia por decreto municipal. Tu dígito de referencia es ${
      keyDigit ?? lastDigit
    }. Consulta la autoridad local.`,
    schedule: 'Consultar decreto vigente',
    appliesToday: false,
    isExempt: false,
    needsLocalVerification: true,
    lastDigit: keyDigit ?? lastDigit,
    cityLabel: city.label,
    authorityUrl: city.mobilityUrl,
  };
}

export function normalizePlateKey(plate: string): string {
  return String(plate ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function inferDefaultVehicleClassLabel(
  type: VehicleType,
  powertrain?: 'combustion' | 'hibrido' | 'electrico'
): string {
  if (type === 'moto') return 'Motocicleta';
  if (powertrain === 'electrico') return 'Vehículo eléctrico';
  if (powertrain === 'hibrido') return 'Vehículo híbrido';
  return 'Automóvil';
}

export function inferDefaultFuelType(
  powertrain?: 'combustion' | 'hibrido' | 'electrico'
): string {
  if (powertrain === 'electrico') return 'Eléctrico';
  if (powertrain === 'hibrido') return 'Híbrido';
  return '';
}

function clampOptionalStr(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function clampOptionalNum(value: unknown, maxVal = 1_000_000_000_000): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  return Math.min(maxVal, Math.round(value));
}

export function sanitizeAuthorizedTechnicalInfo(
  raw: unknown
): VehicleAuthorizedTechnicalInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const cleaned: VehicleAuthorizedTechnicalInfo = {};

  const strFields: Array<[keyof VehicleAuthorizedTechnicalInfo, number]> = [
    ['organismoTransito', 100],
    ['fechaMatricula', 32],
    ['numeroLicenciaTransito', 64],
    ['estadoVehiculo', 48],
    ['maskedVin', 40],
    ['maskedNumeroMotor', 40],
    ['maskedNumeroChasis', 40],
    ['maskedNumeroSerie', 40],
    ['codigoFasecolda', 32],
    ['sourceProvider', 60],
    ['verifiedAt', 40],
  ];

  for (const [key, maxLen] of strFields) {
    const val = clampOptionalStr(obj[key], maxLen);
    if (val !== undefined) {
      (cleaned as Record<string, unknown>)[key] = val;
    }
  }

  const numFields: Array<[keyof VehicleAuthorizedTechnicalInfo, number]> = [
    ['capacidadCargaKg', 1_000_000],
    ['pesoBrutoKg', 1_000_000],
    ['pasajeros', 200],
    ['puertas', 20],
    ['ejes', 20],
    ['valorComercialFasecolda', 100_000_000_000],
  ];

  for (const [key, maxVal] of numFields) {
    const val = clampOptionalNum(obj[key], maxVal);
    if (val !== null) {
      (cleaned as Record<string, unknown>)[key] = val;
    }
  }

  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

export function sanitizeVehicleLookupHistory(raw: unknown): VehicleLookupHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: VehicleLookupHistoryItem[] = [];

  for (let i = 0; i < raw.length && items.length < 15; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const consultedAt = clampOptionalStr(obj.consultedAt, 40);
    const provider = clampOptionalStr(obj.provider, 60);
    const summary = clampOptionalStr(obj.summary, 200);
    if (!consultedAt || !provider) continue;

    const id = clampOptionalStr(obj.id, 64) ?? `hist_${i}`;
    const dedupeKey = `${provider}|${consultedAt}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      id,
      consultedAt,
      provider,
      summary: summary ?? 'Consulta vehicular registrada',
      cached: Boolean(obj.cached),
      sourcesCount:
        typeof obj.sourcesCount === 'number' && Number.isFinite(obj.sourcesCount)
          ? Math.max(0, Math.min(50, Math.round(obj.sourcesCount)))
          : 0,
    });
  }

  return items;
}

export function appendVehicleLookupHistory(
  existing: VehicleLookupHistoryItem[] | undefined,
  entry: Omit<VehicleLookupHistoryItem, 'id'> & { id?: string }
): VehicleLookupHistoryItem[] {
  const nextEntry: VehicleLookupHistoryItem = {
    id: (entry.id || generateLocalId('hist')).slice(0, 64),
    consultedAt: entry.consultedAt.slice(0, 40),
    provider: entry.provider.trim().slice(0, 60) || 'placapi',
    summary: entry.summary.trim().slice(0, 200) || 'Consulta vehicular autorizada',
    cached: Boolean(entry.cached),
    sourcesCount: Math.max(0, Math.min(50, Math.round(entry.sourcesCount || 0))),
  };
  return sanitizeVehicleLookupHistory([nextEntry, ...(existing ?? [])]);
}

export function createDefaultVehicleMeta(
  city: ColombianCityCode = 'bogota',
  now: Date = new Date()
): VehicleExtendedMeta {
  return {
    line: '',
    version: '',
    generation: '',
    color: '',
    vehicleClassLabel: '',
    bodywork: '',
    fuelType: '',
    sideImageStoragePath: null,
    sideImageUrl: null,
    sideImageSource: 'studio_default',
    imageCreatedAt: null,
    imageVerificationStatus: 'pending',
    imageIsRepresentative: true,
    maskedOwnerDoc: undefined,
    authorizedTechnicalInfo: null,
    lookupHistory: [],
    city,
    serviceType: 'particular',
    powertrain: 'combustion',
    specsStatus: 'pending',
    specsCheckedAt: null,
    soatInsurer: '',
    soatCheckedAt: null,
    rtmCdaName: '',
    rtmCheckedAt: null,
    fines: {
      consultationStatus: 'pending',
      lastCheckedAt: null,
      sourceLabel: 'SIMIT (Pendiente de consulta)',
      items: [],
    },
    taxes: {
      consultationStatus: 'pending',
      year: now.getFullYear(),
      status: 'pending_query',
      dueDate: null,
      discountDueDate: null,
      amountCop: null,
      lastCheckedAt: null,
      sourceLabel: 'Secretaría de Hacienda (Pendiente)',
    },
    maintenanceReminders: [],
  };
}

/**
 * Creates a brand-new vehicle strictly from its plate without inventing any unverified data.
 */
export function createVehicleByPlate(input: {
  plate: string;
  type: VehicleType;
  city: ColombianCityCode;
  catalogId?: string;
  brand?: string;
  model?: string;
  line?: string;
  version?: string;
  trimLevel?: string;
  generation?: string;
  engineSpec?: string;
  transmission?: string;
  batteryCapacityKwh?: string;
  catalogProvider?: VehicleCatalogProviderTag;
  catalogValidationStatus?: VehicleCatalogValidationStatus;
  year?: string;
  color?: string;
  displacementCc?: string;
  vehicleClassLabel?: string;
  bodywork?: string;
  fuelType?: string;
  maskedOwnerDoc?: string;
  sideImageStoragePath?: string | null;
  sideImageUrl?: string | null;
  sideImageSource?: VehicleSideImageSourceTag;
  imageCreatedAt?: string | null;
  imageVerificationStatus?: VehicleImageVerificationStatus;
  imageIsRepresentative?: boolean;
  imageTransparentVerified?: boolean;
  imageRequiresUserConfirmation?: boolean;
  carImagesRef?: CarImagesPersistedRef | null;
  authorizedTechnicalInfo?: VehicleAuthorizedTechnicalInfo | null;
  lookupHistory?: VehicleLookupHistoryItem[];
  powertrain?: 'combustion' | 'hibrido' | 'electrico';
}): GarageVehicleRecord {
  const validation = validateColombianPlate(input.plate, input.type);
  const normalizedPlate = validation.normalized || normalizePlateKey(input.plate);
  const baseProfile = createDefaultVehicleProfile();

  const catalogId = (input.catalogId ?? '').trim().slice(0, 80);
  const brand = (input.brand ?? '').trim();
  const model = (input.model ?? '').trim();
  const line = (input.line ?? '').trim();
  const version = (input.version ?? '').trim();
  const trimLevel = (input.trimLevel ?? '').trim();
  const generation = (input.generation ?? '').trim();
  const engineSpec = (input.engineSpec ?? '').trim();
  const transmission = (input.transmission ?? '').trim();
  const batteryCapacityKwh = (input.batteryCapacityKwh ?? '').trim();
  const year = (input.year ?? '').trim().replace(/[^0-9]/g, '').slice(0, 4);
  const color = (input.color ?? '').trim();
  const cc = (input.displacementCc ?? '').trim().replace(/[^0-9]/g, '');
  const vehicleClassLabel = (input.vehicleClassLabel ?? '').trim();
  const bodywork = (input.bodywork ?? '').trim();
  const powertrain = input.powertrain ?? 'combustion';
  const fuelType = (input.fuelType ?? '').trim() || inferDefaultFuelType(powertrain);

  const hasAnySpecs = Boolean(brand || model || line || year || color || bodywork || fuelType);

  baseProfile.vehicle = {
    type: input.type,
    brand,
    model,
    displacementCc: cc,
    plate: normalizedPlate,
    year,
  };
  baseProfile.oilReminder.intervalKm = input.type === 'carro' ? 5000 : 3000;

  const meta = createDefaultVehicleMeta(input.city);
  if (catalogId) meta.catalogId = catalogId;
  meta.line = line;
  meta.version = version;
  if (trimLevel) meta.trimLevel = trimLevel;
  meta.generation = generation;
  if (engineSpec) meta.engineSpec = engineSpec;
  if (transmission) meta.transmission = transmission;
  if (batteryCapacityKwh) meta.batteryCapacityKwh = batteryCapacityKwh;
  if (input.catalogProvider) meta.catalogProvider = input.catalogProvider;
  if (input.catalogValidationStatus) meta.catalogValidationStatus = input.catalogValidationStatus;
  meta.color = color;
  meta.vehicleClassLabel = vehicleClassLabel || inferDefaultVehicleClassLabel(input.type, powertrain);
  meta.bodywork = bodywork;
  meta.fuelType = fuelType;
  meta.powertrain = powertrain;
  meta.maskedOwnerDoc = input.maskedOwnerDoc?.trim() || undefined;
  meta.sideImageStoragePath = input.sideImageStoragePath ?? null;
  meta.sideImageUrl = input.sideImageUrl ?? null;
  meta.sideImageSource = input.sideImageSource ?? 'studio_default';
  meta.imageCreatedAt = input.imageCreatedAt ?? null;
  meta.imageVerificationStatus = input.imageVerificationStatus ?? 'pending';
  meta.imageIsRepresentative =
    typeof input.imageIsRepresentative === 'boolean'
      ? input.imageIsRepresentative
      : meta.sideImageSource !== 'user_photo' &&
        meta.sideImageSource !== 'user_url' &&
        meta.sideImageSource !== 'manufacturer_official';
  if (typeof input.imageTransparentVerified === 'boolean') {
    meta.imageTransparentVerified = input.imageTransparentVerified;
  }
  if (typeof input.imageRequiresUserConfirmation === 'boolean') {
    meta.imageRequiresUserConfirmation = input.imageRequiresUserConfirmation;
  }
  if (input.carImagesRef) {
    meta.carImagesRef = input.carImagesRef;
  }
  meta.authorizedTechnicalInfo = sanitizeAuthorizedTechnicalInfo(input.authorizedTechnicalInfo);
  meta.lookupHistory = sanitizeVehicleLookupHistory(input.lookupHistory);
  if (hasAnySpecs && input.catalogValidationStatus !== 'pending_validation') {
    meta.specsStatus = 'verified';
    meta.specsCheckedAt = getTodayIsoDate();
  }

  const nowIso = new Date().toISOString();
  return {
    id: generateLocalId('veh'),
    plate: normalizedPlate,
    createdAt: nowIso,
    updatedAt: nowIso,
    profile: baseProfile,
    meta,
  };
}

export function evaluateFinesObligation(fines: FinesObligation): ObligationEvaluation {
  const simitUrl = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'simit')!.url;

  if (fines.consultationStatus === 'pending') {
    return {
      id: 'fines',
      title: 'Multas y comparendos',
      tone: 'yellow',
      statusLabel: 'Pendiente de consulta',
      detail: 'Consulta tu placa en SIMIT para verificar comparendos o fotomultas.',
      isPendingQuery: true,
      daysRemaining: null,
      dueDate: null,
      sourceName: 'SIMIT Oficial',
      sourceUrl: simitUrl,
    };
  }

  const activeFines = fines.items.filter((i) => i.status === 'pendiente');
  const agreementFines = fines.items.filter((i) => i.status === 'acuerdo_pago');

  if (activeFines.length > 0) {
    const totalCop = activeFines.reduce((sum, item) => sum + item.amountCop, 0);
    return {
      id: 'fines',
      title: 'Multas y comparendos',
      tone: 'red',
      statusLabel:
        activeFines.length === 1
          ? '1 comparendo pendiente'
          : `${activeFines.length} comparendos pendientes`,
      detail: `Saldo reportado: ${formatCop(totalCop)}${
        fines.lastCheckedAt ? ` · Verificado ${formatShortDisplayDate(fines.lastCheckedAt)}` : ''
      }`,
      isPendingQuery: false,
      daysRemaining: null,
      dueDate: activeFines[0]?.discountDeadline ?? null,
      sourceName: fines.sourceLabel || 'SIMIT Oficial',
      sourceUrl: simitUrl,
    };
  }

  if (agreementFines.length > 0) {
    const totalCop = agreementFines.reduce((sum, item) => sum + item.amountCop, 0);
    return {
      id: 'fines',
      title: 'Multas y comparendos',
      tone: 'yellow',
      statusLabel: 'En acuerdo de pago',
      detail: `${agreementFines.length} acuerdo(s) activo(s) · ${formatCop(totalCop)}`,
      isPendingQuery: false,
      daysRemaining: null,
      dueDate: agreementFines[0]?.discountDeadline ?? null,
      sourceName: fines.sourceLabel || 'SIMIT Oficial',
      sourceUrl: simitUrl,
    };
  }

  return {
    id: 'fines',
    title: 'Multas y comparendos',
    tone: 'green',
    statusLabel: 'Sin multas pendientes',
    detail: fines.lastCheckedAt
      ? `Consultado en SIMIT el ${formatShortDisplayDate(fines.lastCheckedAt)}.`
      : 'Al día en comparendos reportados.',
    isPendingQuery: false,
    daysRemaining: null,
    dueDate: null,
    sourceName: fines.sourceLabel || 'SIMIT Oficial',
    sourceUrl: simitUrl,
  };
}

export function evaluateTaxesObligation(
  taxes: TaxObligation,
  cityCode: ColombianCityCode,
  now: Date = new Date()
): ObligationEvaluation {
  const city = getCityOption(cityCode);

  if (taxes.consultationStatus === 'pending' || taxes.status === 'pending_query') {
    return {
      id: 'taxes',
      title: 'Impuestos vehiculares',
      tone: 'yellow',
      statusLabel: 'Pendiente de consulta',
      detail: `Consulta vigencia ${taxes.year} en ${city.taxAuthority}.`,
      isPendingQuery: true,
      daysRemaining: null,
      dueDate: null,
      sourceName: city.taxAuthority,
      sourceUrl: city.taxUrl,
    };
  }

  if (taxes.status === 'exempt') {
    return {
      id: 'taxes',
      title: 'Impuestos vehiculares',
      tone: 'green',
      statusLabel: 'Exento de impuesto',
      detail: 'Vehículo exento (ej. motocicleta de 125 cc o menos, solo semaforización si aplica).',
      isPendingQuery: false,
      daysRemaining: null,
      dueDate: null,
      sourceName: city.taxAuthority,
      sourceUrl: city.taxUrl,
    };
  }

  if (taxes.status === 'paid') {
    return {
      id: 'taxes',
      title: 'Impuestos vehiculares',
      tone: 'green',
      statusLabel: `Pagado ${taxes.year}`,
      detail: taxes.lastCheckedAt
        ? `Vigencia ${taxes.year} al día · Verificado ${formatShortDisplayDate(taxes.lastCheckedAt)}.`
        : `Vigencia ${taxes.year} reportada como pagada.`,
      isPendingQuery: false,
      daysRemaining: null,
      dueDate: null,
      sourceName: city.taxAuthority,
      sourceUrl: city.taxUrl,
    };
  }

  // Evaluate date if provided
  const dueEval = taxes.dueDate ? evaluateDocumentStatus(taxes.dueDate, now, 30) : null;

  if (taxes.status === 'overdue' || dueEval?.status === 'expired') {
    return {
      id: 'taxes',
      title: 'Impuestos vehiculares',
      tone: 'red',
      statusLabel: `Impuesto ${taxes.year} vencido`,
      detail: `${dueEval?.label ?? 'En mora'}${
        taxes.amountCop ? ` · Liquidación ${formatCop(taxes.amountCop)}` : ''
      }`,
      isPendingQuery: false,
      daysRemaining: dueEval?.daysRemaining ?? null,
      dueDate: taxes.dueDate,
      sourceName: city.taxAuthority,
      sourceUrl: city.taxUrl,
    };
  }

  return {
    id: 'taxes',
    title: 'Impuestos vehiculares',
    tone: 'yellow',
    statusLabel: dueEval ? dueEval.label : `Pendiente de pago ${taxes.year}`,
    detail: `${
      taxes.discountDueDate
        ? `Con descuento hasta ${formatShortDisplayDate(taxes.discountDueDate)}`
        : taxes.dueDate
          ? `Vence ${formatShortDisplayDate(taxes.dueDate)}`
          : 'Verifica fecha límite en Secretaría de Hacienda'
    }${taxes.amountCop ? ` · ${formatCop(taxes.amountCop)}` : ''}`,
    isPendingQuery: false,
    daysRemaining: dueEval?.daysRemaining ?? null,
    dueDate: taxes.dueDate,
    sourceName: city.taxAuthority,
    sourceUrl: city.taxUrl,
  };
}

export function evaluateMaintenanceReminderItem(
  item: MaintenanceReminderItem,
  currentKm: number,
  now: Date = new Date()
): {
  tone: TrafficLightTone;
  statusLabel: string;
  daysRemaining: number | null;
  kmRemaining: number | null;
} {
  if (item.completedAt) {
    return {
      tone: 'green',
      statusLabel: `Realizado ${formatShortDisplayDate(item.completedAt)}`,
      daysRemaining: null,
      kmRemaining: null,
    };
  }

  let tone: TrafficLightTone = 'green';
  let statusLabel = 'Programado';
  let daysRemaining: number | null = null;
  let kmRemaining: number | null = null;

  if (item.dueDate) {
    const docEval = evaluateDocumentStatus(item.dueDate, now, 20);
    daysRemaining = docEval.daysRemaining;
    if (docEval.status === 'expired') {
      tone = 'red';
      statusLabel = docEval.label;
    } else if (docEval.status === 'expiring_soon') {
      tone = 'yellow';
      statusLabel = docEval.label;
    } else if (docEval.status === 'valid') {
      statusLabel = `En ${docEval.daysRemaining} días`;
    }
  }

  if (item.dueKm !== null && item.dueKm > 0 && currentKm > 0) {
    kmRemaining = item.dueKm - currentKm;
    if (kmRemaining <= 0) {
      tone = 'red';
      statusLabel = kmRemaining === 0 ? 'Requerido ahora' : `Pasado ${formatKm(Math.abs(kmRemaining))}`;
    } else if (kmRemaining <= 500 && tone !== 'red') {
      tone = 'yellow';
      statusLabel = `Faltan ${formatKm(kmRemaining)}`;
    } else if (!item.dueDate) {
      statusLabel = `Faltan ${formatKm(kmRemaining)}`;
    }
  }

  return { tone, statusLabel, daysRemaining, kmRemaining };
}

export function evaluateVehicleObligations(
  record: GarageVehicleRecord,
  now: Date = new Date()
): {
  soat: ObligationEvaluation;
  rtm: ObligationEvaluation;
  fines: ObligationEvaluation;
  taxes: ObligationEvaluation;
  picoYPlaca: PicoYPlacaEvaluation;
  maintenance: ObligationEvaluation;
  upcomingDeadlines: UpcomingDeadlineItem[];
  overall: OverallVehicleHealth;
} {
  const runtUrl = OFFICIAL_VEHICLE_SOURCES.find((s) => s.id === 'runt')!.url;

  // 1. SOAT
  const soatDoc = evaluateDocumentStatus(record.profile.documents.soatExpiryDate, now, 30);
  const soat: ObligationEvaluation = {
    id: 'soat',
    title: 'SOAT',
    tone:
      soatDoc.status === 'valid'
        ? 'green'
        : soatDoc.status === 'expired'
          ? 'red'
          : 'yellow',
    statusLabel:
      soatDoc.status === 'unconfigured' ? 'Pendiente de consulta' : soatDoc.label,
    detail:
      soatDoc.status === 'unconfigured'
        ? 'Consulta vigencia en RUNT o registra tu fecha de vencimiento.'
        : `Vence el ${formatShortDisplayDate(record.profile.documents.soatExpiryDate)}${
            record.meta.soatInsurer ? ` · ${record.meta.soatInsurer}` : ''
          }`,
    isPendingQuery: soatDoc.status === 'unconfigured',
    daysRemaining: soatDoc.daysRemaining,
    dueDate: record.profile.documents.soatExpiryDate,
    sourceName: 'RUNT Oficial',
    sourceUrl: runtUrl,
  };

  // 2. Revisión Tecnomecánica (RTM)
  const rtmDoc = evaluateDocumentStatus(record.profile.documents.rtmExpiryDate, now, 30);
  const rtm: ObligationEvaluation = {
    id: 'rtm',
    title: 'Revisión Tecnomecánica',
    tone:
      rtmDoc.status === 'valid'
        ? 'green'
        : rtmDoc.status === 'expired'
          ? 'red'
          : 'yellow',
    statusLabel:
      rtmDoc.status === 'unconfigured' ? 'Pendiente de consulta' : rtmDoc.label,
    detail:
      rtmDoc.status === 'unconfigured'
        ? 'Consulta vigencia en RUNT o registra el certificado del CDA.'
        : `Vence el ${formatShortDisplayDate(record.profile.documents.rtmExpiryDate)}${
            record.meta.rtmCdaName ? ` · ${record.meta.rtmCdaName}` : ''
          }`,
    isPendingQuery: rtmDoc.status === 'unconfigured',
    daysRemaining: rtmDoc.daysRemaining,
    dueDate: record.profile.documents.rtmExpiryDate,
    sourceName: 'RUNT Oficial',
    sourceUrl: runtUrl,
  };

  // 3. Multas y comparendos
  const fines = evaluateFinesObligation(record.meta.fines);

  // 4. Impuestos
  const taxes = evaluateTaxesObligation(record.meta.taxes, record.meta.city, now);

  // 5. Pico y Placa del día
  const picoYPlaca = evaluatePicoYPlacaToday(
    record.plate,
    record.profile.vehicle.type,
    record.meta.city,
    now
  );

  // 6. Mantenimiento (Cambio de aceite + recordatorios personalizados)
  const oilEval = evaluateOilChangeStatus(
    record.profile.odometer.currentKm,
    record.profile.oilReminder
  );
  const activeReminders = record.meta.maintenanceReminders.filter((r) => !r.completedAt);
  const reminderEvals = activeReminders.map((r) => ({
    item: r,
    eval: evaluateMaintenanceReminderItem(r, record.profile.odometer.currentKm, now),
  }));

  let maintTone: TrafficLightTone = 'green';
  let maintLabel = 'Al día';
  let maintDetail =
    record.profile.odometer.currentKm > 0
      ? `Aceite: ${oilEval.label} · ${formatKm(record.profile.odometer.currentKm)}`
      : 'Registra tu kilometraje para activar alertas de cambio de aceite y mantenimiento.';

  const hasRedReminder = reminderEvals.some((r) => r.eval.tone === 'red');
  const hasYellowReminder = reminderEvals.some((r) => r.eval.tone === 'yellow');

  if (
    (record.profile.odometer.currentKm > 0 && oilEval.status === 'overdue') ||
    hasRedReminder
  ) {
    maintTone = 'red';
    maintLabel = 'Mantenimiento vencido';
    maintDetail =
      oilEval.status === 'overdue' && record.profile.odometer.currentKm > 0
        ? `Cambio de aceite: ${oilEval.label}`
        : `${reminderEvals.find((r) => r.eval.tone === 'red')?.item.title ?? 'Revisión'} vencido`;
  } else if (
    (record.profile.odometer.currentKm > 0 && oilEval.status === 'due_soon') ||
    hasYellowReminder
  ) {
    maintTone = 'yellow';
    maintLabel = 'Próximo mantenimiento';
    maintDetail =
      oilEval.status === 'due_soon' && record.profile.odometer.currentKm > 0
        ? `Cambio de aceite: ${oilEval.label}`
        : `${reminderEvals.find((r) => r.eval.tone === 'yellow')?.item.title ?? 'Revisión'} próximo`;
  } else if (record.profile.odometer.currentKm === 0 && activeReminders.length === 0) {
    maintTone = 'yellow';
    maintLabel = 'Sin kilometraje registrado';
  }

  const maintenance: ObligationEvaluation = {
    id: 'maintenance',
    title: 'Mantenimiento',
    tone: maintTone,
    statusLabel: maintLabel,
    detail: maintDetail,
    isPendingQuery: record.profile.odometer.currentKm === 0 && activeReminders.length === 0,
    daysRemaining: null,
    dueDate: null,
    sourceName: 'Bitácora del garaje',
    sourceUrl: '',
  };

  // 7. Próximos vencimientos (chronological urgency list)
  const upcomingDeadlines: UpcomingDeadlineItem[] = [];

  if (record.profile.documents.soatExpiryDate) {
    upcomingDeadlines.push({
      id: 'deadline-soat',
      category: 'SOAT',
      title: 'Vencimiento SOAT',
      tone: soat.tone,
      dueDate: record.profile.documents.soatExpiryDate,
      daysRemaining: soat.daysRemaining,
      dueKm: null,
      kmRemaining: null,
      summary: soat.statusLabel,
    });
  }

  if (record.profile.documents.rtmExpiryDate) {
    upcomingDeadlines.push({
      id: 'deadline-rtm',
      category: 'Tecnomecánica',
      title: 'Revisión Tecnomecánica',
      tone: rtm.tone,
      dueDate: record.profile.documents.rtmExpiryDate,
      daysRemaining: rtm.daysRemaining,
      dueKm: null,
      kmRemaining: null,
      summary: rtm.statusLabel,
    });
  }

  if (
    record.meta.taxes.consultationStatus === 'verified' &&
    record.meta.taxes.status !== 'paid' &&
    record.meta.taxes.status !== 'exempt' &&
    record.meta.taxes.dueDate
  ) {
    upcomingDeadlines.push({
      id: 'deadline-tax',
      category: 'Impuestos',
      title: `Impuesto vehicular ${record.meta.taxes.year}`,
      tone: taxes.tone,
      dueDate: record.meta.taxes.dueDate,
      daysRemaining: taxes.daysRemaining,
      dueKm: null,
      kmRemaining: null,
      summary: taxes.statusLabel,
    });
  }

  for (const fine of record.meta.fines.items) {
    if (fine.status !== 'pagado') {
      const fineDateEval = fine.discountDeadline
        ? evaluateDocumentStatus(fine.discountDeadline, now, 15)
        : null;
      upcomingDeadlines.push({
        id: `deadline-fine-${fine.id}`,
        category: 'Comparendo',
        title: `Comparendo ${fine.comparendoNumber || 'SIMIT'}`,
        tone: fine.status === 'pendiente' ? 'red' : 'yellow',
        dueDate: fine.discountDeadline ?? fine.date,
        daysRemaining: fineDateEval?.daysRemaining ?? null,
        dueKm: null,
        kmRemaining: null,
        summary: `${formatCop(fine.amountCop)} · ${
          fine.status === 'pendiente' ? 'Pendiente' : 'Acuerdo de pago'
        }`,
      });
    }
  }

  if (record.profile.odometer.currentKm > 0) {
    upcomingDeadlines.push({
      id: 'deadline-oil',
      category: 'Mantenimiento',
      title: 'Cambio de aceite',
      tone:
        oilEval.status === 'overdue'
          ? 'red'
          : oilEval.status === 'due_soon'
            ? 'yellow'
            : 'green',
      dueDate: null,
      daysRemaining: null,
      dueKm: oilEval.nextDueKm,
      kmRemaining: oilEval.kmRemaining,
      summary: oilEval.label,
    });
  }

  for (const { item, eval: ev } of reminderEvals) {
    upcomingDeadlines.push({
      id: `deadline-rem-${item.id}`,
      category: 'Mantenimiento',
      title: item.title,
      tone: ev.tone,
      dueDate: item.dueDate,
      daysRemaining: ev.daysRemaining,
      dueKm: item.dueKm,
      kmRemaining: ev.kmRemaining,
      summary: ev.statusLabel,
    });
  }

  const toneWeight: Record<TrafficLightTone, number> = { red: 0, yellow: 1, green: 2 };
  upcomingDeadlines.sort((a, b) => {
    if (toneWeight[a.tone] !== toneWeight[b.tone]) {
      return toneWeight[a.tone] - toneWeight[b.tone];
    }
    if (a.daysRemaining !== null && b.daysRemaining !== null) {
      return a.daysRemaining - b.daysRemaining;
    }
    if (a.daysRemaining !== null) return -1;
    if (b.daysRemaining !== null) return 1;
    if (a.kmRemaining !== null && b.kmRemaining !== null) {
      return a.kmRemaining - b.kmRemaining;
    }
    return a.title.localeCompare(b.title);
  });

  // 8. Overall Obligation Health Roll-up (SOAT, RTM, Multas, Impuestos, Mantenimiento)
  const coreObligations: ObligationEvaluation[] = [soat, rtm, fines, taxes, maintenance];
  const redCount = coreObligations.filter((o) => o.tone === 'red').length;
  const yellowCount = coreObligations.filter((o) => o.tone === 'yellow').length;
  const greenCount = coreObligations.filter((o) => o.tone === 'green').length;
  const pendingCount = coreObligations.filter((o) => o.isPendingQuery).length;

  let overall: OverallVehicleHealth;
  if (redCount > 0) {
    overall = {
      tone: 'red',
      headline: redCount === 1 ? '1 obligación requiere atención urgente' : `${redCount} obligaciones requieren atención urgente`,
      subline: 'Tienes vencimientos o comparendos activos por resolver.',
      greenCount,
      yellowCount,
      redCount,
      pendingCount,
    };
  } else if (pendingCount === coreObligations.length) {
    overall = {
      tone: 'yellow',
      headline: 'Datos pendientes de consulta oficial',
      subline: 'Consulta tu placa en RUNT, SIMIT y Hacienda para activar el semáforo completo.',
      greenCount,
      yellowCount,
      redCount,
      pendingCount,
    };
  } else if (yellowCount > 0) {
    overall = {
      tone: 'yellow',
      headline:
        pendingCount > 0
          ? `${pendingCount} ${pendingCount === 1 ? 'obligación pendiente' : 'obligaciones pendientes'} de consulta o por vencer`
          : `${yellowCount} ${yellowCount === 1 ? 'vencimiento próximo' : 'vencimientos próximos'}`,
      subline: 'Revisa alertas próximas y completa las consultas oficiales pendientes.',
      greenCount,
      yellowCount,
      redCount,
      pendingCount,
    };
  } else {
    overall = {
      tone: 'green',
      headline: 'Vehículo 100% al día',
      subline: 'SOAT, Tecnomecánica, multas, impuestos y mantenimiento en verde.',
      greenCount,
      yellowCount,
      redCount,
      pendingCount,
    };
  }

  return {
    soat,
    rtm,
    fines,
    taxes,
    picoYPlaca,
    maintenance,
    upcomingDeadlines,
    overall,
  };
}

export function countGarageAttentionBadges(
  garage: VirtualGarageState,
  now: Date = new Date()
): { redTotal: number; yellowTotal: number; urgentTotal: number } {
  let redTotal = 0;
  let yellowTotal = 0;
  for (const v of garage.vehicles) {
    const evals = evaluateVehicleObligations(v, now);
    redTotal += evals.overall.redCount;
    // Only count actual expiring_soon / near-due yellow items (not untouched pending queries) as alert badges
    const actionableYellows = [evals.soat, evals.rtm, evals.fines, evals.taxes, evals.maintenance].filter(
      (item) => item.tone === 'yellow' && !item.isPendingQuery
    ).length;
    yellowTotal += actionableYellows;
  }
  return { redTotal, yellowTotal, urgentTotal: redTotal + yellowTotal };
}

export function getActiveGarageVehicle(
  garage: VirtualGarageState
): GarageVehicleRecord | null {
  if (garage.vehicles.length === 0) return null;
  if (garage.activeVehicleId) {
    const found = garage.vehicles.find((v) => v.id === garage.activeVehicleId);
    if (found) return found;
  }
  return garage.vehicles[0];
}

export function hasDuplicatePlateInGarage(
  garage: VirtualGarageState,
  plate: string,
  excludeVehicleId?: string
): boolean {
  const normalized = normalizePlateKey(plate);
  if (!normalized) return false;
  return garage.vehicles.some(
    (v) => v.id !== excludeVehicleId && normalizePlateKey(v.plate) === normalized
  );
}

function scoreVehicleCompleteness(v: GarageVehicleRecord): number {
  let score = 0;
  if (v.profile.vehicle.brand.trim()) score += 2;
  if (v.profile.vehicle.model.trim()) score += 2;
  if (v.meta.line.trim()) score += 1;
  if (v.meta.color.trim()) score += 1;
  if (v.meta.bodywork?.trim()) score += 1;
  if (v.meta.fuelType?.trim()) score += 1;
  if (v.meta.sideImageStoragePath) score += 2;
  if (v.meta.authorizedTechnicalInfo) score += 4;
  if ((v.meta.lookupHistory?.length ?? 0) > 0) score += 2;
  if (v.profile.documents.soatExpiryDate) score += 2;
  if (v.profile.documents.rtmExpiryDate) score += 2;
  return score;
}

/**
 * Deduplicates vehicles by normalized plate, keeping the most recently updated
 * (or richest when timestamps tie) record for each plate.
 */
export function deduplicateGarageVehiclesByPlate(
  vehicles: GarageVehicleRecord[]
): GarageVehicleRecord[] {
  const byPlate = new Map<string, { index: number; record: GarageVehicleRecord }>();
  const order: string[] = [];

  vehicles.forEach((record, index) => {
    const key = normalizePlateKey(record.plate);
    if (!key) return;
    const normalizedRecord: GarageVehicleRecord = {
      ...record,
      plate: key,
      updatedAt: record.updatedAt || record.createdAt,
      profile: {
        ...record.profile,
        vehicle: {
          ...record.profile.vehicle,
          plate: key,
        },
      },
    };
    const existing = byPlate.get(key);
    if (!existing) {
      byPlate.set(key, { index, record: normalizedRecord });
      order.push(key);
      return;
    }

    const existingTs = Date.parse(existing.record.updatedAt || existing.record.createdAt) || 0;
    const incomingTs = Date.parse(normalizedRecord.updatedAt || normalizedRecord.createdAt) || 0;
    const incomingWins =
      incomingTs > existingTs ||
      (incomingTs === existingTs &&
        scoreVehicleCompleteness(normalizedRecord) > scoreVehicleCompleteness(existing.record));

    if (incomingWins) {
      byPlate.set(key, { index: existing.index, record: normalizedRecord });
    }
  });

  return order.map((key) => byPlate.get(key)!.record);
}

/**
 * Merges cloud-recovered garage with any pre-existing offline/local vehicles
 * without duplicating plates. Cloud records ALWAYS take precedence on matching plates
 * and zero external API calls are ever needed.
 */
export function mergeCloudAndLocalGarage(
  cloudGarage: VirtualGarageState,
  localGarage: VirtualGarageState
): VirtualGarageState {
  const cloudVehicles = deduplicateGarageVehiclesByPlate(cloudGarage.vehicles);
  const cloudPlates = new Set(cloudVehicles.map((v) => normalizePlateKey(v.plate)));
  const uniqueLocalOnly = deduplicateGarageVehiclesByPlate(localGarage.vehicles).filter(
    (v) => {
      const key = normalizePlateKey(v.plate);
      return Boolean(key) && key !== 'SINPLACA' && !cloudPlates.has(key);
    }
  );

  const mergedVehicles = [...cloudVehicles, ...uniqueLocalOnly];
  const resolvedActiveId =
    (cloudGarage.activeVehicleId &&
    mergedVehicles.some((v) => v.id === cloudGarage.activeVehicleId)
      ? cloudGarage.activeVehicleId
      : localGarage.activeVehicleId &&
          mergedVehicles.some((v) => v.id === localGarage.activeVehicleId)
        ? localGarage.activeVehicleId
        : mergedVehicles[0]?.id) ?? null;

  return {
    version: 2,
    activeVehicleId: resolvedActiveId,
    vehicles: mergedVehicles,
  };
}

export function addVehicleToGarage(
  garage: VirtualGarageState,
  vehicle: GarageVehicleRecord
): { next: VirtualGarageState; duplicate: boolean } {
  const normalized = normalizePlateKey(vehicle.plate);
  if (!normalized || hasDuplicatePlateInGarage(garage, normalized)) {
    return { next: garage, duplicate: true };
  }
  const nowIso = new Date().toISOString();
  const cleanVehicle: GarageVehicleRecord = {
    ...vehicle,
    plate: normalized,
    createdAt: vehicle.createdAt || nowIso,
    updatedAt: nowIso,
    profile: {
      ...vehicle.profile,
      vehicle: {
        ...vehicle.profile.vehicle,
        plate: normalized,
      },
    },
  };
  return {
    duplicate: false,
    next: {
      version: 2,
      activeVehicleId: cleanVehicle.id,
      vehicles: [cleanVehicle, ...garage.vehicles],
    },
  };
}

export function updateGarageVehicle(
  garage: VirtualGarageState,
  vehicleId: string,
  updater: (current: GarageVehicleRecord) => GarageVehicleRecord
): VirtualGarageState {
  const nowIso = new Date().toISOString();
  return {
    ...garage,
    vehicles: garage.vehicles.map((v) => {
      if (v.id !== vehicleId) return v;
      const updated = updater(v);
      const nextPlate = normalizePlateKey(updated.plate || updated.profile.vehicle.plate || v.plate);
      // Prevent changing plate to one already owned by another vehicle in the same garage
      const safePlate =
        nextPlate && !hasDuplicatePlateInGarage(garage, nextPlate, vehicleId)
          ? nextPlate
          : normalizePlateKey(v.plate);
      return {
        ...updated,
        plate: safePlate,
        createdAt: updated.createdAt || v.createdAt,
        updatedAt: nowIso,
        profile: {
          ...updated.profile,
          vehicle: {
            ...updated.profile.vehicle,
            plate: safePlate,
          },
        },
      };
    }),
  };
}

export function removeGarageVehicle(
  garage: VirtualGarageState,
  vehicleId: string
): VirtualGarageState {
  const remaining = garage.vehicles.filter((v) => v.id !== vehicleId);
  const nextActive =
    garage.activeVehicleId === vehicleId
      ? (remaining[0]?.id ?? null)
      : garage.activeVehicleId;
  return {
    version: 2,
    activeVehicleId: nextActive,
    vehicles: remaining,
  };
}

export function formatVehicleDisplayHeadline(record: GarageVehicleRecord): string {
  const brand = record.profile.vehicle.brand.trim();
  const model = record.profile.vehicle.model.trim();
  const line = record.meta.line.trim();
  const version = (record.meta.version ?? '').trim();

  const parts: string[] = [];
  const pushUnique = (seg: string) => {
    if (!seg) return;
    const lower = seg.toLowerCase();
    if (parts.some((p) => p.toLowerCase() === lower || p.toLowerCase().includes(lower))) {
      return;
    }
    parts.push(seg);
  };

  pushUnique(brand);
  pushUnique(model);
  pushUnique(line);
  pushUnique(version);

  if (parts.length > 0) return parts.join(' ');
  return record.profile.vehicle.type === 'carro'
    ? `Automóvil · ${formatPlateDisplay(record.plate)}`
    : `Motocicleta · ${formatPlateDisplay(record.plate)}`;
}

export function createEmptyVirtualGarage(): VirtualGarageState {
  return {
    version: 2,
    activeVehicleId: null,
    vehicles: [],
  };
}

export function parseVirtualGarageState(raw: unknown): VirtualGarageState {
  if (!raw || typeof raw !== 'object') return createEmptyVirtualGarage();
  const obj = raw as Partial<VirtualGarageState>;
  if (!Array.isArray(obj.vehicles)) return createEmptyVirtualGarage();

  const validCities = new Set<string>(COLOMBIAN_CITIES.map((c) => c.code));
  const vehicles: GarageVehicleRecord[] = obj.vehicles
    .filter((item): item is GarageVehicleRecord => Boolean(item && typeof item.id === 'string' && typeof item.plate === 'string'))
    .map((item) => {
      const profile = parseVehicleProfileState(item.profile);
      const plate = item.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
      profile.vehicle.plate = plate;
      const city: ColombianCityCode =
        typeof item.meta?.city === 'string' && validCities.has(item.meta.city)
          ? (item.meta.city as ColombianCityCode)
          : 'bogota';
      const baseMeta = createDefaultVehicleMeta(city);
      const rawMeta = item.meta;

      const finesItems: FineRecord[] = Array.isArray(rawMeta?.fines?.items)
        ? rawMeta.fines.items.filter(
            (f): f is FineRecord =>
              Boolean(f && typeof f.id === 'string' && typeof f.amountCop === 'number')
          )
        : [];

      const maintReminders: MaintenanceReminderItem[] = Array.isArray(rawMeta?.maintenanceReminders)
        ? rawMeta.maintenanceReminders.filter(
            (r): r is MaintenanceReminderItem =>
              Boolean(r && typeof r.id === 'string' && typeof r.title === 'string')
          )
        : [];

      const createdAt = typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString();
      const updatedAt = typeof item.updatedAt === 'string' ? item.updatedAt : createdAt;
      const powertrain: 'combustion' | 'hibrido' | 'electrico' =
        rawMeta?.powertrain === 'electrico' || rawMeta?.powertrain === 'hibrido'
          ? rawMeta.powertrain
          : 'combustion';

      return {
        id: item.id,
        plate,
        createdAt,
        updatedAt,
        profile,
        meta: {
          ...baseMeta,
          line: typeof rawMeta?.line === 'string' ? rawMeta.line : '',
          version: typeof rawMeta?.version === 'string' ? rawMeta.version.trim().slice(0, 60) : '',
          generation:
            typeof rawMeta?.generation === 'string' ? rawMeta.generation.trim().slice(0, 60) : '',
          color: typeof rawMeta?.color === 'string' ? rawMeta.color : '',
          vehicleClassLabel:
            typeof rawMeta?.vehicleClassLabel === 'string' && rawMeta.vehicleClassLabel.trim()
              ? rawMeta.vehicleClassLabel.trim()
              : inferDefaultVehicleClassLabel(profile.vehicle.type, powertrain),
          bodywork: typeof rawMeta?.bodywork === 'string' ? rawMeta.bodywork : '',
          fuelType:
            typeof rawMeta?.fuelType === 'string' && rawMeta.fuelType.trim()
              ? rawMeta.fuelType.trim()
              : inferDefaultFuelType(powertrain),
          sideImageStoragePath:
            typeof rawMeta?.sideImageStoragePath === 'string' && rawMeta.sideImageStoragePath.trim()
              ? rawMeta.sideImageStoragePath.trim()
              : null,
          sideImageUrl:
            typeof rawMeta?.sideImageUrl === 'string' && rawMeta.sideImageUrl.trim()
              ? rawMeta.sideImageUrl.trim()
              : null,
          sideImageSource: isValidVehicleSideImageSource(rawMeta?.sideImageSource)
            ? rawMeta.sideImageSource
            : 'generic_silhouette',
          imageCreatedAt:
            typeof rawMeta?.imageCreatedAt === 'string' && rawMeta.imageCreatedAt.trim()
              ? rawMeta.imageCreatedAt.trim().slice(0, 40)
              : null,
          imageVerificationStatus: isValidVehicleImageVerificationStatus(
            rawMeta?.imageVerificationStatus
          )
            ? rawMeta.imageVerificationStatus
            : 'pending',
          imageIsRepresentative:
            typeof rawMeta?.imageIsRepresentative === 'boolean'
              ? rawMeta.imageIsRepresentative
              : rawMeta?.sideImageSource !== 'user_photo' &&
                rawMeta?.sideImageSource !== 'user_url' &&
                rawMeta?.sideImageSource !== 'manufacturer_official',
          maskedOwnerDoc:
            typeof rawMeta?.maskedOwnerDoc === 'string' && rawMeta.maskedOwnerDoc.trim()
              ? rawMeta.maskedOwnerDoc.trim()
              : undefined,
          authorizedTechnicalInfo: sanitizeAuthorizedTechnicalInfo(rawMeta?.authorizedTechnicalInfo),
          lookupHistory: sanitizeVehicleLookupHistory(rawMeta?.lookupHistory),
          city,
          serviceType: rawMeta?.serviceType === 'publico' ? 'publico' : 'particular',
          powertrain,
          specsStatus: rawMeta?.specsStatus === 'verified' ? 'verified' : 'pending',
          specsCheckedAt: typeof rawMeta?.specsCheckedAt === 'string' ? rawMeta.specsCheckedAt : null,
          soatInsurer: typeof rawMeta?.soatInsurer === 'string' ? rawMeta.soatInsurer : '',
          soatCheckedAt: typeof rawMeta?.soatCheckedAt === 'string' ? rawMeta.soatCheckedAt : null,
          rtmCdaName: typeof rawMeta?.rtmCdaName === 'string' ? rawMeta.rtmCdaName : '',
          rtmCheckedAt: typeof rawMeta?.rtmCheckedAt === 'string' ? rawMeta.rtmCheckedAt : null,
          fines: {
            consultationStatus:
              rawMeta?.fines?.consultationStatus === 'verified' ? 'verified' : 'pending',
            lastCheckedAt:
              typeof rawMeta?.fines?.lastCheckedAt === 'string'
                ? rawMeta.fines.lastCheckedAt
                : null,
            sourceLabel:
              typeof rawMeta?.fines?.sourceLabel === 'string'
                ? rawMeta.fines.sourceLabel
                : baseMeta.fines.sourceLabel,
            items: finesItems,
          },
          taxes: {
            consultationStatus:
              rawMeta?.taxes?.consultationStatus === 'verified' ? 'verified' : 'pending',
            year:
              typeof rawMeta?.taxes?.year === 'number' && Number.isFinite(rawMeta.taxes.year)
                ? rawMeta.taxes.year
                : baseMeta.taxes.year,
            status:
              rawMeta?.taxes?.status === 'paid' ||
              rawMeta?.taxes?.status === 'due_soon' ||
              rawMeta?.taxes?.status === 'overdue' ||
              rawMeta?.taxes?.status === 'exempt'
                ? rawMeta.taxes.status
                : 'pending_query',
            dueDate:
              typeof rawMeta?.taxes?.dueDate === 'string' && parseLocalDateOnly(rawMeta.taxes.dueDate)
                ? rawMeta.taxes.dueDate
                : null,
            discountDueDate:
              typeof rawMeta?.taxes?.discountDueDate === 'string' &&
              parseLocalDateOnly(rawMeta.taxes.discountDueDate)
                ? rawMeta.taxes.discountDueDate
                : null,
            amountCop:
              typeof rawMeta?.taxes?.amountCop === 'number' && Number.isFinite(rawMeta.taxes.amountCop)
                ? Math.max(0, Math.round(rawMeta.taxes.amountCop))
                : null,
            lastCheckedAt:
              typeof rawMeta?.taxes?.lastCheckedAt === 'string'
                ? rawMeta.taxes.lastCheckedAt
                : null,
            sourceLabel:
              typeof rawMeta?.taxes?.sourceLabel === 'string'
                ? rawMeta.taxes.sourceLabel
                : baseMeta.taxes.sourceLabel,
          },
          maintenanceReminders: maintReminders,
        },
      };
    });

  const deduplicated = deduplicateGarageVehiclesByPlate(vehicles);

  const activeId =
    typeof obj.activeVehicleId === 'string' && deduplicated.some((v) => v.id === obj.activeVehicleId)
      ? obj.activeVehicleId
      : (deduplicated[0]?.id ?? null);

  return {
    version: 2,
    activeVehicleId: activeId,
    vehicles: deduplicated,
  };
}

/**
 * Loads the multi-vehicle Virtual Garage from localStorage, transparently migrating
 * any existing legacy single-vehicle profile from nomelavo_vehicle_garage_v1.
 */
export function loadVirtualGarageState(): VirtualGarageState {
  try {
    const raw = localStorage.getItem(GARAGE_STORAGE_KEY);
    if (raw) {
      return parseVirtualGarageState(JSON.parse(raw));
    }
    // Migrate legacy v1 vehicle if the user already registered one earlier
    const legacy = loadVehicleProfileState();
    const hasLegacyData = Boolean(
      legacy.vehicle.plate?.trim() ||
        legacy.vehicle.brand.trim() ||
        legacy.vehicle.model.trim() ||
        legacy.odometer.currentKm > 0 ||
        legacy.documents.soatExpiryDate ||
        legacy.documents.rtmExpiryDate ||
        legacy.expenses.length > 0 ||
        legacy.maintenanceHistory.length > 0
    );
    if (hasLegacyData) {
      const migratedPlate =
        legacy.vehicle.plate?.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') ||
        (legacy.vehicle.type === 'carro' ? 'SINPLACA' : 'SINPLACA');
      const meta = createDefaultVehicleMeta('bogota');
      if (legacy.vehicle.brand.trim() || legacy.vehicle.model.trim()) {
        meta.specsStatus = 'verified';
      }
      const rec: GarageVehicleRecord = {
        id: generateLocalId('veh'),
        plate: migratedPlate,
        createdAt: new Date().toISOString(),
        profile: {
          ...legacy,
          vehicle: {
            ...legacy.vehicle,
            plate: migratedPlate === 'SINPLACA' ? '' : migratedPlate,
          },
        },
        meta,
      };
      const migrated: VirtualGarageState = {
        version: 2,
        activeVehicleId: rec.id,
        vehicles: [rec],
      };
      saveVirtualGarageState(migrated);
      return migrated;
    }
  } catch {
    // Ignore storage read errors
  }
  return createEmptyVirtualGarage();
}

export function saveVirtualGarageState(state: VirtualGarageState): void {
  try {
    localStorage.setItem(GARAGE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}
