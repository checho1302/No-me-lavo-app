import type { UserPreferences } from '../types/weather';
import {
  evaluateVehicleObligations,
  type GarageVehicleRecord,
  type ObligationEvaluation,
  type VirtualGarageState,
} from './garageLogic';
import {
  evaluatePicoYPlacaForDate,
} from './picoYPlacaLogic';
import {
  createDefaultVehicleInsuranceState,
  type InsuranceStoreState,
  type TodoRiesgoPolicyRecord,
} from './insuranceLogic';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic';
import type { FinesStoreState } from './finesLogic';
import {
  evaluateAnnualPolicyDoc,
  type DriverExtraDocs,
} from './troppiAssistantLogic';
import type {
  PersistedVehicleHistory,
  PersistedVehicleIntelligence,
} from './cloudPersistenceLogic';

export type PicoYPlacaDayEvaluation = ReturnType<typeof evaluatePicoYPlacaForDate>;
export type ExtraDocEval = ReturnType<typeof evaluateAnnualPolicyDoc>;

export function normalizeVehiclePlateKey(plate: string | null | undefined): string {
  return String(plate ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

export interface IsolatedAllRiskResolution {
  hasPolicy: boolean;
  expiryDate: string | null;
  insurer: string;
  policyNumber: string;
  assistancePhone: string;
  eval: ExtraDocEval;
  source: 'vehicle_insurance_store' | 'legacy_single_vehicle_fallback' | 'none';
}

export interface IsolatedFinesResolution {
  verified: boolean;
  pendingCount: number;
  pendingAmountCop: number;
  source: 'fines_store' | 'vehicle_profile';
}

export interface IsolatedCommercialValuationResolution {
  marketValueCop: number | null;
  fasecoldaCode: string | null;
  source: 'vehicle_history' | 'vehicle_authorized_info' | 'none';
}

export interface IsolatedVehicleHistoryResolution {
  histories: PersistedVehicleHistory[];
  intelligence: PersistedVehicleIntelligence | null;
  lookupCount: number;
  lastLookupAt: string | null;
}

export interface IsolatedActiveVehicleSnapshot {
  vehicleId: string;
  plate: string;
  vehicleType: 'carro' | 'moto';
  brand: string;
  line: string;
  model: string;
  year: string;
  color: string;
  bodywork: string;
  fuelType: string;
  displacementCc: string;
  picoYPlaca: PicoYPlacaDayEvaluation;
  soat: ObligationEvaluation;
  soatExpiryDate: string | null;
  rtm: ObligationEvaluation;
  rtmExpiryDate: string | null;
  allRisk: IsolatedAllRiskResolution;
  fines: IsolatedFinesResolution;
  taxes: {
    year: number;
    status: GarageVehicleRecord['meta']['taxes']['status'];
    dueDate: string | null;
    amountCop: number | null;
  };
  commercialValuation: IsolatedCommercialValuationResolution;
  history: IsolatedVehicleHistoryResolution;
  maintenance: {
    odometerKm: number | null;
    oilLastChangeKm: number | null;
    oilIntervalKm: number;
    historyCount: number;
    expensesCount: number;
    remindersCount: number;
  };
}

/**
 * Resolves which vehicle should be active on app load or sign-in:
 * 1. `preferences.lastSelectedVehicleId` if it matches a registered vehicle in the account
 * 2. `profileActiveVehicleId` if it matches a registered vehicle
 * 3. `currentActiveVehicleId` if valid
 * 4. `vehicles[0].id` (or null when garage is empty)
 */
export function resolveInitialActiveVehicleId(params: {
  vehicles: GarageVehicleRecord[];
  preferences?: Partial<UserPreferences> | null;
  profileActiveVehicleId?: string | null;
  currentActiveVehicleId?: string | null;
}): string | null {
  const { vehicles, preferences, profileActiveVehicleId, currentActiveVehicleId } = params;
  if (!vehicles.length) return null;

  const validIds = new Set(vehicles.map((v) => v.id));
  const candidates = [
    preferences?.lastSelectedVehicleId,
    profileActiveVehicleId,
    currentActiveVehicleId,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim() && validIds.has(candidate.trim())) {
      return candidate.trim();
    }
  }
  return vehicles[0].id;
}

/**
 * Returns a UserPreferences object with `lastSelectedVehicleId` updated immutably.
 */
export function buildPreferencesWithSelectedVehicle(
  preferences: UserPreferences,
  vehicleId: string | null
): UserPreferences {
  const cleanId = vehicleId?.trim() || undefined;
  if ((preferences.lastSelectedVehicleId ?? undefined) === cleanId) {
    return preferences;
  }
  return {
    ...preferences,
    lastSelectedVehicleId: cleanId,
  };
}

/**
 * Detects whether a garage state transition ONLY changed `activeVehicleId`
 * (without adding, removing, or modifying any vehicle data).
 * Allows Troppa to persist the switch via a single lightweight preference write
 * instead of rewriting every vehicle document or calling external APIs.
 */
export function isOnlyActiveVehicleSelectionChange(
  prev: VirtualGarageState,
  next: VirtualGarageState
): boolean {
  if (prev.activeVehicleId === next.activeVehicleId) return false;
  if (prev.vehicles.length !== next.vehicles.length) return false;
  for (let i = 0; i < prev.vehicles.length; i += 1) {
    const a = prev.vehicles[i];
    const b = next.vehicles[i];
    if (a.id !== b.id) return false;
    if (a === b) continue;
    if (
      a.updatedAt !== b.updatedAt ||
      a.plate !== b.plate ||
      a.profile !== b.profile ||
      a.meta !== b.meta
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Builds a collision-free cache key for a vehicle's resolved side profile image URL
 * so switching vehicles never flashes or leaks another vehicle's photo or render.
 */
export function buildVehicleHeroCacheKey(
  vehicle: Pick<GarageVehicleRecord, 'id' | 'plate' | 'meta'>,
  renderKey?: string | null
): string {
  const normPlate = normalizeVehiclePlateKey(vehicle.plate);
  const pathPart = (vehicle.meta.sideImageStoragePath || '').trim();
  const sourcePart = (vehicle.meta.sideImageSource || '').trim();
  const urlPart = (vehicle.meta.sideImageUrl || '').trim().slice(0, 64);
  const keyPart = (renderKey || '').trim();
  return `${vehicle.id}::${normPlate}::${pathPart || 'no-path'}::${sourcePart || 'none'}::${urlPart || 'no-url'}::${keyPart}`;
}

function pickMostRecentIsoDate(a?: string | null, b?: string | null): string | null {
  const cleanA =
    typeof a === 'string' && /^\d{4}-\d{2}-\d{2}/.test(a.trim()) ? a.trim().slice(0, 10) : null;
  const cleanB =
    typeof b === 'string' && /^\d{4}-\d{2}-\d{2}/.test(b.trim()) ? b.trim().slice(0, 10) : null;
  if (cleanA && cleanB) {
    return cleanB > cleanA ? cleanB : cleanA;
  }
  return cleanB ?? cleanA;
}

/**
 * Reconciles SOAT expiry strictly for `vehicle` using ONLY `insuranceStore.byPlate[plate]`.
 */
export function resolveIsolatedVehicleSoatExpiry(
  vehicle: GarageVehicleRecord,
  insuranceStore?: InsuranceStoreState | null
): string | null {
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const storeSoatExpiry = plate ? insuranceStore?.byPlate?.[plate]?.soat?.expiryDate ?? null : null;
  return pickMostRecentIsoDate(vehicle.profile.documents.soatExpiryDate, storeSoatExpiry);
}

/**
 * Reconciles Revisión Tecnomecánica expiry strictly for `vehicle` using ONLY `rtmStore.byPlate[plate]`.
 */
export function resolveIsolatedVehicleRtmExpiry(
  vehicle: GarageVehicleRecord,
  rtmStore?: RtmPeritajeStoreState | null
): string | null {
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const plateRtm = plate ? rtmStore?.byPlate?.[plate] : undefined;
  let latestStoreExpiry: string | null = plateRtm?.rtm?.expiryDate ?? null;
  for (const item of plateRtm?.inspectionHistory ?? []) {
    if (item.result === 'aprobada' && item.expiryDate) {
      latestStoreExpiry = pickMostRecentIsoDate(latestStoreExpiry, item.expiryDate);
    }
  }
  return pickMostRecentIsoDate(vehicle.profile.documents.rtmExpiryDate, latestStoreExpiry);
}

/**
 * Evaluates all obligations (SOAT, RTM, Multas, Impuestos, Mantenimiento) strictly for `vehicle`,
 * reconciled with its own plate-matched cloud/local stores (never mixing another plate).
 */
export function evaluateIsolatedVehicleObligations(params: {
  vehicle: GarageVehicleRecord;
  insuranceStore?: InsuranceStoreState | null;
  rtmStore?: RtmPeritajeStoreState | null;
  referenceDate?: Date;
}) {
  const { vehicle, insuranceStore, rtmStore, referenceDate } = params;
  const soatExpiryDate = resolveIsolatedVehicleSoatExpiry(vehicle, insuranceStore);
  const rtmExpiryDate = resolveIsolatedVehicleRtmExpiry(vehicle, rtmStore);

  const reconciledVehicle: GarageVehicleRecord =
    soatExpiryDate === vehicle.profile.documents.soatExpiryDate &&
    rtmExpiryDate === vehicle.profile.documents.rtmExpiryDate
      ? vehicle
      : {
          ...vehicle,
          profile: {
            ...vehicle.profile,
            documents: {
              ...vehicle.profile.documents,
              soatExpiryDate,
              rtmExpiryDate,
            },
          },
        };

  return {
    evaluation: evaluateVehicleObligations(reconciledVehicle, referenceDate),
    soatExpiryDate,
    rtmExpiryDate,
  };
}

/**
 * Resolves Multas y comparendos strictly for `vehicle` by reading ONLY
 * `finesStore.byPlate[plate]` (falling back to the vehicle's own `meta.fines`).
 */
export function resolveIsolatedVehicleFines(
  vehicle: GarageVehicleRecord,
  finesStore?: FinesStoreState | null
): IsolatedFinesResolution {
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const plateState = plate ? finesStore?.byPlate?.[plate] : undefined;

  if (
    plateState &&
    (plateState.items.length > 0 ||
      plateState.consultationStatus === 'verified' ||
      Boolean(plateState.lastConsultedAt))
  ) {
    const pendingItems = plateState.items.filter(
      (item) => item.status !== 'pagado' && item.status !== 'anulado'
    );
    const pendingAmountCop = pendingItems.reduce(
      (sum, item) => sum + (Number(item.pendingAmountCop) || 0),
      0
    );
    return {
      verified: true,
      pendingCount: pendingItems.length,
      pendingAmountCop,
      source: 'fines_store',
    };
  }

  const finesMeta = vehicle.meta.fines;
  const pendingItems = finesMeta.items.filter((item) => item.status !== 'pagado');
  const pendingAmountCop = pendingItems.reduce(
    (sum, item) => sum + (Number(item.amountCop) || 0),
    0
  );
  const verified = Boolean(
    finesMeta.consultationStatus === 'verified' || finesMeta.lastCheckedAt
  );

  return {
    verified,
    pendingCount: pendingItems.length,
    pendingAmountCop,
    source: 'vehicle_profile',
  };
}

/**
 * Resolves Seguro Todo Riesgo STRICTLY for `vehicle.plate` so switching between
 * automobiles and motorcycles NEVER leaks one vehicle's policy onto another.
 *
 * Legacy fallback to `driverDocs.allRiskExpiryDate` is ONLY allowed when the account
 * has at most 1 vehicle (`totalVehiclesCount <= 1`) AND no per-vehicle policy exists yet.
 */
export function resolveIsolatedVehicleAllRiskPolicy(params: {
  vehicle: GarageVehicleRecord;
  insuranceStore?: InsuranceStoreState | null;
  legacyDriverDocs?: DriverExtraDocs | null;
  totalVehiclesCount: number;
  referenceDate?: Date;
}): IsolatedAllRiskResolution {
  const {
    vehicle,
    insuranceStore,
    legacyDriverDocs,
    totalVehiclesCount,
    referenceDate,
  } = params;
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const policies: TodoRiesgoPolicyRecord[] = plate
    ? insuranceStore?.byPlate?.[plate]?.todoRiesgoPolicies ?? []
    : [];

  if (policies.length > 0) {
    const sorted = [...policies].sort((a, b) =>
      String(b.expiryDate || '').localeCompare(String(a.expiryDate || ''))
    );
    const primary = sorted[0];
    const expiryDate = primary.expiryDate?.trim() || null;
    return {
      hasPolicy: Boolean(expiryDate),
      expiryDate,
      insurer: primary.insurer?.trim() || '',
      policyNumber: primary.policyNumber?.trim() || '',
      assistancePhone: primary.assistancePhone?.trim() || '',
      eval: evaluateAnnualPolicyDoc(expiryDate, 'Sin configurar.', referenceDate),
      source: 'vehicle_insurance_store',
    };
  }

  // Strictly prevent legacy global fallback from leaking across multiple vehicles
  if (totalVehiclesCount <= 1 && legacyDriverDocs?.allRiskExpiryDate) {
    const expiryDate = legacyDriverDocs.allRiskExpiryDate.trim() || null;
    return {
      hasPolicy: Boolean(expiryDate),
      expiryDate,
      insurer: legacyDriverDocs.allRiskInsurer?.trim() || '',
      policyNumber: legacyDriverDocs.allRiskPolicyNumber?.trim() || '',
      assistancePhone: legacyDriverDocs.allRiskPhone?.trim() || '',
      eval: evaluateAnnualPolicyDoc(expiryDate, 'Sin configurar.', referenceDate),
      source: 'legacy_single_vehicle_fallback',
    };
  }

  return {
    hasPolicy: false,
    expiryDate: null,
    insurer: '',
    policyNumber: '',
    assistancePhone: '',
    eval: evaluateAnnualPolicyDoc(null, 'Sin configurar.', referenceDate),
    source: 'none',
  };
}

/**
 * Updates or removes the primary Todo Riesgo policy strictly for `plate` inside `InsuranceStoreState`,
 * leaving every other vehicle's policies completely untouched.
 */
export function upsertVehicleAllRiskPolicyInStore(params: {
  store: InsuranceStoreState;
  plate: string;
  expiryDate: string | null;
  insurer: string;
  policyNumber?: string;
  assistancePhone?: string;
}): InsuranceStoreState {
  const { store, plate, expiryDate, insurer, policyNumber = '', assistancePhone = '' } = params;
  const normPlate = normalizeVehiclePlateKey(plate);
  if (!normPlate) return store;

  const existingPlateState =
    store.byPlate[normPlate] ?? createDefaultVehicleInsuranceState(normPlate);

  const cleanExpiry = expiryDate?.trim() || null;
  const cleanInsurer = insurer.trim() || 'Aseguradora';

  if (!cleanExpiry) {
    return {
      ...store,
      byPlate: {
        ...store.byPlate,
        [normPlate]: {
          ...existingPlateState,
          todoRiesgoPolicies: [],
        },
      },
    };
  }

  const existingPrimary = existingPlateState.todoRiesgoPolicies[0];
  const updatedPrimary: TodoRiesgoPolicyRecord = existingPrimary
    ? {
        ...existingPrimary,
        insurer: cleanInsurer,
        policyNumber: policyNumber.trim(),
        expiryDate: cleanExpiry,
        assistancePhone: assistancePhone.trim(),
      }
    : {
        id: `tr_${normPlate.toLowerCase()}_primary`,
        insurer: cleanInsurer,
        policyNumber: policyNumber.trim(),
        coverageType: 'todo_riesgo',
        issueDate: null,
        expiryDate: cleanExpiry,
        alertDaysBefore: 30,
        deductibleNote: '',
        assistancePhone: assistancePhone.trim(),
        documentId: null,
      };

  const rest = existingPlateState.todoRiesgoPolicies.slice(1);
  return {
    ...store,
    byPlate: {
      ...store.byPlate,
      [normPlate]: {
        ...existingPlateState,
        todoRiesgoPolicies: [updatedPrimary, ...rest],
      },
    },
  };
}

/**
 * Resolves Avalúo comercial (Fasecolda) strictly for `vehicle`.
 */
export function resolveIsolatedVehicleCommercialValuation(
  vehicle: GarageVehicleRecord,
  vehicleHistories?: PersistedVehicleHistory[] | null
): IsolatedCommercialValuationResolution {
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const matchingHistories = (vehicleHistories ?? [])
    .filter(
      (h) =>
        (h.vehicleId && h.vehicleId === vehicle.id) ||
        (plate && normalizeVehiclePlateKey(h.plate) === plate)
    )
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const latestWithValuation = matchingHistories.find((h) => Number(h.marketValueCop) > 0);
  if (latestWithValuation) {
    return {
      marketValueCop: latestWithValuation.marketValueCop,
      fasecoldaCode: vehicle.meta.authorizedTechnicalInfo?.codigoFasecolda?.trim() || null,
      source: 'vehicle_history',
    };
  }

  const authVal = vehicle.meta.authorizedTechnicalInfo?.valorComercialFasecolda;
  if (typeof authVal === 'number' && Number.isFinite(authVal) && authVal > 0) {
    return {
      marketValueCop: authVal,
      fasecoldaCode: vehicle.meta.authorizedTechnicalInfo?.codigoFasecolda?.trim() || null,
      source: 'vehicle_authorized_info',
    };
  }

  return {
    marketValueCop: null,
    fasecoldaCode: vehicle.meta.authorizedTechnicalInfo?.codigoFasecolda?.trim() || null,
    source: 'none',
  };
}

/**
 * Resolves Historial vehicular (authorized lookups & unified VehicleIntelligence) strictly for `vehicle`.
 */
export function resolveIsolatedVehicleHistoryRecords(
  vehicle: GarageVehicleRecord,
  vehicleHistories?: PersistedVehicleHistory[] | null,
  vehicleIntelligence?: PersistedVehicleIntelligence[] | null
): IsolatedVehicleHistoryResolution {
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const histories = (vehicleHistories ?? [])
    .filter(
      (h) =>
        (h.vehicleId && h.vehicleId === vehicle.id) ||
        (plate && normalizeVehiclePlateKey(h.plate) === plate)
    )
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const intelligence =
    (vehicleIntelligence ?? []).find(
      (item) =>
        (item.vehicleId && item.vehicleId === vehicle.id) ||
        (plate && normalizeVehiclePlateKey(item.plate) === plate)
    ) ?? null;

  const lookupCount = Math.max(histories.length, vehicle.meta.lookupHistory?.length ?? 0);
  const lastLookupAt =
    histories[0]?.createdAt ??
    vehicle.meta.lookupHistory?.[0]?.consultedAt ??
    intelligence?.consultedAt ??
    null;

  return {
    histories,
    intelligence,
    lookupCount,
    lastLookupAt,
  };
}

/**
 * Builds a complete, strictly isolated snapshot of all 12 data domains for the selected vehicle.
 */
export function buildIsolatedActiveVehicleSnapshot(params: {
  vehicle: GarageVehicleRecord;
  totalVehiclesCount: number;
  insuranceStore?: InsuranceStoreState | null;
  rtmStore?: RtmPeritajeStoreState | null;
  finesStore?: FinesStoreState | null;
  legacyDriverDocs?: DriverExtraDocs | null;
  vehicleHistories?: PersistedVehicleHistory[] | null;
  vehicleIntelligence?: PersistedVehicleIntelligence[] | null;
  referenceDate?: Date;
}): IsolatedActiveVehicleSnapshot {
  const {
    vehicle,
    totalVehiclesCount,
    insuranceStore,
    rtmStore,
    finesStore,
    legacyDriverDocs,
    vehicleHistories,
    vehicleIntelligence,
    referenceDate = new Date(),
  } = params;

  const v = vehicle.profile.vehicle;
  const { evaluation, soatExpiryDate, rtmExpiryDate } = evaluateIsolatedVehicleObligations({
    vehicle,
    insuranceStore,
    rtmStore,
    referenceDate,
  });

  return {
    vehicleId: vehicle.id,
    plate: normalizeVehiclePlateKey(vehicle.plate),
    vehicleType: v.type,
    brand: v.brand || '',
    line: vehicle.meta.line || '',
    model: v.model || '',
    year: v.year || '',
    color: vehicle.meta.color || '',
    bodywork: vehicle.meta.bodywork || '',
    fuelType: vehicle.meta.fuelType || '',
    displacementCc: v.displacementCc || '',
    picoYPlaca: evaluatePicoYPlacaForDate({
      plate: vehicle.plate,
      vehicleType: v.type,
      powertrain: vehicle.meta.powertrain ?? 'combustion',
      cityCode: vehicle.meta.city,
      date: referenceDate,
    }),
    soat: evaluation.soat,
    soatExpiryDate,
    rtm: evaluation.rtm,
    rtmExpiryDate,
    allRisk: resolveIsolatedVehicleAllRiskPolicy({
      vehicle,
      insuranceStore,
      legacyDriverDocs,
      totalVehiclesCount,
      referenceDate,
    }),
    fines: resolveIsolatedVehicleFines(vehicle, finesStore),
    taxes: {
      year: vehicle.meta.taxes.year,
      status: vehicle.meta.taxes.status,
      dueDate: vehicle.meta.taxes.dueDate,
      amountCop: vehicle.meta.taxes.amountCop,
    },
    commercialValuation: resolveIsolatedVehicleCommercialValuation(vehicle, vehicleHistories),
    history: resolveIsolatedVehicleHistoryRecords(
      vehicle,
      vehicleHistories,
      vehicleIntelligence
    ),
    maintenance: {
      odometerKm: vehicle.profile.odometer.currentKm,
      oilLastChangeKm: vehicle.profile.oilReminder.lastChangeKm,
      oilIntervalKm: vehicle.profile.oilReminder.intervalKm,
      historyCount: vehicle.profile.maintenanceHistory.length,
      expensesCount: vehicle.profile.expenses.length,
      remindersCount: vehicle.meta.maintenanceReminders.length,
    },
  };
}
