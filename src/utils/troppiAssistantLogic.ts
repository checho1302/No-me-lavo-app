import {
  evaluateMaintenanceReminderItem,
  type GarageVehicleRecord,
  type ObligationEvaluation,
} from './garageLogic.ts';
import { evaluatePicoYPlacaForDate } from './picoYPlacaLogic.ts';
import {
  evaluateOilChangeStatus,
  formatCop,
  formatKm,
  formatShortDisplayDate,
} from './vehicleLogic.ts';
import type { InsuranceStoreState } from './insuranceLogic.ts';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic.ts';
import type { FinesStoreState } from './finesLogic.ts';
import type {
  PersistedVehicleHistory,
  PersistedVehicleIntelligence,
} from './cloudPersistenceLogic.ts';
import type {
  PremiumHistorySection,
  PremiumHistorySectionId,
  PremiumVehicleHistoryReport,
} from './premiumVehicleHistoryLogic.ts';

export type PicoYPlacaEvalResult = ReturnType<typeof evaluatePicoYPlacaForDate>;

export const TROPPA_DRIVER_DOCS_STORAGE_KEY = 'troppa_driver_docs_v1';

export interface DriverExtraDocs {
  driverLicenseExpiryDate: string | null; // YYYY-MM-DD
  driverLicenseCategory: string; // e.g. A2, B1, C1
  allRiskExpiryDate: string | null; // YYYY-MM-DD
  allRiskInsurer: string;
  allRiskPolicyNumber?: string;
  allRiskPhone?: string;
}

export const DEFAULT_DRIVER_EXTRA_DOCS: DriverExtraDocs = {
  driverLicenseExpiryDate: null,
  driverLicenseCategory: 'A2 / B1',
  allRiskExpiryDate: null,
  allRiskInsurer: '',
  allRiskPolicyNumber: '',
  allRiskPhone: '',
};

export function loadDriverExtraDocs(): DriverExtraDocs {
  try {
    const raw = localStorage.getItem(TROPPA_DRIVER_DOCS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DRIVER_EXTRA_DOCS };
    const parsed = JSON.parse(raw) as Partial<DriverExtraDocs>;
    return {
      driverLicenseExpiryDate:
        typeof parsed.driverLicenseExpiryDate === 'string' && parsed.driverLicenseExpiryDate.trim()
          ? parsed.driverLicenseExpiryDate.trim().slice(0, 10)
          : null,
      driverLicenseCategory:
        typeof parsed.driverLicenseCategory === 'string' && parsed.driverLicenseCategory.trim()
          ? parsed.driverLicenseCategory.trim().slice(0, 24)
          : DEFAULT_DRIVER_EXTRA_DOCS.driverLicenseCategory,
      allRiskExpiryDate:
        typeof parsed.allRiskExpiryDate === 'string' && parsed.allRiskExpiryDate.trim()
          ? parsed.allRiskExpiryDate.trim().slice(0, 10)
          : null,
      allRiskInsurer:
        typeof parsed.allRiskInsurer === 'string' ? parsed.allRiskInsurer.trim().slice(0, 60) : '',
      allRiskPolicyNumber:
        typeof parsed.allRiskPolicyNumber === 'string'
          ? parsed.allRiskPolicyNumber.trim().slice(0, 40)
          : '',
      allRiskPhone:
        typeof parsed.allRiskPhone === 'string' ? parsed.allRiskPhone.trim().slice(0, 24) : '',
    };
  } catch {
    return { ...DEFAULT_DRIVER_EXTRA_DOCS };
  }
}

export function saveDriverExtraDocs(docs: DriverExtraDocs): void {
  try {
    localStorage.setItem(TROPPA_DRIVER_DOCS_STORAGE_KEY, JSON.stringify(docs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function extractGreetingFirstName(
  displayName?: string | null,
  email?: string | null
): string {
  const cleanedName = (displayName ?? '').trim();
  if (cleanedName.length > 0) {
    const first = cleanedName.split(/\s+/)[0]?.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, '');
    if (first && first.length >= 2) {
      return first.charAt(0).toUpperCase() + first.slice(1);
    }
  }
  const emailPrefix = (email ?? '').split('@')[0]?.trim() ?? '';
  if (emailPrefix.length > 0) {
    const token = emailPrefix.split(/[._-]+/)[0]?.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, '');
    if (token && token.length >= 2) {
      return token.charAt(0).toUpperCase() + token.slice(1);
    }
  }
  return 'Conductor';
}

export function computeDaysUntilIsoDate(
  isoDate: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  const refUtc = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );
  if (!Number.isFinite(targetUtc) || !Number.isFinite(refUtc)) return null;
  return Math.round((targetUtc - refUtc) / 86_400_000);
}

/**
 * Computes how many of the 10 circular segments should be filled in lime
 * based on remaining validity vs expected full cycle length.
 */
export function computeSegmentedRingFilledCount(
  daysRemaining: number | null,
  cycleDays: number,
  totalSegments = 10
): number {
  if (daysRemaining === null || !Number.isFinite(daysRemaining)) {
    return 0;
  }
  if (daysRemaining <= 0) {
    return 1;
  }
  const safeCycle = Math.max(1, cycleDays);
  const ratio = Math.min(1, Math.max(0, daysRemaining / safeCycle));
  return Math.max(1, Math.min(totalSegments, Math.round(ratio * totalSegments)));
}

export interface EvaluatedExtraDoc {
  daysRemaining: number | null;
  subtitle: string;
  filledSegments: number;
  status: 'unconfigured' | 'active' | 'expiring' | 'expired';
}

export function evaluateLicenseDoc(
  expiryDate: string | null,
  referenceDate: Date = new Date()
): EvaluatedExtraDoc {
  const days = computeDaysUntilIsoDate(expiryDate, referenceDate);
  if (days === null) {
    return {
      daysRemaining: null,
      subtitle: 'Registrar vigencia',
      filledSegments: 0,
      status: 'unconfigured',
    };
  }
  if (days < 0) {
    return {
      daysRemaining: days,
      subtitle: `Vencida hace ${Math.abs(days)} días.`,
      filledSegments: 1,
      status: 'expired',
    };
  }
  if (days <= 30) {
    return {
      daysRemaining: days,
      subtitle: days === 0 ? 'Vence hoy.' : `Por vencer · ${days} días.`,
      filledSegments: computeSegmentedRingFilledCount(days, 365 * 5),
      status: 'expiring',
    };
  }
  if (days >= 365) {
    const years = Math.max(1, Math.round(days / 365));
    return {
      daysRemaining: days,
      subtitle: `Vigente · ${years} ${years === 1 ? 'año' : 'años'}.`,
      filledSegments: computeSegmentedRingFilledCount(days, 365 * 10),
      status: 'active',
    };
  }
  return {
    daysRemaining: days,
    subtitle: `Vigente · ${days} días.`,
    filledSegments: computeSegmentedRingFilledCount(days, 365 * 5),
    status: 'active',
  };
}

export function evaluateAnnualPolicyDoc(
  expiryDate: string | null,
  emptyLabel: string,
  referenceDate: Date = new Date()
): EvaluatedExtraDoc {
  const days = computeDaysUntilIsoDate(expiryDate, referenceDate);
  if (days === null) {
    return {
      daysRemaining: null,
      subtitle: emptyLabel,
      filledSegments: 0,
      status: 'unconfigured',
    };
  }
  if (days < 0) {
    return {
      daysRemaining: days,
      subtitle: `Vencido hace ${Math.abs(days)} días.`,
      filledSegments: 1,
      status: 'expired',
    };
  }
  if (days === 0) {
    return {
      daysRemaining: 0,
      subtitle: 'Vence hoy.',
      filledSegments: 1,
      status: 'expiring',
    };
  }
  return {
    daysRemaining: days,
    subtitle: `Vigente · ${days} ${days === 1 ? 'día' : 'días'}.`,
    filledSegments: computeSegmentedRingFilledCount(days, 365),
    status: days <= 30 ? 'expiring' : 'active',
  };
}

export type TroppiActionId =
  | 'open_map'
  | 'open_garage_pico'
  | 'open_garage_soat'
  | 'open_garage_rtm'
  | 'open_garage_fines'
  | 'open_garage_lookup'
  | 'open_garage_taxes'
  | 'open_garage_maintenance'
  | 'open_garage_tires'
  | 'open_full_verification'
  | 'open_services_talleres'
  | 'open_services_gruas'
  | 'open_sos'
  | 'open_driver_docs'
  | 'open_all_risk';

export interface TroppiReply {
  answer: string;
  actionLabel?: string;
  actionId?: TroppiActionId;
}

export interface TroppiAssistantContext {
  activeVehicle: GarageVehicleRecord | null;
  soatEval: ObligationEvaluation | null;
  rtmEval: ObligationEvaluation | null;
  picoToday: PicoYPlacaEvalResult | null;
  driverDocs: DriverExtraDocs;
  locationLabel: string;
  weatherSummaryLine: string;
  weatherTempLabel: string | null;
  /** Optional saved vehicles to support referencing another vehicle by plate without mixing data */
  savedVehicles?: GarageVehicleRecord[];
  /** Optional persisted cloud/local stores for zero-cost real-data reasoning */
  insuranceStore?: InsuranceStoreState | null;
  rtmStore?: RtmPeritajeStoreState | null;
  finesStore?: FinesStoreState | null;
  vehicleHistories?: PersistedVehicleHistory[] | null;
  vehicleIntelligence?: PersistedVehicleIntelligence[] | null;
  premiumHistories?: PremiumVehicleHistoryReport[] | null;
  referenceDate?: Date;
}

// ============================================================================
// ISOLATED VEHICLE INTELLIGENCE HELPERS (ZERO PAID API CALLS, ZERO FABRICATION)
// ============================================================================

function normalizePlate(raw: string | null | undefined): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

function normalizeIsoDateOnly(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const iso = match[1];
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return null;
  }
  return iso;
}

function pickFresherIsoDate(a?: string | null, b?: string | null): string | null {
  const cleanA = normalizeIsoDateOnly(a);
  const cleanB = normalizeIsoDateOnly(b);
  if (cleanA && cleanB) return cleanB > cleanA ? cleanB : cleanA;
  return cleanB ?? cleanA;
}

function extractIsoDateFromText(text: string | null | undefined): string | null {
  if (!text) return null;
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) return normalizeIsoDateOnly(isoMatch[1]);
  const slashMatch = text.match(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/);
  if (slashMatch) {
    return normalizeIsoDateOnly(`${slashMatch[3]}-${slashMatch[2]}-${slashMatch[1]}`);
  }
  return null;
}

function extractCopAmountFromText(text: string | null | undefined): number | null {
  if (!text) return null;
  const match = text.match(/\$\s*([0-9]{1,3}(?:[.,][0-9]{3})+)/);
  if (!match) return null;
  const numeric = Number(match[1].replace(/[.,]/g, ''));
  return Number.isFinite(numeric) && numeric >= 10_000 ? numeric : null;
}

function isSnapshotExpired(expiresAt: string | null | undefined, nowMs: number): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return false;
  return parsed <= nowMs;
}

function formatDateBadge(iso: string | null | undefined): string {
  const clean = normalizeIsoDateOnly(iso);
  return clean ? formatShortDisplayDate(clean) : '';
}

function formatVehicleTitle(vehicle: GarageVehicleRecord): string {
  const parts = [
    vehicle.profile.vehicle.brand,
    vehicle.meta.line || vehicle.profile.vehicle.model,
    vehicle.profile.vehicle.year,
  ]
    .map((p) => String(p ?? '').trim())
    .filter(Boolean);
  return parts.length > 0 ? `${vehicle.plate} (${parts.join(' ')})` : vehicle.plate;
}

function formatRemainingDaysPhrase(days: number): string {
  if (days < 0) {
    const overdue = Math.abs(days);
    return `vencido hace ${overdue} ${overdue === 1 ? 'día' : 'días'}`;
  }
  if (days === 0) return 'vence hoy';
  return `vigente · faltan ${days} ${days === 1 ? 'día' : 'días'}`;
}

/**
 * Formats Troppi responses with a clean separation between verified facts,
 * unavailable/unverified information, and actionable recommendations.
 */
function formatStructuredTroppiAnswer(params: {
  intro?: string;
  verified?: string[];
  unavailable?: string[];
  recommendation?: string;
}): string {
  const lines: string[] = [];
  if (params.intro) {
    lines.push(params.intro.trim());
  }
  const verifiedItems = (params.verified ?? []).map((s) => s.trim()).filter(Boolean);
  if (verifiedItems.length > 0) {
    lines.push(`Hechos verificados: ${verifiedItems.join(' ')}`);
  }
  const unavailableItems = (params.unavailable ?? []).map((s) => s.trim()).filter(Boolean);
  if (unavailableItems.length > 0) {
    lines.push(`Información no disponible: ${unavailableItems.join(' ')}`);
  }
  if (params.recommendation?.trim()) {
    lines.push(`Recomendación: ${params.recommendation.trim()}`);
  }
  return lines.join('\n');
}

interface ResolvedVehicleTarget {
  vehicle: GarageVehicleRecord | null;
  mentionedUnknownPlate: string | null;
  isActiveVehicle: boolean;
}

/**
 * Detects whether the user explicitly mentioned a Colombian plate in their question.
 * If it matches one of `savedVehicles`, targets that saved vehicle without mixing data.
 * Otherwise defaults to `ctx.activeVehicle`.
 */
function resolveTargetVehicle(rawQuery: string, ctx: TroppiAssistantContext): ResolvedVehicleTarget {
  const allSaved = ctx.savedVehicles?.length
    ? ctx.savedVehicles
    : ctx.activeVehicle
      ? [ctx.activeVehicle]
      : [];

  // Match standard Colombian car (AAA123) or moto (AAA12A / AAA12) plate tokens
  const upperQuery = rawQuery.toUpperCase();
  const plateMatches = upperQuery.match(/\b[A-Z]{3}[-\s]?[0-9]{2}[A-Z0-9]\b/g) ?? [];

  for (const rawToken of plateMatches) {
    const clean = normalizePlate(rawToken);
    if (!/^[A-Z]{3}[0-9]{2}[A-Z0-9]$/.test(clean)) continue;
    const match = allSaved.find((v) => normalizePlate(v.plate) === clean);
    if (match) {
      return {
        vehicle: match,
        mentionedUnknownPlate: null,
        isActiveVehicle: Boolean(ctx.activeVehicle && match.id === ctx.activeVehicle.id),
      };
    }
    return {
      vehicle: null,
      mentionedUnknownPlate: clean,
      isActiveVehicle: false,
    };
  }

  return {
    vehicle: ctx.activeVehicle,
    mentionedUnknownPlate: null,
    isActiveVehicle: true,
  };
}

interface IsolatedTroppiVehicleBundle {
  vehicle: GarageVehicleRecord;
  title: string;
  plate: string;
  refDate: Date;
  premiumReport: PremiumVehicleHistoryReport | null;
  intelligence: PersistedVehicleIntelligence | null;
  latestHistory: PersistedVehicleHistory | null;
  soatExpiryDate: string | null;
  soatDaysRemaining: number | null;
  soatInsurer: string;
  soatSourceLabel: string;
  soatCheckedAt: string | null;
  rtmExpiryDate: string | null;
  rtmDaysRemaining: number | null;
  rtmCdaName: string;
  rtmSourceLabel: string;
  rtmCheckedAt: string | null;
  allRiskExpiryDate: string | null;
  allRiskInsurer: string;
  allRiskDaysRemaining: number | null;
  finesVerified: boolean;
  finesPendingCount: number;
  finesPendingAmountCop: number;
  finesSourceLabel: string;
  finesCheckedAt: string | null;
  commercialValueCop: number | null;
  fasecoldaCode: string | null;
  valuationSourceLabel: string | null;
  valuationCheckedAt: string | null;
  picoToday: PicoYPlacaEvalResult;
}

function getPremiumSection(
  report: PremiumVehicleHistoryReport | null,
  id: PremiumHistorySectionId
): PremiumHistorySection | null {
  if (!report) return null;
  return report.sections.find((s) => s.id === id) ?? null;
}

function buildIsolatedVehicleBundle(
  vehicle: GarageVehicleRecord,
  isActiveVehicle: boolean,
  ctx: TroppiAssistantContext
): IsolatedTroppiVehicleBundle {
  const refDate = ctx.referenceDate ?? new Date();
  const nowMs = refDate.getTime();
  const plate = normalizePlate(vehicle.plate);

  // Match authorized PremiumVehicleHistoryReport strictly for this vehicle (ignoring expired snapshots)
  const premiumReport =
    (ctx.premiumHistories ?? [])
      .filter(
        (r) =>
          r.isAuthorizedConsultation &&
          !isSnapshotExpired(r.expiresAt, nowMs) &&
          ((r.vehicleId && r.vehicleId === vehicle.id) ||
            (plate && normalizePlate(r.plate) === plate))
      )
      .sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt))[0] ?? null;

  // Match PersistedVehicleIntelligence snapshot strictly for this vehicle
  const intelligence =
    (ctx.vehicleIntelligence ?? [])
      .filter(
        (item) =>
          !isSnapshotExpired(item.expiresAt, nowMs) &&
          ((item.vehicleId && item.vehicleId === vehicle.id) ||
            (plate && normalizePlate(item.plate) === plate))
      )
      .sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt))[0] ?? null;

  // Match PersistedVehicleHistory strictly for this vehicle
  const latestHistory =
    (ctx.vehicleHistories ?? [])
      .filter(
        (h) =>
          !isSnapshotExpired(h.expiresAt, nowMs) &&
          ((h.vehicleId && h.vehicleId === vehicle.id) ||
            (plate && normalizePlate(h.plate) === plate))
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;

  // 1. Reconciled SOAT
  const plateIns = plate ? ctx.insuranceStore?.byPlate?.[plate] : undefined;
  const premiumSoat = getPremiumSection(premiumReport, 'historial_soat');
  const premiumSoatExpiry =
    premiumSoat && (premiumSoat.status === 'verified' || premiumSoat.status === 'stale')
      ? extractIsoDateFromText(
          premiumSoat.fields.find((f) => /vigencia|vence|vencimiento|fin/i.test(f.label))?.value ??
            premiumSoat.records[0]?.date ??
            premiumSoat.summaryText
        )
      : null;
  const soatExpiryDate = pickFresherIsoDate(
    pickFresherIsoDate(vehicle.profile.documents.soatExpiryDate, plateIns?.soat?.expiryDate),
    premiumSoatExpiry
  );
  const soatDaysRemaining =
    soatExpiryDate !== null
      ? computeDaysUntilIsoDate(soatExpiryDate, refDate)
      : isActiveVehicle && typeof ctx.soatEval?.daysRemaining === 'number'
        ? ctx.soatEval.daysRemaining
        : null;
  const soatInsurer =
    vehicle.meta.soatInsurer?.trim() ||
    plateIns?.soat?.insurer?.trim() ||
    premiumSoat?.fields.find((f) => /aseguradora/i.test(f.label))?.value?.trim() ||
    '';
  const soatCheckedAt =
    vehicle.meta.soatCheckedAt ||
    plateIns?.soat?.lastConsultedAt ||
    premiumSoat?.consultedAt ||
    null;
  const soatSourceLabel =
    premiumSoat?.sourceLabel ||
    plateIns?.soat?.sourceLabel ||
    (soatExpiryDate ? 'Registro del vehículo' : '');

  // 2. Reconciled Tecnomecánica (RTM)
  const plateRtm = plate ? ctx.rtmStore?.byPlate?.[plate] : undefined;
  let storeRtmExpiry: string | null = plateRtm?.rtm?.expiryDate ?? null;
  for (const item of plateRtm?.inspectionHistory ?? []) {
    if (item.result === 'aprobada' && item.expiryDate) {
      storeRtmExpiry = pickFresherIsoDate(storeRtmExpiry, item.expiryDate);
    }
  }
  const premiumRtm = getPremiumSection(premiumReport, 'historial_tecnomecanica');
  const premiumRtmExpiry =
    premiumRtm && (premiumRtm.status === 'verified' || premiumRtm.status === 'stale')
      ? extractIsoDateFromText(
          premiumRtm.fields.find((f) => /vigencia|vence|vencimiento/i.test(f.label))?.value ??
            premiumRtm.records[0]?.date ??
            premiumRtm.summaryText
        )
      : null;
  const rtmExpiryDate = pickFresherIsoDate(
    pickFresherIsoDate(vehicle.profile.documents.rtmExpiryDate, storeRtmExpiry),
    premiumRtmExpiry
  );
  const rtmDaysRemaining =
    rtmExpiryDate !== null
      ? computeDaysUntilIsoDate(rtmExpiryDate, refDate)
      : isActiveVehicle && typeof ctx.rtmEval?.daysRemaining === 'number'
        ? ctx.rtmEval.daysRemaining
        : null;
  const rtmCdaName =
    vehicle.meta.rtmCdaName?.trim() ||
    plateRtm?.rtm?.cdaName?.trim() ||
    premiumRtm?.fields.find((f) => /cda|centro/i.test(f.label))?.value?.trim() ||
    '';
  const rtmCheckedAt =
    vehicle.meta.rtmCheckedAt ||
    plateRtm?.rtm?.lastConsultedAt ||
    premiumRtm?.consultedAt ||
    null;
  const rtmSourceLabel =
    premiumRtm?.sourceLabel ||
    plateRtm?.rtm?.sourceLabel ||
    (rtmExpiryDate ? 'Registro del vehículo' : '');

  // 3. Reconciled All-Risk Insurance (strictly per-vehicle)
  const storeAllRisk =
    (plateIns?.todoRiesgoPolicies ?? [])
      .slice()
      .sort((a, b) => (b.expiryDate ?? '').localeCompare(a.expiryDate ?? ''))[0] ?? null;
  const totalVehicles = ctx.savedVehicles?.length ?? (ctx.activeVehicle ? 1 : 0);
  const useSingleVehicleDriverDocsFallback =
    isActiveVehicle && totalVehicles <= 1 && !storeAllRisk?.expiryDate;
  const allRiskExpiryDate =
    normalizeIsoDateOnly(storeAllRisk?.expiryDate) ??
    (useSingleVehicleDriverDocsFallback
      ? normalizeIsoDateOnly(ctx.driverDocs.allRiskExpiryDate)
      : null);
  const allRiskInsurer =
    storeAllRisk?.insurer?.trim() ||
    (useSingleVehicleDriverDocsFallback ? ctx.driverDocs.allRiskInsurer.trim() : '');
  const allRiskDaysRemaining = computeDaysUntilIsoDate(allRiskExpiryDate, refDate);

  // 4. Reconciled Fines (SIMIT + Garage + PremiumReport + VehicleIntelligence)
  const plateFines = plate ? ctx.finesStore?.byPlate?.[plate] : undefined;
  const premiumFines = getPremiumSection(premiumReport, 'multas_comparendos');
  const intelFines = intelligence?.riskSummary?.fines;

  let finesVerified = false;
  let finesPendingCount = 0;
  let finesPendingAmountCop = 0;
  let finesSourceLabel = 'SIMIT';
  let finesCheckedAt: string | null = null;

  if (plateFines && (plateFines.consultationStatus === 'verified' || plateFines.items.length > 0)) {
    const pendingItems = plateFines.items.filter(
      (f) => f.status !== 'pagado' && f.status !== 'anulado'
    );
    finesVerified = true;
    finesPendingCount = pendingItems.length;
    finesPendingAmountCop = pendingItems.reduce((acc, f) => acc + (f.pendingAmountCop || 0), 0);
    finesSourceLabel = plateFines.lastConsultedSource || 'SIMIT Oficial';
    finesCheckedAt = plateFines.lastConsultedAt || null;
  } else if (
    vehicle.meta.fines.consultationStatus === 'verified' ||
    Boolean(vehicle.meta.fines.lastCheckedAt) ||
    vehicle.meta.fines.items.length > 0
  ) {
    const pendingItems = vehicle.meta.fines.items.filter((i) => i.status !== 'pagado');
    finesVerified = true;
    finesPendingCount = pendingItems.length;
    finesPendingAmountCop = pendingItems.reduce((acc, i) => acc + (i.amountCop || 0), 0);
    finesSourceLabel = vehicle.meta.fines.sourceLabel || 'SIMIT Oficial';
    finesCheckedAt = vehicle.meta.fines.lastCheckedAt || null;
  } else if (
    premiumFines &&
    (premiumFines.status === 'verified' || premiumFines.status === 'stale') &&
    (premiumFines.confirmedClear === true ||
      premiumFines.confirmedClear === false ||
      premiumFines.records.length > 0)
  ) {
    finesVerified = true;
    finesPendingCount =
      premiumFines.confirmedClear === true ? 0 : Math.max(premiumFines.records.length, 1);
    const extractedAmt = extractCopAmountFromText(
      premiumFines.fields.map((f) => f.value).join(' ') + ' ' + premiumFines.summaryText
    );
    finesPendingAmountCop = finesPendingCount > 0 ? (extractedAmt ?? 0) : 0;
    finesSourceLabel = premiumFines.sourceLabel;
    finesCheckedAt = premiumFines.consultedAt;
  } else if (
    intelFines &&
    (intelFines.status === 'verified' || intelFines.status === 'stale') &&
    (intelFines.confirmedClear === true || intelFines.recordsCount !== null)
  ) {
    finesVerified = true;
    finesPendingCount = intelFines.confirmedClear === true ? 0 : (intelFines.recordsCount ?? 0);
    finesSourceLabel = intelFines.source || 'VehicleIntelligenceService';
    finesCheckedAt = intelligence?.consultedAt ?? null;
  }

  // 5. Reconciled Commercial Valuation (Fasecolda)
  const premiumValuation = getPremiumSection(premiumReport, 'avaluo_comercial');
  const premiumValCop =
    premiumValuation &&
    (premiumValuation.status === 'verified' || premiumValuation.status === 'stale')
      ? extractCopAmountFromText(
          premiumValuation.fields.find((f) => /valor|aval[uú]o|comercial/i.test(f.label))?.value ??
            premiumValuation.summaryText
        )
      : null;
  const premiumFasecoldaCode =
    premiumValuation?.fields.find((f) => /fasecolda|c[oó]digo/i.test(f.label))?.value?.trim() ||
    null;

  const authInfo = vehicle.meta.authorizedTechnicalInfo;
  const authValCop =
    typeof authInfo?.valorComercialFasecolda === 'number' && authInfo.valorComercialFasecolda > 0
      ? authInfo.valorComercialFasecolda
      : null;
  const histValCop =
    typeof latestHistory?.marketValueCop === 'number' && latestHistory.marketValueCop > 0
      ? latestHistory.marketValueCop
      : null;

  const commercialValueCop = premiumValCop ?? histValCop ?? authValCop ?? null;
  const fasecoldaCode =
    (premiumFasecoldaCode && !/^no\s/i.test(premiumFasecoldaCode) ? premiumFasecoldaCode : null) ??
    authInfo?.codigoFasecolda?.trim() ??
    null;
  const valuationSourceLabel = premiumValCop
    ? premiumValuation?.sourceLabel ?? 'Fasecolda / VehicleIntelligenceService'
    : histValCop
      ? `Historial autorizado (${latestHistory?.sourceProvider ?? 'Fasecolda'})`
      : authValCop
        ? authInfo?.sourceProvider || 'Fasecolda'
        : null;
  const valuationCheckedAt = premiumValCop
    ? premiumValuation?.consultedAt ?? premiumReport?.consultedAt ?? null
    : histValCop
      ? latestHistory?.createdAt ?? null
      : authValCop
        ? authInfo?.verifiedAt ?? null
        : null;

  // 6. Isolated Pico y Placa for this exact vehicle
  const picoToday =
    isActiveVehicle && ctx.picoToday
      ? ctx.picoToday
      : evaluatePicoYPlacaForDate({
          plate: vehicle.plate,
          cityCode: vehicle.meta.city,
          vehicleType: vehicle.profile.vehicle.type,
          powertrain: vehicle.meta.powertrain,
          date: refDate,
        });

  return {
    vehicle,
    title: formatVehicleTitle(vehicle),
    plate,
    refDate,
    premiumReport,
    intelligence,
    latestHistory,
    soatExpiryDate,
    soatDaysRemaining,
    soatInsurer,
    soatSourceLabel,
    soatCheckedAt,
    rtmExpiryDate,
    rtmDaysRemaining,
    rtmCdaName,
    rtmSourceLabel,
    rtmCheckedAt,
    allRiskExpiryDate,
    allRiskInsurer,
    allRiskDaysRemaining,
    finesVerified,
    finesPendingCount,
    finesPendingAmountCop,
    finesSourceLabel,
    finesCheckedAt,
    commercialValueCop,
    fasecoldaCode,
    valuationSourceLabel,
    valuationCheckedAt,
    picoToday,
  };
}

function buildMissingVehicleReply(
  mentionedUnknownPlate: string | null,
  topicLabel: string
): TroppiReply {
  if (mentionedUnknownPlate) {
    return {
      answer: formatStructuredTroppiAnswer({
        unavailable: [
          `La placa ${mentionedUnknownPlate} no está registrada en tu garaje de Troppa, así que no tengo datos guardados de ${topicLabel} para ese vehículo.`,
        ],
        recommendation:
          'Registra primero la placa en tu garaje o autoriza una consulta vehicular sin ejecutar cargos automáticos desde el chat.',
      }),
      actionLabel: 'Registrar o consultar placa',
      actionId: 'open_garage_lookup',
    };
  }
  return {
    answer: formatStructuredTroppiAnswer({
      unavailable: [
        `Aún no tienes un vehículo seleccionado en tu garaje para revisar ${topicLabel}.`,
      ],
      recommendation:
        'Agrega tu placa en Troppa para analizar tus datos guardados y alertas sin consultas innecesarias.',
    }),
    actionLabel: 'Registrar mi placa',
    actionId: 'open_garage_lookup',
  };
}

// ============================================================================
// DOMAIN-SPECIFIC EPISTEMIC RESPONDERS (12 CORE QUESTIONS + EXISTING INTENTS)
// ============================================================================

function answerPrePurchase(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  // SOAT & RTM
  if (bundle.soatExpiryDate && bundle.soatDaysRemaining !== null) {
    verified.push(
      `SOAT ${formatRemainingDaysPhrase(bundle.soatDaysRemaining)} (vence ${formatDateBadge(bundle.soatExpiryDate)}).`
    );
  } else {
    unavailable.push('vigencia del SOAT');
  }
  if (bundle.rtmExpiryDate && bundle.rtmDaysRemaining !== null) {
    verified.push(
      `Tecnomecánica ${formatRemainingDaysPhrase(bundle.rtmDaysRemaining)} (vence ${formatDateBadge(bundle.rtmExpiryDate)}).`
    );
  } else {
    unavailable.push('vigencia de tecnomecánica');
  }

  // Fines
  if (bundle.finesVerified) {
    verified.push(
      bundle.finesPendingCount > 0
        ? `Multas SIMIT: ${bundle.finesPendingCount} pendiente${bundle.finesPendingCount === 1 ? '' : 's'}${bundle.finesPendingAmountCop > 0 ? ` (${formatCop(bundle.finesPendingAmountCop)})` : ''}.`
        : 'Multas SIMIT: sin comparendos pendientes en la última consulta.'
    );
  } else {
    unavailable.push('multas y comparendos en SIMIT');
  }

  // Owners
  const ownSummary = bundle.premiumReport?.timeline?.ownershipSummary;
  if (ownSummary?.ownersCountConfirmed && ownSummary.ownersCount !== null) {
    verified.push(`Propietarios confirmados: ${ownSummary.ownersCount}.`);
  } else {
    unavailable.push('historial de propietarios y traspasos');
  }

  // Accidents / Total Loss
  const accSec = getPremiumSection(bundle.premiumReport, 'accidentes_siniestros');
  const lossSec = getPremiumSection(bundle.premiumReport, 'perdidas_totales');
  if (accSec && (accSec.status === 'verified' || accSec.status === 'stale') && accSec.confirmedClear !== null) {
    verified.push(
      accSec.confirmedClear
        ? 'Accidentes y siniestros: sin registros confirmados.'
        : `Accidentes y siniestros: alerta registrada (${accSec.records.length || 'ver detalle'}).`
    );
  } else {
    unavailable.push('accidentes y siniestros');
  }
  if (lossSec && (lossSec.status === 'verified' || lossSec.status === 'stale') && lossSec.confirmedClear === false) {
    verified.push('Pérdidas totales: existe alerta registrada en aseguradoras.');
  }

  // Embargoes / Pledges
  const embSec = getPremiumSection(bundle.premiumReport, 'embargos_prendas');
  const limSec = getPremiumSection(bundle.premiumReport, 'limitaciones_propiedad');
  if (embSec && (embSec.status === 'verified' || embSec.status === 'stale') && embSec.confirmedClear !== null) {
    verified.push(
      embSec.confirmedClear
        ? 'Embargos y prendas: sin gravámenes confirmados.'
        : 'Embargos y prendas: se registran medidas o prendas por revisar.'
    );
  } else if (
    bundle.intelligence?.riskSummary.embargoes.confirmedClear !== null &&
    bundle.intelligence?.riskSummary.embargoes.confirmedClear !== undefined
  ) {
    verified.push(
      bundle.intelligence.riskSummary.embargoes.confirmedClear
        ? 'Embargos: sin alertas confirmadas.'
        : 'Embargos: alerta registrada en consulta previa.'
    );
  } else {
    unavailable.push('embargos, prendas y limitaciones a la propiedad');
  }
  if (limSec && limSec.confirmedClear === false) {
    verified.push('Limitaciones a la propiedad: registra restricción activa o histórica.');
  }

  // Commercial Valuation
  if (bundle.commercialValueCop) {
    verified.push(`Avalúo comercial de referencia: ${formatCop(bundle.commercialValueCop)}.`);
  } else {
    unavailable.push('avalúo comercial Fasecolda');
  }

  // Taxes
  if (
    bundle.vehicle.meta.taxes.consultationStatus === 'verified' ||
    bundle.vehicle.meta.taxes.status === 'paid' ||
    bundle.vehicle.meta.taxes.status === 'exempt'
  ) {
    const taxLabelMap: Record<GarageVehicleRecord['meta']['taxes']['status'], string> = {
      paid: 'pagado',
      exempt: 'exento',
      due_soon: 'pendiente / próximo a vencer',
      overdue: 'vencido',
      pending_query: 'pendiente de verificación',
    };
    verified.push(
      `Impuestos ${bundle.vehicle.meta.taxes.year}: ${taxLabelMap[bundle.vehicle.meta.taxes.status]}.`
    );
  } else {
    unavailable.push('paz y salvo de impuestos');
  }

  const unavailableSentence =
    unavailable.length > 0
      ? `Falta verificar antes de comprar: ${unavailable.join(', ')}. No asumimos que estén al día sin consulta autorizada.`
      : '';

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Lista pre-compra para ${bundle.title}:`,
      verified:
        verified.length > 0
          ? verified
          : undefined,
      unavailable: unavailableSentence ? [unavailableSentence] : undefined,
      recommendation:
        'Antes de pagar o firmar traspaso, valida el Historial Vehicular Premium, haz un peritaje mecánico con toma de improntas (motor y chasis) y exige paz y salvo de multas e impuestos.',
    }),
    actionLabel: 'Abrir Historial Vehicular Premium',
    actionId: 'open_full_verification',
  };
}

function answerUpcomingExpirations(
  bundle: IsolatedTroppiVehicleBundle,
  ctx: TroppiAssistantContext
): TroppiReply {
  interface ExpiryEntry {
    label: string;
    isoDate: string;
    days: number;
    actionId: TroppiActionId;
    actionLabel: string;
  }

  const entries: ExpiryEntry[] = [];
  const missing: string[] = [];

  if (bundle.soatExpiryDate && bundle.soatDaysRemaining !== null) {
    entries.push({
      label: 'SOAT',
      isoDate: bundle.soatExpiryDate,
      days: bundle.soatDaysRemaining,
      actionId: 'open_garage_soat',
      actionLabel: 'Ir a SOAT y Seguros',
    });
  } else {
    missing.push('SOAT');
  }

  if (bundle.rtmExpiryDate && bundle.rtmDaysRemaining !== null) {
    entries.push({
      label: 'Tecnomecánica',
      isoDate: bundle.rtmExpiryDate,
      days: bundle.rtmDaysRemaining,
      actionId: 'open_garage_rtm',
      actionLabel: 'Gestionar Tecnomecánica',
    });
  } else {
    missing.push('Tecnomecánica');
  }

  const licDays = computeDaysUntilIsoDate(ctx.driverDocs.driverLicenseExpiryDate, bundle.refDate);
  if (ctx.driverDocs.driverLicenseExpiryDate && licDays !== null) {
    entries.push({
      label: 'Licencia de conducción',
      isoDate: ctx.driverDocs.driverLicenseExpiryDate,
      days: licDays,
      actionId: 'open_driver_docs',
      actionLabel: 'Abrir Licencia de conducción',
    });
  } else {
    missing.push('Licencia de conducción');
  }

  if (bundle.allRiskExpiryDate && bundle.allRiskDaysRemaining !== null) {
    entries.push({
      label: 'Seguro todo riesgo',
      isoDate: bundle.allRiskExpiryDate,
      days: bundle.allRiskDaysRemaining,
      actionId: 'open_all_risk',
      actionLabel: 'Abrir Seguro todo riesgo',
    });
  } else {
    missing.push('Seguro todo riesgo');
  }

  const taxDue =
    bundle.vehicle.meta.taxes.status !== 'paid' && bundle.vehicle.meta.taxes.status !== 'exempt'
      ? bundle.vehicle.meta.taxes.dueDate || bundle.vehicle.meta.taxes.discountDueDate
      : null;
  const taxDays = computeDaysUntilIsoDate(taxDue, bundle.refDate);
  if (taxDue && taxDays !== null) {
    entries.push({
      label: `Impuestos ${bundle.vehicle.meta.taxes.year}`,
      isoDate: taxDue,
      days: taxDays,
      actionId: 'open_garage_taxes',
      actionLabel: 'Abrir módulo de Impuestos',
    });
  } else if (bundle.vehicle.meta.taxes.status === 'pending_query') {
    missing.push('Impuestos');
  }

  for (const rem of bundle.vehicle.meta.maintenanceReminders ?? []) {
    if (rem.completedAt || !rem.dueDate) continue;
    const remDays = computeDaysUntilIsoDate(rem.dueDate, bundle.refDate);
    if (remDays === null) continue;
    entries.push({
      label: rem.title || 'Mantenimiento',
      isoDate: rem.dueDate,
      days: remDays,
      actionId: rem.category === 'llantas' ? 'open_garage_tires' : 'open_garage_maintenance',
      actionLabel: rem.category === 'llantas' ? 'Revisar Llantas' : 'Gestionar mantenimiento',
    });
  }

  entries.sort((a, b) => a.days - b.days);

  const verifiedLines = entries
    .slice(0, 5)
    .map((e) => `• ${e.label}: ${formatDateBadge(e.isoDate)} (${formatRemainingDaysPhrase(e.days)}).`);

  const mostUrgent = entries[0];
  const recommendation = mostUrgent
    ? mostUrgent.days <= 30
      ? `Prioriza ${mostUrgent.label}, ya que ${formatRemainingDaysPhrase(mostUrgent.days)}. Activa alertas a 30, 15, 7, 3 y 1 día en tu cuenta.`
      : `Tu próximo vencimiento registrado es ${mostUrgent.label} el ${formatDateBadge(mostUrgent.isoDate)}. Mantén actualizadas las fechas faltantes.`
    : 'Registra las fechas de SOAT, tecnomecánica, licencia e impuestos para recibir alertas automáticas sin consultas pagadas.';

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Próximos vencimientos para ${bundle.title}:`,
      verified: verifiedLines.length > 0 ? verifiedLines : undefined,
      unavailable:
        missing.length > 0
          ? [`Sin fecha registrada todavía: ${missing.join(', ')}.`]
          : undefined,
      recommendation,
    }),
    actionLabel: mostUrgent?.actionLabel ?? 'Ir a SOAT y Seguros',
    actionId: mostUrgent?.actionId ?? 'open_garage_soat',
  };
}

function answerOwnershipHistory(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  const ownSummary = bundle.premiumReport?.timeline?.ownershipSummary;
  const ownSec = getPremiumSection(bundle.premiumReport, 'historial_propietarios');
  const transferSec = getPremiumSection(bundle.premiumReport, 'historial_traspasos');

  if (ownSummary?.ownersCountConfirmed && ownSummary.ownersCount !== null) {
    const count = ownSummary.ownersCount;
    const changesPart =
      ownSummary.ownershipChangesCount !== null
        ? ` y ${ownSummary.ownershipChangesCount} ${ownSummary.ownershipChangesCount === 1 ? 'traspaso' : 'traspasos'}`
        : '';
    const datePart = ownSummary.consultedAt ? ` (${formatDateBadge(ownSummary.consultedAt)})` : '';
    verified.push(
      `Se confirman ${count} ${count === 1 ? 'propietario' : 'propietarios'} registrados${changesPart} según ${ownSummary.sourceLabel}${datePart}.`
    );
    const tenuresWithDuration = ownSummary.tenures.filter((t) => t.durationConfirmed && t.durationLabel);
    if (tenuresWithDuration.length > 0) {
      const tenurePreview = tenuresWithDuration
        .slice(0, 3)
        .map((t) => `${t.label}: ${t.durationLabel}${t.isCurrent ? ' (actual)' : ''}`)
        .join('; ');
      verified.push(`Permanencia confirmada (datos anonimizados): ${tenurePreview}.`);
    }
  } else if (
    bundle.latestHistory &&
    typeof bundle.latestHistory.ownersCount === 'number' &&
    bundle.latestHistory.ownersCount > 0
  ) {
    verified.push(
      `En tu historial guardado (${bundle.latestHistory.sourceProvider}, ${formatDateBadge(bundle.latestHistory.createdAt)}) figuran ${bundle.latestHistory.ownersCount} ${bundle.latestHistory.ownersCount === 1 ? 'propietario' : 'propietarios'}.`
    );
  } else {
    unavailable.push(
      `No hay un conteo confirmado de propietarios ni traspasos guardado para ${bundle.plate} (no ejecuté nuevas consultas pagadas automáticamente).`
    );
  }

  if (
    transferSec &&
    transferSec.status !== 'verified' &&
    transferSec.status !== 'stale' &&
    verified.length > 0
  ) {
    unavailable.push('El detalle completo de fechas de traspasos no está confirmado por el proveedor.');
  }

  if (ownSec?.cautionNotice && verified.length === 0) {
    unavailable.push(ownSec.cautionNotice);
  }

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Historial de propietarios de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation:
        verified.length > 0
          ? 'Por privacidad (Ley 1581), Troppa protege nombres y documentos de terceros. Revisa la línea de tiempo completa en el Historial Vehicular Premium.'
          : 'Si necesitas confirmar la cantidad de propietarios y traspasos, abre Historial Vehicular Premium y autoriza la consulta manualmente.',
    }),
    actionLabel: 'Ver Historial Vehicular Premium',
    actionId: 'open_full_verification',
  };
}

function answerAccidentsHistory(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  const accSec = getPremiumSection(bundle.premiumReport, 'accidentes_siniestros');
  const lossSec = getPremiumSection(bundle.premiumReport, 'perdidas_totales');
  const repSec = getPremiumSection(bundle.premiumReport, 'reparaciones_indemnizadas');
  const intelAcc = bundle.intelligence?.riskSummary?.accidents;

  if (accSec && (accSec.status === 'verified' || accSec.status === 'stale')) {
    const dateTag = accSec.consultedAt ? ` (${formatDateBadge(accSec.consultedAt)})` : '';
    if (accSec.confirmedClear === true) {
      verified.push(
        `No se registran accidentes ni siniestros confirmados en ${accSec.sourceLabel}${dateTag}.`
      );
    } else if (accSec.confirmedClear === false || accSec.records.length > 0) {
      verified.push(
        `Se detectan ${accSec.records.length || 'registros de'} accidente(s)/siniestro(s) en ${accSec.sourceLabel}${dateTag}: ${accSec.summaryText}`
      );
    } else {
      unavailable.push(
        `La consulta de accidentes en ${accSec.sourceLabel} no confirmó ausencia de siniestros.`
      );
    }
  } else if (
    intelAcc &&
    (intelAcc.status === 'verified' || intelAcc.status === 'stale') &&
    intelAcc.confirmedClear !== null
  ) {
    verified.push(
      intelAcc.confirmedClear
        ? `Sin accidentes registrados según ${intelAcc.source || 'VehicleIntelligenceService'} (${formatDateBadge(bundle.intelligence?.consultedAt)}).`
        : `Se reportan ${intelAcc.recordsCount ?? 'registros de'} accidente(s)/siniestro(s) según ${intelAcc.source || 'VehicleIntelligenceService'}.`
    );
  } else {
    unavailable.push(
      `No hay una consulta vigente de accidentes y siniestros almacenada para ${bundle.plate}. No asumimos que esté libre de choques.`
    );
  }

  if (lossSec && (lossSec.status === 'verified' || lossSec.status === 'stale') && lossSec.confirmedClear !== null) {
    verified.push(
      lossSec.confirmedClear
        ? 'Pérdidas totales: sin reporte confirmado.'
        : `Pérdidas totales: alerta confirmada (${lossSec.summaryText}).`
    );
  } else if (verified.length > 0) {
    unavailable.push('El estado de pérdidas totales no figura confirmado en el reporte guardado.');
  }

  if (repSec && (repSec.status === 'verified' || repSec.status === 'stale') && repSec.records.length > 0) {
    verified.push(`Reparaciones indemnizadas registradas: ${repSec.records.length}.`);
  }

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Accidentes y siniestros de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation:
        verified.length > 0
          ? 'Complementa siempre los registros de aseguradoras con una inspección estructural y peritaje físico (choques sin reclamación a seguro pueden no figurar en bases).'
          : 'Abre Historial Vehicular Premium si deseas autorizar una consulta de siniestros con PlacAPI/Verifik (no realizo consultas pagadas sin tu confirmación).',
    }),
    actionLabel: 'Abrir Historial Vehicular Premium',
    actionId: 'open_full_verification',
  };
}

function answerEmbargoesAndLiens(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  const embSec = getPremiumSection(bundle.premiumReport, 'embargos_prendas');
  const limSec = getPremiumSection(bundle.premiumReport, 'limitaciones_propiedad');
  const finSec = getPremiumSection(bundle.premiumReport, 'financiacion');
  const intelEmb = bundle.intelligence?.riskSummary?.embargoes;
  const intelPledges = bundle.intelligence?.riskSummary?.pledges;

  if (embSec && (embSec.status === 'verified' || embSec.status === 'stale')) {
    const dateTag = embSec.consultedAt ? ` (${formatDateBadge(embSec.consultedAt)})` : '';
    if (embSec.confirmedClear === true) {
      verified.push(`Embargos y prendas: sin alertas confirmadas según ${embSec.sourceLabel}${dateTag}.`);
    } else if (embSec.confirmedClear === false || embSec.records.length > 0) {
      verified.push(`Embargos y prendas: alerta registrada en ${embSec.sourceLabel}${dateTag}. ${embSec.summaryText}`);
    } else {
      unavailable.push(`Embargos y prendas no confirmados en ${embSec.sourceLabel}.`);
    }
  } else if (
    intelEmb &&
    (intelEmb.status === 'verified' || intelEmb.status === 'stale') &&
    intelEmb.confirmedClear !== null
  ) {
    verified.push(
      intelEmb.confirmedClear
        ? `Embargos: sin medidas confirmadas (${intelEmb.source || 'VehicleIntelligenceService'}).`
        : `Embargos: se reportan ${intelEmb.recordsCount ?? 'medidas'} en consulta previa.`
    );
  } else {
    unavailable.push(
      `No hay verificación vigente de embargos ni prendas guardada para ${bundle.plate}. No podemos darlo por libre de gravámenes.`
    );
  }

  if (limSec && (limSec.status === 'verified' || limSec.status === 'stale') && limSec.confirmedClear !== null) {
    verified.push(
      limSec.confirmedClear
        ? 'Limitaciones a la propiedad: sin restricciones confirmadas.'
        : `Limitaciones a la propiedad: registra alerta (${limSec.summaryText}).`
    );
  } else if (
    intelPledges &&
    (intelPledges.status === 'verified' || intelPledges.status === 'stale') &&
    intelPledges.confirmedClear !== null
  ) {
    verified.push(
      intelPledges.confirmedClear
        ? 'Prendas: sin gravamen activo confirmado.'
        : `Prendas: se reporta prenda registrada (${intelPledges.recordsCount ?? 1}).`
    );
  } else if (verified.length > 0) {
    unavailable.push('Limitaciones judiciales a la propiedad sin confirmación explícita.');
  }

  if (finSec && (finSec.status === 'verified' || finSec.status === 'stale') && finSec.records.length > 0) {
    verified.push(`Financiación: ${finSec.summaryText}`);
  } else if (bundle.latestHistory?.hasActivePledge === true) {
    verified.push('Tu historial guardado indica una prenda activa asociada a financiación.');
  }

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Estado jurídico (embargos y prendas) de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation:
        verified.length > 0
          ? 'Antes de cualquier traspaso, confirma también el certificado de tradición actualizado ante el organismo de tránsito correspondiente.'
          : 'Ejecuta una consulta autorizada desde Historial Vehicular Premium para validar embargos, prendas y limitaciones antes de negociar.',
    }),
    actionLabel: 'Abrir Historial Vehicular Premium',
    actionId: 'open_full_verification',
  };
}

function answerCommercialValuation(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  if (bundle.commercialValueCop) {
    const codePart = bundle.fasecoldaCode ? ` (código Fasecolda ${bundle.fasecoldaCode})` : '';
    const sourcePart = bundle.valuationSourceLabel ? ` según ${bundle.valuationSourceLabel}` : '';
    const datePart = bundle.valuationCheckedAt ? ` al ${formatDateBadge(bundle.valuationCheckedAt)}` : '';
    verified.push(
      `Valor comercial de referencia para ${bundle.plate}: ${formatCop(bundle.commercialValueCop)}${codePart}${sourcePart}${datePart}.`
    );
  } else {
    unavailable.push(
      `No tenemos un avalúo comercial Fasecolda almacenado para ${bundle.plate}. No estimo precios inventados.`
    );
  }

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Avalúo comercial de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation:
        bundle.commercialValueCop
          ? 'Usa este valor Fasecolda como referencia base; el precio real de mercado varía según kilometraje, historial de siniestros y estado del peritaje.'
          : 'Abre Historial Vehicular Premium para consultar el avalúo comercial autorizado cuando lo necesites.',
    }),
    actionLabel: 'Ver Avalúo e Historial',
    actionId: 'open_full_verification',
  };
}

function answerTaxes(bundle: IsolatedTroppiVehicleBundle): TroppiReply {
  const taxes = bundle.vehicle.meta.taxes;
  const premiumTaxes = getPremiumSection(bundle.premiumReport, 'impuestos');
  const verified: string[] = [];
  const unavailable: string[] = [];

  if (taxes.status === 'paid') {
    const amountPart =
      typeof taxes.amountCop === 'number' && taxes.amountCop > 0
        ? ` (${formatCop(taxes.amountCop)})`
        : '';
    verified.push(`Impuesto vehicular ${taxes.year} registrado como pagado${amountPart}.`);
  } else if (taxes.status === 'exempt') {
    verified.push(`Impuesto vehicular ${taxes.year} registrado como exento.`);
  } else if (
    taxes.consultationStatus === 'verified' ||
    taxes.status === 'due_soon' ||
    taxes.status === 'overdue' ||
    taxes.dueDate ||
    (typeof taxes.amountCop === 'number' && taxes.amountCop >= 0)
  ) {
    const statusText =
      taxes.status === 'overdue'
        ? 'vencido'
        : taxes.status === 'due_soon'
          ? 'pendiente de pago'
          : 'registrado';
    const parts: string[] = [`Impuesto ${taxes.year}: estado ${statusText}.`];
    if (typeof taxes.amountCop === 'number' && taxes.amountCop >= 0) {
      parts.push(`Valor registrado: ${formatCop(taxes.amountCop)}.`);
    } else {
      unavailable.push('El monto exacto en COP no está registrado todavía.');
    }
    if (taxes.discountDueDate) {
      const dDays = computeDaysUntilIsoDate(taxes.discountDueDate, bundle.refDate);
      parts.push(
        `Pronto pago hasta ${formatDateBadge(taxes.discountDueDate)}${dDays !== null ? ` (${formatRemainingDaysPhrase(dDays)})` : ''}.`
      );
    }
    if (taxes.dueDate) {
      const dueDays = computeDaysUntilIsoDate(taxes.dueDate, bundle.refDate);
      parts.push(
        `Fecha límite: ${formatDateBadge(taxes.dueDate)}${dueDays !== null ? ` (${formatRemainingDaysPhrase(dueDays)})` : ''}.`
      );
    } else {
      unavailable.push('La fecha límite oficial de pago no está registrada.');
    }
    verified.push(parts.join(' '));
  } else if (
    premiumTaxes &&
    (premiumTaxes.status === 'verified' || premiumTaxes.status === 'stale') &&
    premiumTaxes.summaryText
  ) {
    verified.push(`Según ${premiumTaxes.sourceLabel}: ${premiumTaxes.summaryText}`);
  } else {
    unavailable.push(
      `No hay liquidación ni valor de impuestos guardado para ${bundle.plate} (vigencia ${taxes.year}).`
    );
  }

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Impuestos vehiculares de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation:
        taxes.status === 'paid'
          ? 'Conserva el comprobante de pago en tus documentos para agilizar trámites o traspasos.'
          : 'Abre el módulo de Impuestos para revisar el enlace oficial de la Secretaría de Hacienda de tu municipio y registrar tu fecha o comprobante.',
    }),
    actionLabel: 'Abrir módulo de Impuestos',
    actionId: 'open_garage_taxes',
  };
}

function answerMaintenance(bundle: IsolatedTroppiVehicleBundle, asksTires: boolean): TroppiReply {
  const verified: string[] = [];
  const unavailable: string[] = [];

  const odoKm = bundle.vehicle.profile.odometer.currentKm;
  const oil = evaluateOilChangeStatus(odoKm, bundle.vehicle.profile.oilReminder);

  if (odoKm > 0) {
    verified.push(`Odómetro actual: ${formatKm(odoKm)}.`);
    if (oil.status === 'overdue') {
      verified.push(
        `Cambio de aceite: vencido hace ${formatKm(Math.abs(oil.kmRemaining))} (próximo era a los ${formatKm(oil.nextDueKm)}).`
      );
    } else if (oil.status === 'due_soon') {
      verified.push(
        `Cambio de aceite: próximo en ${formatKm(oil.kmRemaining)} (a los ${formatKm(oil.nextDueKm)}).`
      );
    } else if (oil.status === 'ok') {
      verified.push(
        `Cambio de aceite: al día · faltan ${formatKm(oil.kmRemaining)} (próximo a los ${formatKm(oil.nextDueKm)}).`
      );
    } else {
      unavailable.push('No has registrado el kilometraje del último cambio de aceite.');
    }
  } else {
    unavailable.push(
      'No tienes kilometraje actual registrado en el odómetro para calcular el próximo cambio de aceite.'
    );
  }

  const activeReminders = (bundle.vehicle.meta.maintenanceReminders ?? []).filter(
    (r) => !r.completedAt
  );
  const tireReminder = activeReminders.find((r) => r.category === 'llantas') ?? null;

  if (tireReminder) {
    const evalTire = evaluateMaintenanceReminderItem(tireReminder, odoKm, bundle.refDate);
    verified.push(`Llantas (${tireReminder.title}): ${evalTire.statusLabel}.`);
  } else if (asksTires) {
    unavailable.push('No hay recordatorio de llantas registrado para este vehículo.');
  }

  const otherReminders = activeReminders
    .filter((r) => r.id !== tireReminder?.id)
    .slice(0, 3);
  for (const rem of otherReminders) {
    const evalRem = evaluateMaintenanceReminderItem(rem, odoKm, bundle.refDate);
    verified.push(`${rem.title}: ${evalRem.statusLabel}.`);
  }

  if (activeReminders.length === 0 && !asksTires) {
    unavailable.push('No tienes otros recordatorios preventivos (llantas, frenos, filtros) programados.');
  }

  const kmSection = getPremiumSection(bundle.premiumReport, 'historial_kilometraje');
  if (kmSection && (kmSection.status === 'verified' || kmSection.status === 'stale') && kmSection.records.length > 0) {
    verified.push(`Historial de kilometraje autorizado: ${kmSection.records.length} lectura(s) guardada(s).`);
  }

  const recommendation =
    oil.status === 'overdue'
      ? 'Programa el cambio de aceite y filtro cuanto antes para proteger el motor.'
      : odoKm <= 0
        ? 'Actualiza el kilometraje actual y la fecha del último cambio de aceite para activar alertas preventivas exactas.'
        : 'Actualiza tu odómetro periódicamente y revisa presión/labrado de llantas, frenos y líquidos antes de viajes largos.';

  return {
    answer: formatStructuredTroppiAnswer({
      intro: `Plan de mantenimiento de ${bundle.title}:`,
      verified: verified.length > 0 ? verified : undefined,
      unavailable: unavailable.length > 0 ? unavailable : undefined,
      recommendation,
    }),
    actionLabel: asksTires ? 'Gestionar Llantas' : 'Gestionar mantenimiento',
    actionId: asksTires ? 'open_garage_tires' : 'open_garage_maintenance',
  };
}

// ============================================================================
// MAIN TROPPI ROUTER (100% BACKWARD COMPATIBLE + FULL INTELLIGENCE SUPPORT)
// ============================================================================

export function buildTroppiReply(rawQuery: string, ctx: TroppiAssistantContext): TroppiReply {
  const q = rawQuery
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  const target = resolveTargetVehicle(rawQuery, ctx);
  const bundle = target.vehicle
    ? buildIsolatedVehicleBundle(target.vehicle, target.isActiveVehicle, ctx)
    : null;

  if (!q) {
    const plateNote = bundle ? ` para ${bundle.title}` : '';
    return {
      answer:
        `Pregúntame${plateNote} por tu Pico y Placa de hoy, SOAT, tecnomecánica, multas, impuestos, mantenimiento, propietarios, accidentes, embargos, avalúo comercial, revisión pre-compra o próximos vencimientos.`,
      actionLabel: 'Abrir mapa de lluvia',
      actionId: 'open_map',
    };
  }

  // 1. Live emergency SOS / Tow truck (checked BEFORE historical accidents so real emergencies always get immediate SOS)
  if (
    /(^|\b)(sos|grua|varad|emergencia|auxilio|tuve un accidente|me choque|estoy chocado|me robaron|robo en curso)(\b|$)/.test(
      q
    )
  ) {
    return {
      answer:
        'Si estás varado o en emergencia, puedes activar una alerta SOS inmediata para la comunidad o solicitar asistencia de grúa y líneas oficiales en Colombia.',
      actionLabel: 'Abrir centro SOS',
      actionId: 'open_sos',
    };
  }

  // 2. Pre-purchase review ("¿Qué debo revisar antes de comprar este vehículo?")
  if (
    /(antes de comprar|comprar este|comprar el vehiculo|pre.?compra|precompra|revisar.*compra|vale la pena comprar|debo revisar)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'revisión pre-compra');
    }
    return answerPrePurchase(bundle);
  }

  // 3. Upcoming expirations ("¿Cuáles son mis próximos vencimientos?")
  if (
    /(proximos vencimientos|mis vencimientos|vencimientos|que se vence|que vence pronto|que me vence|obligaciones pendientes|calendario de vencimientos)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'próximos vencimientos');
    }
    return answerUpcomingExpirations(bundle, ctx);
  }

  // 4. Ownership history ("¿Cuántos propietarios ha tenido mi vehículo?")
  if (/(propietari|duen[oa]|traspas|cuantas manos|cuantos duen)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'historial de propietarios');
    }
    return answerOwnershipHistory(bundle);
  }

  // 5. Historical accidents & claims ("¿Tiene accidentes registrados?")
  if (
    /(accidente|siniestro|perdida total|reparaciones indemnizadas|choque|chocado|estrellad)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'accidentes y siniestros');
    }
    return answerAccidentsHistory(bundle);
  }

  // 6. Embargoes, pledges, property limitations ("¿Tiene embargos?")
  if (
    /(embargo|prenda|gravamen|limitacion|pignor|financiacion|medida cautelar|judicial|bloqueo|impedimento|hurto|robado)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'embargos y prendas');
    }
    return answerEmbargoesAndLiens(bundle);
  }

  // 7. Commercial valuation ("¿Cuánto vale comercialmente?")
  if (
    /(avaluo|fasecolda|cuanto vale|valor comercial|precio comercial|valor de mercado|valor del vehiculo|valor del carro|valor de la moto)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'avalúo comercial');
    }
    return answerCommercialValuation(bundle);
  }

  // 8. Vehicle taxes ("¿Cuánto debo pagar de impuestos?")
  if (/(impuesto|hacienda|semaforizacion|rodamiento|tribut)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'impuestos vehiculares');
    }
    return answerTaxes(bundle);
  }

  // 9. Rain / weather / radar (live weather)
  if (/(lluv|clima|radar|tiempo|agua|tormenta|mapa|ruta)/.test(q)) {
    const tempPart = ctx.weatherTempLabel ? ` (${ctx.weatherTempLabel})` : '';
    return {
      answer: `En ${ctx.locationLabel}${tempPart} reportamos: ${ctx.weatherSummaryLine}. Puedes ver las zonas de lluvia y planear una ruta seca en el mapa en vivo.`,
      actionLabel: 'Abrir mapa de lluvia en vivo',
      actionId: 'open_map',
    };
  }

  // 10. Pico y Placa ("¿Puedo circular hoy?")
  if (/(pico|placa|salir|restric|circul)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'Pico y Placa');
    }
    const statusText = bundle.picoToday.isRestrictedDay
      ? `Hoy tienes restricción de Pico y Placa para ${bundle.title}.`
      : bundle.picoToday.isExempt
        ? `Tu vehículo ${bundle.title} está exento de Pico y Placa hoy.`
        : `Hoy puedes circular sin restricción de Pico y Placa con ${bundle.title}.`;
    return {
      answer: formatStructuredTroppiAnswer({
        verified: [`${statusText} ${bundle.picoToday.detail}`],
        recommendation: bundle.picoToday.isRestrictedDay
          ? 'Respeta la franja horaria vigente o valida si cuentas con permiso de Pico y Placa Solidario.'
          : 'Consulta siempre cambios excepcionales por contingencia ambiental o festivos en tu ciudad.',
      }),
      actionLabel: 'Ver calendario de Pico y Placa',
      actionId: 'open_garage_pico',
    };
  }

  // 11. SOAT ("¿Cuándo vence mi SOAT?")
  if (/(soat)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'SOAT');
    }
    if (bundle.soatDaysRemaining !== null) {
      const datePart = bundle.soatExpiryDate ? ` el ${formatDateBadge(bundle.soatExpiryDate)}` : '';
      const insurerPart = bundle.soatInsurer ? ` (${bundle.soatInsurer})` : '';
      const sourcePart = bundle.soatSourceLabel ? ` · fuente: ${bundle.soatSourceLabel}` : '';
      const verifiedLine =
        bundle.soatDaysRemaining < 0
          ? `El SOAT de ${bundle.title}${insurerPart} venció${datePart} (${formatRemainingDaysPhrase(bundle.soatDaysRemaining)})${sourcePart}.`
          : `El SOAT de ${bundle.title}${insurerPart} vence${datePart} (${formatRemainingDaysPhrase(bundle.soatDaysRemaining)})${sourcePart}.`;
      return {
        answer: formatStructuredTroppiAnswer({
          verified: [verifiedLine],
          recommendation:
            bundle.soatDaysRemaining <= 15
              ? 'Renuévalo cuanto antes en una aseguradora autorizada para evitar comparendo e inmovilización.'
              : 'Mantén una copia digital en tu celular y activa recordatorios 30, 15, 7, 3 y 1 día antes del vencimiento.',
        }),
        actionLabel: 'Ir a SOAT y Seguros',
        actionId: 'open_garage_soat',
      };
    }
    return {
      answer: formatStructuredTroppiAnswer({
        unavailable: [
          `No hay fecha de vencimiento del SOAT registrada para ${bundle.title}.`,
        ],
        recommendation:
          'Registra tu póliza o consulta el SOAT en el módulo de SOAT y Seguros sin generar cargos automáticos.',
      }),
      actionLabel: 'Ir a SOAT y Seguros',
      actionId: 'open_garage_soat',
    };
  }

  // 12. Tecnomecánica / RTM ("¿Cuándo vence mi tecnomecánica?")
  if (/(tecno|rtm|revision tecnomecanica|cda|gases)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'revisión tecnomecánica');
    }
    if (bundle.rtmDaysRemaining !== null) {
      const datePart = bundle.rtmExpiryDate ? ` el ${formatDateBadge(bundle.rtmExpiryDate)}` : '';
      const cdaPart = bundle.rtmCdaName ? ` (CDA: ${bundle.rtmCdaName})` : '';
      const sourcePart = bundle.rtmSourceLabel ? ` · fuente: ${bundle.rtmSourceLabel}` : '';
      const verifiedLine =
        bundle.rtmDaysRemaining < 0
          ? `La tecnomecánica de ${bundle.title}${cdaPart} venció${datePart} (${formatRemainingDaysPhrase(bundle.rtmDaysRemaining)})${sourcePart}.`
          : `La tecnomecánica de ${bundle.title}${cdaPart} vence${datePart} (${formatRemainingDaysPhrase(bundle.rtmDaysRemaining)})${sourcePart}.`;
      return {
        answer: formatStructuredTroppiAnswer({
          verified: [verifiedLine],
          recommendation:
            bundle.rtmDaysRemaining <= 30
              ? 'Agenda revisión previa de frenos, luces y gases en un CDA habilitado para pasar en el primer intento.'
              : 'Lleva al día el mantenimiento preventivo para llegar sin novedades a tu próxima revisión.',
        }),
        actionLabel: 'Gestionar Tecnomecánica',
        actionId: 'open_garage_rtm',
      };
    }
    return {
      answer: formatStructuredTroppiAnswer({
        unavailable: [
          `Todavía no hay fecha de vencimiento de tecnomecánica registrada para ${bundle.title}.`,
        ],
        recommendation:
          'Registra la fecha de tu certificado RTM o consulta el estado en el módulo de Tecnomecánica.',
      }),
      actionLabel: 'Gestionar Tecnomecánica',
      actionId: 'open_garage_rtm',
    };
  }

  // 13. Multas / Comparendos / SIMIT ("¿Tengo multas?")
  if (/(multa|comparendo|simit|fotomulta|infraccion)/.test(q)) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'multas y comparendos');
    }
    if (bundle.finesVerified) {
      const checkedTag = bundle.finesCheckedAt ? ` (${formatDateBadge(bundle.finesCheckedAt)})` : '';
      const amountPart =
        bundle.finesPendingAmountCop > 0 ? ` por ${formatCop(bundle.finesPendingAmountCop)}` : '';
      const verifiedLine =
        bundle.finesPendingCount > 0
          ? `Tienes ${bundle.finesPendingCount} comparendo${bundle.finesPendingCount === 1 ? '' : 's'} pendiente${bundle.finesPendingCount === 1 ? '' : 's'}${amountPart} para ${bundle.title} según ${bundle.finesSourceLabel}${checkedTag}.`
          : `Sin comparendos pendientes para ${bundle.title} según tu última verificación en ${bundle.finesSourceLabel}${checkedTag}.`;
      return {
        answer: formatStructuredTroppiAnswer({
          verified: [verifiedLine],
          recommendation:
            bundle.finesPendingCount > 0
              ? 'Revisa si todavía aplicas al descuento del 50% o 25% realizando curso pedagógico dentro de los plazos legales.'
              : 'Puedes volver a validar en SIMIT antes de trámites de traspaso o renovación de licencia.',
        }),
        actionLabel: 'Abrir módulo de Multas',
        actionId: 'open_garage_fines',
      };
    }
    return {
      answer: formatStructuredTroppiAnswer({
        unavailable: [
          `Aún no hay una verificación de multas en SIMIT guardada para ${bundle.title}. No puedo confirmar que estés a paz y salvo.`,
        ],
        recommendation:
          'Abre el módulo de Multas para revisar SIMIT o autorizar una consulta actualizada.',
      }),
      actionLabel: 'Abrir módulo de Multas',
      actionId: 'open_garage_fines',
    };
  }

  // 14. Maintenance & Oil / Tires ("¿Cuándo debo realizar mantenimiento?")
  if (
    /(mantenimiento|cambio de aceite|aceite|llanta|neumatico|kilometraje|odometro|proximo servicio|revision preventiva)/.test(
      q
    )
  ) {
    if (!bundle) {
      return buildMissingVehicleReply(target.mentionedUnknownPlate, 'mantenimiento preventivo');
    }
    const asksTires = /(llanta|neumatico)/.test(q);
    return answerMaintenance(bundle, asksTires);
  }

  // 15. Licencia de conducción
  if (/(licencia|pase)/.test(q)) {
    const licEval = evaluateLicenseDoc(
      ctx.driverDocs.driverLicenseExpiryDate,
      ctx.referenceDate ?? new Date()
    );
    const cat = ctx.driverDocs.driverLicenseCategory || 'sin categoría';
    if (licEval.status === 'unconfigured') {
      return {
        answer: formatStructuredTroppiAnswer({
          unavailable: [
            `Aún no has registrado la fecha de vencimiento de tu licencia de conducción (${cat}).`,
          ],
          recommendation:
            'Registra la fecha en Licencia de conducción para recibir recordatorios automáticos.',
        }),
        actionLabel: 'Abrir Licencia de conducción',
        actionId: 'open_driver_docs',
      };
    }
    return {
      answer: formatStructuredTroppiAnswer({
        verified: [
          `Tu licencia de conducción (${cat}) vence el ${formatDateBadge(ctx.driverDocs.driverLicenseExpiryDate)}: ${licEval.subtitle}`,
        ],
        recommendation:
          licEval.status === 'expired' || licEval.status === 'expiring'
            ? 'Agenda exámenes médicos en un CRC y verifica estar a paz y salvo en SIMIT para renovarla.'
            : 'Recuerda mantener vigentes tus exámenes y verificar tu estado en RUNT cuando se acerque la fecha.',
      }),
      actionLabel: 'Abrir Licencia de conducción',
      actionId: 'open_driver_docs',
    };
  }

  // 16. Seguro todo riesgo
  if (/(todo riesgo|poliza|seguro)/.test(q)) {
    const riskExpiry = bundle?.allRiskExpiryDate ?? ctx.driverDocs.allRiskExpiryDate;
    const riskInsurer = bundle?.allRiskInsurer ?? ctx.driverDocs.allRiskInsurer;
    const riskEval = evaluateAnnualPolicyDoc(
      riskExpiry,
      'Sin registrar',
      ctx.referenceDate ?? new Date()
    );
    const insurerNote = riskInsurer ? ` con ${riskInsurer}` : '';
    const vehicleNote = bundle ? ` de ${bundle.title}` : '';
    if (riskEval.status === 'unconfigured') {
      return {
        answer: formatStructuredTroppiAnswer({
          unavailable: [`No tienes una póliza todo riesgo registrada${vehicleNote}.`],
          recommendation:
            'Registra tu aseguradora, número de póliza y línea de asistencia para tener acceso rápido en emergencias.',
        }),
        actionLabel: 'Abrir Seguro todo riesgo',
        actionId: 'open_all_risk',
      };
    }
    return {
      answer: formatStructuredTroppiAnswer({
        verified: [
          `Tu seguro todo riesgo${vehicleNote}${insurerNote} vence el ${formatDateBadge(riskExpiry)}: ${riskEval.subtitle}`,
        ],
        recommendation:
          riskEval.status === 'expired' || riskEval.status === 'expiring'
            ? 'Solicita cotización de renovación con anticipación para no quedar sin cobertura ante robos o daños.'
            : 'Guarda la carátula de la póliza y verifica tu deducible vigente.',
      }),
      actionLabel: 'Abrir Seguro todo riesgo',
      actionId: 'open_all_risk',
    };
  }

  // 17. Talleres / Lavado / Peritaje / Servicios
  if (/(taller|mecan|lavado|peritaje|servicio|revision)/.test(q)) {
    return {
      answer:
        'En la sección de Servicios puedes ubicar talleres cercanos, solicitar grúa o agendar citas de CDA y peritaje.',
      actionLabel: 'Explorar Servicios',
      actionId: 'open_services_talleres',
    };
  }

  // Default helpful summary
  const platePart = bundle ? ` para tu vehículo ${bundle.title}` : '';
  return {
    answer: `Puedo ayudarte${platePart} con tus datos guardados (sin generar consultas pagadas automáticas): SOAT, tecnomecánica, Pico y Placa, multas, impuestos, mantenimiento, propietarios, accidentes, embargos, avalúo comercial, revisión pre-compra, próximos vencimientos o clima en ${ctx.locationLabel} (${ctx.weatherSummaryLine}).`,
    actionLabel: bundle ? 'Ver Historial Vehicular Premium' : 'Abrir mapa en vivo',
    actionId: bundle ? 'open_full_verification' : 'open_map',
  };
}
