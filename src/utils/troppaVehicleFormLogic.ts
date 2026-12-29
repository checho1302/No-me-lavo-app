import {
  computeDaysUntilIsoDate,
  computeSegmentedRingFilledCount,
} from './troppiAssistantLogic.ts';
import {
  evaluateOilChangeStatus,
  formatKm,
  type VehicleType,
} from './vehicleLogic.ts';
import {
  validateColombianPlate,
  type ColombianCityCode,
  type GarageVehicleRecord,
} from './garageLogic.ts';

import {
  COLOMBIAN_VEHICLE_CATEGORIES,
  getCatalogCategoryById,
  validateCatalogCombination,
  type VehicleCatalogCategoryId,
} from './vehicleCatalogData.ts';

export type TroppaMobilityTab = 'carro_moto' | 'bicicleta' | 'patineta';

export type TroppaOwnerDocType = 'CC' | 'CE' | 'NIT' | 'PA' | 'TI' | 'PPT';

export interface TroppaOwnerDocOption {
  code: TroppaOwnerDocType;
  label: string;
}

export const TROPPA_OWNER_DOC_TYPES: TroppaOwnerDocOption[] = [
  { code: 'CC', label: 'CC - Cédula de Ciudadanía' },
  { code: 'CE', label: 'CE - Cédula de Extranjería' },
  { code: 'NIT', label: 'NIT - Número de Identificación Tributaria' },
  { code: 'PA', label: 'PA - Pasaporte' },
  { code: 'TI', label: 'TI - Tarjeta de Identidad' },
  { code: 'PPT', label: 'PPT - Permiso por Protección Temporal' },
];

export interface TroppaVehicleCategoryOption {
  id: VehicleCatalogCategoryId | string;
  label: string;
  vehicleType: VehicleType;
  defaultPowertrain?: 'combustion' | 'hibrido' | 'electrico';
  defaultBodywork?: string;
}

export const TROPPA_VEHICLE_CATEGORIES: TroppaVehicleCategoryOption[] =
  COLOMBIAN_VEHICLE_CATEGORIES.map((cat) => ({
    id: cat.id,
    label: cat.label,
    vehicleType: cat.vehicleType,
    defaultPowertrain: cat.defaultPowertrain,
    defaultBodywork: cat.defaultBodywork,
  }));

export const TROPPA_BIKE_CATEGORIES = [
  'Ruta',
  'Montaña (MTB)',
  'Urbana / Híbrida',
  'Eléctrica (E-Bike)',
  'Gravel',
] as const;

export const TROPPA_SCOOTER_CATEGORIES = [
  'Patineta eléctrica urbana',
  'Patineta eléctrica todoterreno',
  'Monociclo eléctrico',
] as const;

export const TROPPA_MOTO_BRANDS = [
  'Yamaha',
  'Honda',
  'Bajaj',
  'Suzuki',
  'AKT',
  'TVS',
  'Victory',
  'Kawasaki',
  'KTM',
  'Royal Enfield',
  'CFMoto',
  'BMW Motorrad',
  'Ducati',
  'Hero',
  'Otra',
] as const;

export const TROPPA_CAR_BRANDS = [
  'Renault',
  'Chevrolet',
  'Mazda',
  'Kia',
  'Toyota',
  'Suzuki',
  'Nissan',
  'Hyundai',
  'Volkswagen',
  'Ford',
  'Mercedes-Benz',
  'BMW',
  'BYD',
  'Tesla',
  'Volvo',
  'Jeep',
  'Hino',
  'Foton',
  'Kenworth',
  'DFSK',
  'RAM',
  'Otra',
] as const;

export const TROPPA_MICROMOBILITY_BRANDS = [
  'Specialized',
  'Trek',
  'GW',
  'Scott',
  'Giant',
  'Xiaomi',
  'Segway-Ninebot',
  'Minca',
  'Dualtron',
  'Otra',
] as const;

export function buildVehicleModelYears(currentYear = new Date().getFullYear()): string[] {
  const maxYear = Math.max(currentYear + 1, 2026);
  const years: string[] = [];
  for (let y = maxYear; y >= 1985; y -= 1) {
    years.push(String(y));
  }
  return years;
}

/**
 * Masks an owner document number so only the last 3 characters remain visible
 * (e.g. "1020304050" -> "*******050"). Never stores plain text per Ley 1581 de 2012.
 */
export function maskOwnerDocumentNumber(raw: string): string {
  const clean = raw.replace(/[^0-9A-Za-z]/g, '').trim();
  if (!clean) return '';
  if (clean.length <= 3) return '*'.repeat(clean.length);
  return `${'*'.repeat(clean.length - 3)}${clean.slice(-3)}`;
}

/**
 * Deterministic lightweight non-reversible FNV-1a 64-bit-style hex digest for client-side
 * privacy storage when WebCrypto is not needed synchronously.
 */
export function hashOwnerDocumentDigest(docType: string, rawNumber: string): string {
  const clean = `${docType.toUpperCase()}:${rawNumber.replace(/[^0-9A-Za-z]/g, '').trim()}`;
  if (!rawNumber.replace(/[^0-9A-Za-z]/g, '').trim()) return '';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h1 >>> 16) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `h1581_${part1}${part2}`;
}

export interface TroppaAddVehicleFormValues {
  mobilityTab: TroppaMobilityTab;
  plate: string;
  categoryId: string;
  catalogId?: string;
  modelYear: string;
  brand: string;
  line?: string;
  version?: string;
  generation?: string;
  engineSpec?: string;
  displacementCc?: string;
  batteryCapacityKwh?: string;
  transmission?: string;
  fuelType?: string;
  color?: string;
  bodywork?: string;
  isManualLine?: boolean;
  city: ColombianCityCode | '';
  docType: TroppaOwnerDocType;
  docNumber: string;
  acceptedHabeasData: boolean;
  confirmedOwnership: boolean;
}

export interface TroppaAddVehicleValidationResult {
  valid: boolean;
  error: string | null;
  normalizedPlate: string;
  resolvedVehicleType: VehicleType;
  resolvedCity: ColombianCityCode;
}

export function validateTroppaAddVehicleForm(
  values: TroppaAddVehicleFormValues,
  existingPlates: string[]
): TroppaAddVehicleValidationResult {
  const categoryObj =
    getCatalogCategoryById(values.categoryId) ??
    TROPPA_VEHICLE_CATEGORIES.find((c) => c.id === values.categoryId);
  let resolvedVehicleType: VehicleType = categoryObj?.vehicleType ?? 'carro';

  let normalizedPlate = '';
  if (values.mobilityTab === 'carro_moto') {
    const plateCheck = validateColombianPlate(values.plate, categoryObj?.vehicleType);
    if (!plateCheck.valid) {
      return {
        valid: false,
        error: plateCheck.error ?? 'Ingresa una placa colombiana válida (ej. ABC123 o BDQ25I).',
        normalizedPlate: '',
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }
    normalizedPlate = plateCheck.normalized;
    if (!categoryObj && plateCheck.detectedType) {
      resolvedVehicleType = plateCheck.detectedType;
    }
    if (existingPlates.includes(normalizedPlate)) {
      return {
        valid: false,
        error: `La placa ${plateCheck.formatted} ya está registrada en Mis vehículos.`,
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    // Require specific vehicle identification: category + brand + commercial line + model year
    const cleanBrand = String(values.brand ?? '').trim();
    const cleanLine = String(values.line ?? '').trim();
    const cleanYear = String(values.modelYear ?? '').replace(/\D/g, '');

    if (!values.categoryId) {
      return {
        valid: false,
        error: 'Selecciona el tipo de vehículo (Automóvil, Motocicleta, SUV, Pickup, etc.).',
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    if (!cleanBrand || cleanBrand === 'Otra') {
      return {
        valid: false,
        error: 'Selecciona o ingresa la marca exacta de tu vehículo.',
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    if (!cleanLine || cleanLine === '__manual__') {
      return {
        valid: false,
        error:
          'Selecciona o escribe la línea o referencia comercial (ej. MT-03, Corolla, Mazda 3). No es posible identificar el vehículo solo por su marca.',
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    if (/^\d{4}$/.test(cleanLine) && Number(cleanLine) >= 1950 && Number(cleanLine) <= 2035) {
      return {
        valid: false,
        error:
          'La línea o referencia comercial (ej. Corolla, MT-03) es distinta al año del modelo. Ingresa el nombre comercial del vehículo.',
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    const parsedYear = Number(cleanYear);
    if (cleanYear.length !== 4 || !Number.isFinite(parsedYear) || parsedYear < 1950 || parsedYear > 2035) {
      return {
        valid: false,
        error: 'Selecciona el año del modelo de tu vehículo (ej. 2024 o 2025).',
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }

    // Block impossible combinations when selecting a vehicle from the Colombian catalog
    if (!values.isManualLine) {
      const comboCheck = validateCatalogCombination({
        categoryId: values.categoryId,
        brand: cleanBrand,
        line: cleanLine,
        year: cleanYear,
        generation: values.generation,
        version: values.version,
      });
      if (!comboCheck.valid) {
        return {
          valid: false,
          error:
            comboCheck.reason ??
            'La combinación de marca, línea, año, generación y versión no es válida en el catálogo.',
          normalizedPlate,
          resolvedVehicleType,
          resolvedCity: (values.city || 'bogota') as ColombianCityCode,
        };
      }
    }
  } else {
    const cleanRef = values.plate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (!cleanRef || cleanRef.length < 3) {
      return {
        valid: false,
        error:
          values.mobilityTab === 'bicicleta'
            ? 'Ingresa una referencia o serial corto de tu bicicleta (mín. 3 caracteres).'
            : 'Ingresa una referencia o serial corto de tu patineta (mín. 3 caracteres).',
        normalizedPlate: '',
        resolvedVehicleType: 'moto',
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }
    normalizedPlate = cleanRef;
    resolvedVehicleType = 'moto';
    if (existingPlates.includes(normalizedPlate)) {
      return {
        valid: false,
        error: `La referencia ${normalizedPlate} ya está registrada en Mis vehículos.`,
        normalizedPlate,
        resolvedVehicleType,
        resolvedCity: (values.city || 'bogota') as ColombianCityCode,
      };
    }
  }

  const cleanDoc = values.docNumber.replace(/\D/g, '');
  if (cleanDoc.length > 0 && (cleanDoc.length < 6 || cleanDoc.length > 12)) {
    return {
      valid: false,
      error: 'El número de documento debe tener entre 6 y 10 dígitos numéricos.',
      normalizedPlate,
      resolvedVehicleType,
      resolvedCity: (values.city || 'bogota') as ColombianCityCode,
    };
  }

  if (!values.acceptedHabeasData) {
    return {
      valid: false,
      error: 'Debes autorizar el tratamiento de datos personales (Ley 1581 de 2012) para continuar.',
      normalizedPlate,
      resolvedVehicleType,
      resolvedCity: (values.city || 'bogota') as ColombianCityCode,
    };
  }

  if (!values.confirmedOwnership) {
    return {
      valid: false,
      error: 'Confirma que eres el propietario o cuentas con autorización expresa del titular.',
      normalizedPlate,
      resolvedVehicleType,
      resolvedCity: (values.city || 'bogota') as ColombianCityCode,
    };
  }

  return {
    valid: true,
    error: null,
    normalizedPlate,
    resolvedVehicleType,
    resolvedCity: (values.city || 'bogota') as ColombianCityCode,
  };
}

export interface TroppaCardSummary {
  subtitle: string;
  filledSegments: number;
  unconfigured: boolean;
  tone: 'lime' | 'amber' | 'red';
  solid?: boolean;
}

/**
 * Evaluates "Revisión y aceite" Home card strictly from the active vehicle's odometer & oil reminder.
 */
export function evaluateOilCardSummary(vehicle: GarageVehicleRecord | null): TroppaCardSummary {
  if (!vehicle) {
    return {
      subtitle: 'Sin datos.',
      filledSegments: 0,
      unconfigured: true,
      tone: 'lime',
    };
  }

  const { odometer, oilReminder } = vehicle.profile;
  const isConfigured =
    Boolean(oilReminder.lastChangeDate) ||
    odometer.currentKm > 0 ||
    oilReminder.lastChangeKm > 0;

  if (!isConfigured) {
    return {
      subtitle: 'Sin datos.',
      filledSegments: 0,
      unconfigured: true,
      tone: 'lime',
    };
  }

  const oilStatus = evaluateOilChangeStatus(odometer.currentKm, oilReminder);
  const interval = Math.max(1000, oilReminder.intervalKm || 3000);

  if (oilStatus.status === 'overdue') {
    const overdueKm = Math.abs(oilStatus.kmRemaining);
    return {
      subtitle: overdueKm > 0 ? `Vencido · +${formatKm(overdueKm)}` : 'Cambio requerido.',
      filledSegments: 1,
      unconfigured: false,
      tone: 'red',
    };
  }

  const remainingRatio = Math.max(0, Math.min(1, oilStatus.kmRemaining / interval));
  const filledSegments = Math.max(1, Math.min(10, Math.round(remainingRatio * 10)));

  if (oilStatus.status === 'due_soon') {
    return {
      subtitle: `Pronto · ${formatKm(oilStatus.kmRemaining)}`,
      filledSegments,
      unconfigured: false,
      tone: 'amber',
    };
  }

  return {
    subtitle: `Al día · ${formatKm(oilStatus.kmRemaining)} prox.`,
    filledSegments,
    unconfigured: false,
    tone: 'lime',
  };
}

/**
 * Evaluates "Llantas" Home card strictly from the active vehicle's llantas maintenance reminder.
 */
export function evaluateTiresCardSummary(
  vehicle: GarageVehicleRecord | null,
  referenceDate: Date = new Date()
): TroppaCardSummary {
  if (!vehicle) {
    return {
      subtitle: 'Sin configurar.',
      filledSegments: 0,
      unconfigured: true,
      tone: 'lime',
    };
  }

  const tireReminder = vehicle.meta.maintenanceReminders.find(
    (item) => item.category === 'llantas' && !item.completedAt
  );

  if (!tireReminder || (!tireReminder.dueDate && tireReminder.dueKm === null)) {
    return {
      subtitle: 'Sin configurar.',
      filledSegments: 0,
      unconfigured: true,
      tone: 'lime',
    };
  }

  if (tireReminder.dueDate) {
    const days = computeDaysUntilIsoDate(tireReminder.dueDate, referenceDate);
    if (days !== null) {
      if (days < 0) {
        return {
          subtitle: `Vencidas · ${Math.abs(days)} días.`,
          filledSegments: 1,
          unconfigured: false,
          tone: 'red',
        };
      }
      if (days <= 30) {
        return {
          subtitle: days === 0 ? 'Revisión hoy.' : `Por revisar · ${days} días.`,
          filledSegments: computeSegmentedRingFilledCount(days, 365),
          unconfigured: false,
          tone: 'amber',
        };
      }
      return {
        subtitle: `Vigente · ${days} días.`,
        filledSegments: computeSegmentedRingFilledCount(days, 365),
        unconfigured: false,
        tone: 'lime',
      };
    }
  }

  if (tireReminder.dueKm !== null) {
    const remaining = tireReminder.dueKm - vehicle.profile.odometer.currentKm;
    if (remaining <= 0) {
      return {
        subtitle: 'Cambio requerido.',
        filledSegments: 1,
        unconfigured: false,
        tone: 'red',
      };
    }
    return {
      subtitle: `Vigente · ${formatKm(remaining)}`,
      filledSegments: Math.max(2, Math.min(10, Math.round((remaining / 15000) * 10))),
      unconfigured: false,
      tone: remaining <= 1000 ? 'amber' : 'lime',
    };
  }

  return {
    subtitle: 'Sin configurar.',
    filledSegments: 0,
    unconfigured: true,
    tone: 'lime',
  };
}

/**
 * Evaluates "Impuestos" Home card strictly from the active vehicle's tax obligation.
 */
export function evaluateTaxesCardSummary(
  vehicle: GarageVehicleRecord | null,
  referenceDate: Date = new Date()
): TroppaCardSummary {
  if (!vehicle) {
    return {
      subtitle: 'Sin datos.',
      filledSegments: 0,
      unconfigured: true,
      tone: 'lime',
      solid: true,
    };
  }

  const { taxes } = vehicle.meta;

  if (taxes.status === 'exempt') {
    return {
      subtitle: 'Exento · Al día.',
      filledSegments: 10,
      unconfigured: false,
      tone: 'lime',
      solid: true,
    };
  }

  if (taxes.status === 'paid') {
    const realFutureDays = taxes.dueDate
      ? computeDaysUntilIsoDate(taxes.dueDate, referenceDate)
      : null;
    return {
      subtitle:
        realFutureDays !== null && realFutureDays > 0
          ? `Al día · ${realFutureDays} días prox.`
          : `Al día · ${taxes.year}.`,
      filledSegments: 10,
      unconfigured: false,
      tone: 'lime',
      solid: true,
    };
  }

  if (taxes.status === 'overdue') {
    return {
      subtitle: `Vencido · ${taxes.year}.`,
      filledSegments: 2,
      unconfigured: false,
      tone: 'red',
      solid: true,
    };
  }

  if (taxes.status === 'due_soon' || taxes.dueDate) {
    const days = computeDaysUntilIsoDate(taxes.dueDate, referenceDate);
    if (days !== null) {
      if (days < 0) {
        return {
          subtitle: `Vencido · ${Math.abs(days)} días.`,
          filledSegments: 1,
          unconfigured: false,
          tone: 'red',
          solid: true,
        };
      }
      return {
        subtitle: days <= 30 ? `Vence en ${days} días.` : `Al día · ${days} días prox.`,
        filledSegments: computeSegmentedRingFilledCount(days, 365),
        unconfigured: false,
        tone: days <= 30 ? 'amber' : 'lime',
        solid: true,
      };
    }
  }

  return {
    subtitle: 'Sin datos.',
    filledSegments: 0,
    unconfigured: true,
    tone: 'lime',
    solid: true,
  };
}
