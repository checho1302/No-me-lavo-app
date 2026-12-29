import type { GarageVehicleRecord } from './garageLogic.ts';
import { evaluatePicoYPlacaForDate } from './picoYPlacaLogic.ts';
import type { InsuranceStoreState } from './insuranceLogic.ts';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic.ts';
import type { FinesStoreState } from './finesLogic.ts';
import {
  computeDaysUntilIsoDate,
  computeSegmentedRingFilledCount,
  evaluateAnnualPolicyDoc,
  evaluateLicenseDoc,
  type DriverExtraDocs,
  type EvaluatedExtraDoc,
} from './troppiAssistantLogic.ts';
import {
  evaluateOilCardSummary,
  evaluateTaxesCardSummary,
  evaluateTiresCardSummary,
  type TroppaCardSummary,
} from './troppaVehicleFormLogic.ts';
import {
  evaluateIsolatedVehicleObligations,
  normalizeVehiclePlateKey,
  resolveIsolatedVehicleAllRiskPolicy,
  resolveIsolatedVehicleCommercialValuation,
  resolveIsolatedVehicleFines,
  resolveIsolatedVehicleHistoryRecords,
  type IsolatedAllRiskResolution,
  type IsolatedCommercialValuationResolution,
  type IsolatedFinesResolution,
  type PicoYPlacaDayEvaluation,
} from './vehicleSwitchIsolationLogic.ts';
import type {
  PersistedVehicleHistory,
  PersistedVehicleIntelligence,
  PersistedVehicleNotification,
} from './cloudPersistenceLogic.ts';
import type { PremiumVehicleHistoryReport } from './premiumVehicleHistoryLogic.ts';
import { formatCop, formatShortDisplayDate } from './vehicleLogic.ts';

// ============================================================================
// CONFIGURABLE 30 / 15 / 7 / 3 / 1-DAY EXPIRATION REMINDERS
// ============================================================================

export const EXPIRATION_REMINDER_LEAD_DAYS = [30, 15, 7, 3, 1] as const;
export type ExpirationReminderLeadDay = (typeof EXPIRATION_REMINDER_LEAD_DAYS)[number];

export const EXPIRATION_REMINDER_MODULES = [
  'soat',
  'tecnomecanica',
  'licencia',
  'todo_riesgo',
  'impuestos',
  'mantenimiento',
  'pico_y_placa',
  'multas',
] as const;

export type ExpirationReminderModuleId = (typeof EXPIRATION_REMINDER_MODULES)[number];

export const EXPIRATION_REMINDER_MODULE_LABELS: Record<ExpirationReminderModuleId, string> = {
  soat: 'SOAT',
  tecnomecanica: 'Tecnomecánica',
  licencia: 'Licencia de conducción',
  todo_riesgo: 'Seguro todo riesgo',
  impuestos: 'Impuestos',
  mantenimiento: 'Mantenimiento y llantas',
  pico_y_placa: 'Pico y placa',
  multas: 'Multas y comparendos',
};

export interface ReminderNotificationPreferences {
  reminderLeadDays: ExpirationReminderLeadDay[];
  reminderCategories: ExpirationReminderModuleId[];
  pushEnabled: boolean;
}

export const DEFAULT_REMINDER_NOTIFICATION_PREFS: ReminderNotificationPreferences = {
  reminderLeadDays: [...EXPIRATION_REMINDER_LEAD_DAYS],
  reminderCategories: [...EXPIRATION_REMINDER_MODULES],
  pushEnabled: true,
};

export const LOCAL_REMINDER_PREFS_STORAGE_KEY = 'troppa_reminder_prefs_v1';

export function sanitizeReminderCategories(raw: unknown): ExpirationReminderModuleId[] {
  const allowed = new Set<string>(EXPIRATION_REMINDER_MODULES);
  if (!Array.isArray(raw)) return [...EXPIRATION_REMINDER_MODULES];
  const unique = Array.from(
    new Set(
      raw.filter(
        (v): v is ExpirationReminderModuleId => typeof v === 'string' && allowed.has(v)
      )
    )
  );
  return unique;
}

export function sanitizeExpirationLeadDays(raw: unknown): ExpirationReminderLeadDay[] {
  const allowed = new Set<number>(EXPIRATION_REMINDER_LEAD_DAYS);
  if (!Array.isArray(raw)) return [...EXPIRATION_REMINDER_LEAD_DAYS];
  const unique = Array.from(
    new Set(
      raw.filter(
        (v): v is ExpirationReminderLeadDay =>
          typeof v === 'number' && Number.isInteger(v) && allowed.has(v)
      )
    )
  ).sort((a, b) => b - a);
  return unique;
}

export function loadLocalReminderPreferences(): ReminderNotificationPreferences {
  try {
    const raw = localStorage.getItem(LOCAL_REMINDER_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_REMINDER_NOTIFICATION_PREFS };
    const parsed = JSON.parse(raw) as Partial<ReminderNotificationPreferences>;
    return {
      reminderLeadDays: Array.isArray(parsed.reminderLeadDays)
        ? sanitizeExpirationLeadDays(parsed.reminderLeadDays)
        : [...EXPIRATION_REMINDER_LEAD_DAYS],
      reminderCategories: Array.isArray(parsed.reminderCategories)
        ? sanitizeReminderCategories(parsed.reminderCategories)
        : [...EXPIRATION_REMINDER_MODULES],
      pushEnabled:
        typeof parsed.pushEnabled === 'boolean'
          ? parsed.pushEnabled
          : DEFAULT_REMINDER_NOTIFICATION_PREFS.pushEnabled,
    };
  } catch {
    return { ...DEFAULT_REMINDER_NOTIFICATION_PREFS };
  }
}

export function saveLocalReminderPreferences(prefs: ReminderNotificationPreferences): void {
  try {
    localStorage.setItem(LOCAL_REMINDER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private browsing / storage quota errors
  }
}

// ============================================================================
// REAL-DATA RECONCILIATION HELPERS (ZERO FABRICATED DATES OR STATUSES)
// ============================================================================

function normalizeIsoDateOnly(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const iso = match[1];
  const [y, m, d] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return null;
  }
  return iso;
}

function pickFresherIsoDate(a: string | null | undefined, b: string | null | undefined): string | null {
  const cleanA = normalizeIsoDateOnly(a);
  const cleanB = normalizeIsoDateOnly(b);
  if (cleanA && cleanB) return cleanB > cleanA ? cleanB : cleanA;
  return cleanB ?? cleanA;
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string | null {
  const clean = normalizeIsoDateOnly(isoDate);
  if (!clean) return null;
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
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
  return Number.isFinite(numeric) && numeric >= 500_000 ? numeric : null;
}

function findMatchingPremiumReport(
  vehicle: GarageVehicleRecord,
  premiumHistories?: PremiumVehicleHistoryReport[] | null
): PremiumVehicleHistoryReport | null {
  if (!premiumHistories?.length) return null;
  const plate = normalizeVehiclePlateKey(vehicle.plate);
  const matches = premiumHistories
    .filter(
      (r) =>
        r.isAuthorizedConsultation &&
        ((r.vehicleId && r.vehicleId === vehicle.id) ||
          (plate && normalizeVehiclePlateKey(r.plate) === plate))
    )
    .sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt));
  return matches[0] ?? null;
}

/**
 * Reconciles SOAT, RTM, Multas, Impuestos, Licencia, and Avalúo comercial from all
 * real persisted user/vehicle sources (garage + cloud stores + authorized PlacAPI/Verifik reports)
 * WITHOUT ever inventing validity dates or favorable statuses when data is missing.
 */
export interface DashboardRealVehicleSnapshot {
  vehicle: GarageVehicleRecord | null;
  picoToday: PicoYPlacaDayEvaluation | null;
  picoSubtitle: string;
  licenseExpiryDate: string | null;
  licenseEval: EvaluatedExtraDoc;
  licenseSubtitleCompact: string;
  soatExpiryDate: string | null;
  soatDaysRemaining: number | null;
  soatCard: TroppaCardSummary;
  rtmExpiryDate: string | null;
  rtmDaysRemaining: number | null;
  rtmCard: TroppaCardSummary;
  fines: IsolatedFinesResolution | null;
  finesCard: TroppaCardSummary;
  allRisk: IsolatedAllRiskResolution | null;
  allRiskEval: EvaluatedExtraDoc;
  allRiskSubtitleCompact: string;
  oilCard: TroppaCardSummary;
  tiresCard: TroppaCardSummary;
  taxesDueDate: string | null;
  taxesDaysRemaining: number | null;
  taxesCard: TroppaCardSummary;
  commercialValuation: IsolatedCommercialValuationResolution;
  commercialValuationLabel: string;
  consultaFeatureDescriptions: Record<string, string>;
}

export function buildDashboardLiveSnapshot(params: {
  activeVehicle: GarageVehicleRecord | null;
  totalVehiclesCount: number;
  driverDocs: DriverExtraDocs;
  insuranceStore?: InsuranceStoreState | null;
  rtmStore?: RtmPeritajeStoreState | null;
  finesStore?: FinesStoreState | null;
  vehicleHistories?: PersistedVehicleHistory[] | null;
  vehicleIntelligence?: PersistedVehicleIntelligence[] | null;
  premiumHistories?: PremiumVehicleHistoryReport[] | null;
  referenceDate?: Date;
}): DashboardRealVehicleSnapshot {
  const {
    activeVehicle,
    totalVehiclesCount,
    driverDocs,
    insuranceStore,
    rtmStore,
    finesStore,
    vehicleHistories,
    vehicleIntelligence,
    premiumHistories,
    referenceDate = new Date(),
  } = params;

  // 1. Driver License (user-scoped, reconciled with any verified report if user hasn't entered one)
  let verifiedLicenseExpiry: string | null = null;
  if (activeVehicle) {
    const matchedReport = findMatchingPremiumReport(activeVehicle, premiumHistories);
    const summarySection = matchedReport?.sections.find((s) => s.id === 'resumen_vehicular');
    if (summarySection && summarySection.status === 'verified') {
      const licItem = summarySection.fields.find((f) => /licencia/i.test(f.label));
      if (licItem) {
        verifiedLicenseExpiry = extractIsoDateFromText(licItem.value);
      }
    }
  }
  const licenseExpiryDate = pickFresherIsoDate(
    driverDocs.driverLicenseExpiryDate,
    verifiedLicenseExpiry
  );
  const licenseEval = evaluateLicenseDoc(licenseExpiryDate, referenceDate);
  const licenseSubtitleCompact =
    licenseEval.status === 'unconfigured' ? 'Sin configurar.' : licenseEval.subtitle;

  if (!activeVehicle) {
    return {
      vehicle: null,
      picoToday: null,
      picoSubtitle: 'Sin configurar.',
      licenseExpiryDate,
      licenseEval,
      licenseSubtitleCompact,
      soatExpiryDate: null,
      soatDaysRemaining: null,
      soatCard: { subtitle: 'Sin datos.', filledSegments: 0, unconfigured: true, tone: 'lime' },
      rtmExpiryDate: null,
      rtmDaysRemaining: null,
      rtmCard: { subtitle: 'Sin datos.', filledSegments: 0, unconfigured: true, tone: 'lime' },
      fines: null,
      finesCard: {
        subtitle: 'Sin datos.',
        filledSegments: 0,
        unconfigured: true,
        tone: 'lime',
        solid: true,
      },
      allRisk: null,
      allRiskEval: evaluateAnnualPolicyDoc(null, 'Sin configurar.', referenceDate),
      allRiskSubtitleCompact: 'Sin configurar.',
      oilCard: evaluateOilCardSummary(null),
      tiresCard: evaluateTiresCardSummary(null, referenceDate),
      taxesDueDate: null,
      taxesDaysRemaining: null,
      taxesCard: evaluateTaxesCardSummary(null, referenceDate),
      commercialValuation: { marketValueCop: null, fasecoldaCode: null, source: 'none' },
      commercialValuationLabel: 'Sin consultar.',
      consultaFeatureDescriptions: {},
    };
  }

  // Reconcile verified cloud history/premium report fields strictly for this active vehicle
  const matchedPremiumReport = findMatchingPremiumReport(activeVehicle, premiumHistories);
  const matchedHistory = resolveIsolatedVehicleHistoryRecords(
    activeVehicle,
    vehicleHistories,
    vehicleIntelligence
  );

  // Extract verified SOAT / RTM expiry from premium report if newer than local garage
  let reportSoatExpiry: string | null = null;
  let reportRtmExpiry: string | null = null;
  let reportTaxDueDate: string | null = null;
  let reportValuationCop: number | null = null;

  if (matchedPremiumReport) {
    const soatSec = matchedPremiumReport.sections.find((s) => s.id === 'historial_soat');
    if (soatSec && soatSec.status === 'verified') {
      for (const item of soatSec.fields) {
        if (/venc|vigencia|hasta/i.test(item.label)) {
          reportSoatExpiry = pickFresherIsoDate(reportSoatExpiry, extractIsoDateFromText(item.value));
        }
      }
    }
    const rtmSec = matchedPremiumReport.sections.find((s) => s.id === 'historial_tecnomecanica');
    if (rtmSec && rtmSec.status === 'verified') {
      for (const item of rtmSec.fields) {
        if (/venc|vigencia|hasta/i.test(item.label)) {
          reportRtmExpiry = pickFresherIsoDate(reportRtmExpiry, extractIsoDateFromText(item.value));
        }
      }
    }
    const taxSec = matchedPremiumReport.sections.find((s) => s.id === 'impuestos');
    if (taxSec && taxSec.status === 'verified') {
      for (const item of taxSec.fields) {
        if (/venc|fecha|límite/i.test(item.label)) {
          reportTaxDueDate = pickFresherIsoDate(reportTaxDueDate, extractIsoDateFromText(item.value));
        }
      }
    }
    const valSec = matchedPremiumReport.sections.find((s) => s.id === 'avaluo_comercial');
    if (valSec && valSec.status === 'verified') {
      for (const item of valSec.fields) {
        const cop = extractCopAmountFromText(item.value);
        if (cop) {
          reportValuationCop = cop;
          break;
        }
      }
    }
  }

  // 2. Pico y placa (live city + plate + powertrain calculation)
  const picoToday = evaluatePicoYPlacaForDate({
    plate: activeVehicle.plate,
    vehicleType: activeVehicle.profile.vehicle.type,
    powertrain: activeVehicle.meta.powertrain ?? 'combustion',
    cityCode: activeVehicle.meta.city,
    date: referenceDate,
  });
  const picoSubtitle = picoToday.isRestrictedDay ? 'Restricción hoy.' : 'Hoy puedes salir.';

  // 3 & 4. SOAT + Tecnomecánica (isolated vehicle + cloud stores + verified reports)
  const isolatedObl = evaluateIsolatedVehicleObligations({
    vehicle: activeVehicle,
    insuranceStore,
    rtmStore,
    referenceDate,
  });

  const soatExpiryDate = pickFresherIsoDate(isolatedObl.soatExpiryDate, reportSoatExpiry);
  const soatDaysRemaining = computeDaysUntilIsoDate(soatExpiryDate, referenceDate);
  const soatCard: TroppaCardSummary =
    soatExpiryDate === null || soatDaysRemaining === null
      ? { subtitle: 'Sin datos.', filledSegments: 0, unconfigured: true, tone: 'lime' }
      : soatDaysRemaining < 0
        ? {
            subtitle: `Vencido · ${Math.abs(soatDaysRemaining)} d.`,
            filledSegments: 1,
            unconfigured: false,
            tone: 'red',
          }
        : soatDaysRemaining === 0
          ? {
              subtitle: 'Vence hoy.',
              filledSegments: 1,
              unconfigured: false,
              tone: 'red',
            }
          : soatDaysRemaining <= 30
            ? {
                subtitle: `Vigente · ${soatDaysRemaining} días.`,
                filledSegments: computeSegmentedRingFilledCount(soatDaysRemaining, 365),
                unconfigured: false,
                tone: 'amber',
              }
            : {
                subtitle: `Vigente · ${soatDaysRemaining} días.`,
                filledSegments: computeSegmentedRingFilledCount(soatDaysRemaining, 365),
                unconfigured: false,
                tone: 'lime',
              };

  const rtmExpiryDate = pickFresherIsoDate(isolatedObl.rtmExpiryDate, reportRtmExpiry);
  const rtmDaysRemaining = computeDaysUntilIsoDate(rtmExpiryDate, referenceDate);
  const rtmCard: TroppaCardSummary =
    rtmExpiryDate === null || rtmDaysRemaining === null
      ? { subtitle: 'Sin datos.', filledSegments: 0, unconfigured: true, tone: 'lime' }
      : rtmDaysRemaining < 0
        ? {
            subtitle: `Vencida · ${Math.abs(rtmDaysRemaining)} d.`,
            filledSegments: 1,
            unconfigured: false,
            tone: 'red',
          }
        : rtmDaysRemaining === 0
          ? {
              subtitle: 'Vence hoy.',
              filledSegments: 1,
              unconfigured: false,
              tone: 'red',
            }
          : rtmDaysRemaining <= 30
            ? {
                subtitle: `Vigente · ${rtmDaysRemaining} días.`,
                filledSegments: computeSegmentedRingFilledCount(rtmDaysRemaining, 365),
                unconfigured: false,
                tone: 'amber',
              }
            : {
                subtitle: `Vigente · ${rtmDaysRemaining} días.`,
                filledSegments: computeSegmentedRingFilledCount(rtmDaysRemaining, 365),
                unconfigured: false,
                tone: 'lime',
              };

  // 5. Multas (SIMIT)
  const fines = resolveIsolatedVehicleFines(activeVehicle, finesStore);
  const finesCard: TroppaCardSummary = !fines.verified
    ? { subtitle: 'Sin datos.', filledSegments: 0, unconfigured: true, tone: 'lime', solid: true }
    : fines.pendingCount > 0
      ? {
          subtitle: `${fines.pendingCount} pendiente${fines.pendingCount === 1 ? '' : 's'}`,
          filledSegments: 4,
          unconfigured: false,
          tone: 'red',
          solid: true,
        }
      : {
          subtitle: 'Sin multas',
          filledSegments: 10,
          unconfigured: false,
          tone: 'lime',
          solid: true,
        };

  // 6. Seguro todo riesgo (isolated per vehicle)
  const allRisk = resolveIsolatedVehicleAllRiskPolicy({
    vehicle: activeVehicle,
    insuranceStore,
    legacyDriverDocs: driverDocs,
    totalVehiclesCount,
    referenceDate,
  });
  const allRiskEval = allRisk.eval;
  const allRiskSubtitleCompact =
    allRiskEval.status === 'unconfigured' ? 'Sin configurar.' : allRiskEval.subtitle;

  // 7. Mantenimiento (Revisión y aceite + Llantas)
  const oilCard = evaluateOilCardSummary(activeVehicle);
  const tiresCard = evaluateTiresCardSummary(activeVehicle, referenceDate);

  // 8. Impuestos (strictly real dueDate — ZERO fabricated dates)
  const taxesDueDate = pickFresherIsoDate(activeVehicle.meta.taxes.dueDate, reportTaxDueDate);
  const reconciledVehicleForTaxes: GarageVehicleRecord =
    taxesDueDate === activeVehicle.meta.taxes.dueDate
      ? activeVehicle
      : {
          ...activeVehicle,
          meta: {
            ...activeVehicle.meta,
            taxes: {
              ...activeVehicle.meta.taxes,
              dueDate: taxesDueDate,
            },
          },
        };
  const taxesCard = evaluateTaxesCardSummary(reconciledVehicleForTaxes, referenceDate);
  const taxesDaysRemaining = computeDaysUntilIsoDate(taxesDueDate, referenceDate);

  // 9. Avalúo comercial (Fasecolda)
  const baseValuation = resolveIsolatedVehicleCommercialValuation(activeVehicle, vehicleHistories);
  const commercialValuation: IsolatedCommercialValuationResolution =
    baseValuation.marketValueCop !== null
      ? baseValuation
      : reportValuationCop !== null
        ? {
            marketValueCop: reportValuationCop,
            fasecoldaCode: baseValuation.fasecoldaCode,
            source: 'vehicle_history',
          }
        : baseValuation;

  const commercialValuationLabel =
    commercialValuation.marketValueCop !== null
      ? formatCop(commercialValuation.marketValueCop)
      : 'Sin consultar.';

  // Connect the existing lower "Consulta troppa" cards (including Valor del Mercado / Avalúo comercial)
  // with real active-vehicle data without changing any visual layout, size, color, icon, or position.
  const plateClean = normalizeVehiclePlateKey(activeVehicle.plate);
  const consultaFeatureDescriptions: Record<string, string> = {};

  if (commercialValuation.marketValueCop !== null) {
    consultaFeatureDescriptions.mercado = commercialValuation.fasecoldaCode
      ? `Avalúo Fasecolda ${plateClean}: ${formatCop(commercialValuation.marketValueCop)} (cód. ${commercialValuation.fasecoldaCode}).`
      : `Avalúo comercial ${plateClean}: ${formatCop(commercialValuation.marketValueCop)}.`;
  }

  if (fines.verified) {
    consultaFeatureDescriptions.multas =
      fines.pendingCount > 0
        ? `${plateClean}: ${fines.pendingCount} comparendo${fines.pendingCount === 1 ? '' : 's'} pendiente${fines.pendingCount === 1 ? '' : 's'}${fines.pendingAmountCop > 0 ? ` (${formatCop(fines.pendingAmountCop)})` : ''}.`
        : `${plateClean}: sin multas ni comparendos pendientes en SIMIT.`;
  }

  if (soatExpiryDate || rtmExpiryDate) {
    const soatPart = soatExpiryDate ? `SOAT: ${soatCard.subtitle}` : 'SOAT: sin datos.';
    const rtmPart = rtmExpiryDate ? `RTM: ${rtmCard.subtitle}` : 'RTM: sin datos.';
    consultaFeatureDescriptions.costos = `${soatPart} ${rtmPart}`;
  }

  const brandModelLine = [
    activeVehicle.profile.vehicle.brand,
    activeVehicle.meta.line || activeVehicle.profile.vehicle.model,
    activeVehicle.profile.vehicle.year,
  ]
    .filter((s) => Boolean(s && s.trim() && s !== 'Sin confirmar'))
    .join(' ')
    .trim();
  if (brandModelLine) {
    const ccPart = activeVehicle.profile.vehicle.displacementCc
      ? ` · ${activeVehicle.profile.vehicle.displacementCc} cc`
      : '';
    consultaFeatureDescriptions.ficha = `${plateClean}: ${brandModelLine}${ccPart}.`;
  }

  consultaFeatureDescriptions.licencia = `${picoSubtitle} Licencia: ${licenseSubtitleCompact}`;

  if (matchedPremiumReport) {
    const ownersCount = matchedPremiumReport.timeline?.ownershipSummary?.ownersCount;
    if (matchedPremiumReport.timeline?.ownershipSummary?.ownersCountConfirmed && ownersCount !== null) {
      consultaFeatureDescriptions.propietarios = `${plateClean}: ${ownersCount} ${ownersCount === 1 ? 'propietario confirmado' : 'propietarios confirmados'} en historial.`;
    }
    const accSec = matchedPremiumReport.sections.find((s) => s.id === 'accidentes_siniestros');
    if (accSec && accSec.status === 'verified' && accSec.summaryText) {
      consultaFeatureDescriptions.accidentes = `${plateClean}: ${accSec.summaryText}`;
    }
    const legSec = matchedPremiumReport.sections.find((s) => s.id === 'embargos_prendas');
    if (legSec && legSec.status === 'verified' && legSec.summaryText) {
      consultaFeatureDescriptions.legales = `${plateClean}: ${legSec.summaryText}`;
    }
  } else if ((matchedHistory.intelligence?.inconsistencies?.length ?? 0) > 0) {
    consultaFeatureDescriptions.legales = `${plateClean}: registra observaciones verificadas en su historial.`;
  }

  return {
    vehicle: activeVehicle,
    picoToday,
    picoSubtitle,
    licenseExpiryDate,
    licenseEval,
    licenseSubtitleCompact,
    soatExpiryDate,
    soatDaysRemaining,
    soatCard,
    rtmExpiryDate,
    rtmDaysRemaining,
    rtmCard,
    fines,
    finesCard,
    allRisk,
    allRiskEval,
    allRiskSubtitleCompact,
    oilCard,
    tiresCard,
    taxesDueDate,
    taxesDaysRemaining,
    taxesCard,
    commercialValuation,
    commercialValuationLabel,
    consultaFeatureDescriptions,
  };
}

// ============================================================================
// CONFIGURABLE 30 / 15 / 7 / 3 / 1-DAY EXPIRATION NOTIFICATION EVALUATOR
// ============================================================================

export interface ScheduledReminderMilestone {
  moduleId: ExpirationReminderModuleId;
  moduleLabel: string;
  vehicleId: string;
  plate: string;
  dueDate: string;
  daysRemaining: number;
  leadDays: ExpirationReminderLeadDay;
  scheduledDate: string;
  status: 'triggered' | 'scheduled' | 'passed';
}

export interface EvaluatedVehicleExpirationAlert {
  id: string;
  dedupeKey: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  moduleId: ExpirationReminderModuleId;
  category: PersistedVehicleNotification['category'];
  title: string;
  body: string;
  dueDate: string | null;
  daysRemaining: number | null;
  leadDays: number;
  severity: 'green' | 'yellow' | 'red' | 'gray';
  read: boolean;
  createdAt: string;
}

export interface ExpirationNotificationEvaluationResult {
  activeAlerts: EvaluatedVehicleExpirationAlert[];
  persistedPayloads: PersistedVehicleNotification[];
  upcomingMilestones: ScheduledReminderMilestone[];
  unreadCount: number;
}

function matchTriggeredLeadDay(
  daysRemaining: number,
  enabledLeadDays: ExpirationReminderLeadDay[]
): number | null {
  if (daysRemaining <= 0) {
    return enabledLeadDays.length > 0 ? 0 : null;
  }
  const sortedAsc = [...enabledLeadDays].sort((a, b) => a - b);
  for (const lead of sortedAsc) {
    if (daysRemaining <= lead) {
      return lead;
    }
  }
  return null;
}

function mapModuleToNotificationCategory(
  moduleId: ExpirationReminderModuleId
): PersistedVehicleNotification['category'] {
  switch (moduleId) {
    case 'soat':
      return 'soat_expiry';
    case 'tecnomecanica':
      return 'rtm_expiry';
    case 'licencia':
      return 'license_expiry';
    case 'todo_riesgo':
      return 'all_risk_expiry';
    case 'impuestos':
      return 'vehicle_taxes';
    case 'mantenimiento':
      return 'preventive_maintenance';
    case 'pico_y_placa':
      return 'pico_y_placa';
    case 'multas':
      return 'new_fines';
  }
}

/**
 * Evaluates all real expiration dates across the user's vehicles against the user's
 * configurable 30, 15, 7, 3, and 1-day notification preferences.
 * - Strictly linked to `ownerId` (UID) + `vehicleId`.
 * - NEVER fabricates expirations for unconfigured documents.
 * - Preserves `read` status from previously synced cross-device notifications.
 */
export function evaluateConfigurableVehicleExpirationAlerts(params: {
  ownerId: string;
  vehicles: GarageVehicleRecord[];
  activeVehicleId: string | null;
  driverDocs: DriverExtraDocs;
  preferences: ReminderNotificationPreferences;
  insuranceStore?: InsuranceStoreState | null;
  rtmStore?: RtmPeritajeStoreState | null;
  finesStore?: FinesStoreState | null;
  vehicleHistories?: PersistedVehicleHistory[] | null;
  vehicleIntelligence?: PersistedVehicleIntelligence[] | null;
  premiumHistories?: PremiumVehicleHistoryReport[] | null;
  existingNotifications?: PersistedVehicleNotification[] | null;
  referenceDate?: Date;
}): ExpirationNotificationEvaluationResult {
  const {
    ownerId,
    vehicles,
    activeVehicleId,
    driverDocs,
    preferences,
    insuranceStore,
    rtmStore,
    finesStore,
    vehicleHistories,
    vehicleIntelligence,
    premiumHistories,
    existingNotifications = [],
    referenceDate = new Date(),
  } = params;

  const cleanOwnerId = ownerId.trim() || 'guest';
  const enabledLeadDays = sanitizeExpirationLeadDays(preferences.reminderLeadDays);
  const enabledModules = new Set(sanitizeReminderCategories(preferences.reminderCategories));
  const nowIso = referenceDate.toISOString();
  const todayIso = `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(referenceDate.getDate()).padStart(2, '0')}`;

  const existingByDedupe = new Map<string, PersistedVehicleNotification>();
  for (const n of existingNotifications ?? []) {
    if (n.dedupeKey) existingByDedupe.set(n.dedupeKey, n);
  }

  const activeAlerts: EvaluatedVehicleExpirationAlert[] = [];
  const upcomingMilestones: ScheduledReminderMilestone[] = [];
  const seenDedupe = new Set<string>();

  const pushExpirationCheck = (input: {
    vehicleId: string;
    plate: string;
    moduleId: ExpirationReminderModuleId;
    label: string;
    dueDate: string | null;
    extraDetail?: string;
  }) => {
    if (!enabledModules.has(input.moduleId)) return;
    const cleanDue = normalizeIsoDateOnly(input.dueDate);
    if (!cleanDue) return;
    const daysRemaining = computeDaysUntilIsoDate(cleanDue, referenceDate);
    if (daysRemaining === null) return;

    // Record upcoming configured reminder milestones (30, 15, 7, 3, 1 days before dueDate)
    for (const lead of enabledLeadDays) {
      const scheduledDate = addDaysToIsoDate(cleanDue, -lead);
      if (!scheduledDate) continue;
      const status: ScheduledReminderMilestone['status'] =
        daysRemaining <= 0
          ? 'passed'
          : daysRemaining <= lead
            ? 'triggered'
            : 'scheduled';
      upcomingMilestones.push({
        moduleId: input.moduleId,
        moduleLabel: input.label,
        vehicleId: input.vehicleId,
        plate: input.plate,
        dueDate: cleanDue,
        daysRemaining,
        leadDays: lead,
        scheduledDate,
        status,
      });
    }

    const matchedLead = matchTriggeredLeadDay(daysRemaining, enabledLeadDays);
    if (matchedLead === null) return;

    const dedupeKey = `exp_${input.vehicleId}_${input.moduleId}_${cleanDue}_d${matchedLead}`.slice(
      0,
      120
    );
    if (seenDedupe.has(dedupeKey)) return;
    seenDedupe.add(dedupeKey);

    const existing = existingByDedupe.get(dedupeKey);
    const severity: EvaluatedVehicleExpirationAlert['severity'] =
      daysRemaining <= 3 ? 'red' : daysRemaining <= 15 ? 'yellow' : 'yellow';

    const title =
      daysRemaining < 0
        ? `${input.label} vencido · ${input.plate}`
        : daysRemaining === 0
          ? `${input.label} vence hoy · ${input.plate}`
          : `${input.label} vence en ${daysRemaining} ${daysRemaining === 1 ? 'día' : 'días'} · ${input.plate}`;

    const dueLabel = formatShortDisplayDate(cleanDue);
    const body =
      daysRemaining < 0
        ? `Tu ${input.label} (${input.plate}) venció el ${dueLabel} (hace ${Math.abs(daysRemaining)} ${Math.abs(daysRemaining) === 1 ? 'día' : 'días'}).${input.extraDetail ? ` ${input.extraDetail}` : ''}`
        : daysRemaining === 0
          ? `Tu ${input.label} (${input.plate}) vence hoy (${dueLabel}). Renuévalo para evitar sanciones.${input.extraDetail ? ` ${input.extraDetail}` : ''}`
          : `Recordatorio ${matchedLead} ${matchedLead === 1 ? 'día' : 'días'} antes: tu ${input.label} (${input.plate}) vence el ${dueLabel}.${input.extraDetail ? ` ${input.extraDetail}` : ''}`;

    activeAlerts.push({
      id: existing?.id || `ntf_${dedupeKey}`.slice(0, 120),
      dedupeKey,
      ownerId: cleanOwnerId,
      vehicleId: input.vehicleId,
      plate: input.plate,
      moduleId: input.moduleId,
      category: mapModuleToNotificationCategory(input.moduleId),
      title: title.slice(0, 120),
      body: body.slice(0, 400),
      dueDate: cleanDue,
      daysRemaining,
      leadDays: matchedLead,
      severity,
      read: Boolean(existing?.read),
      createdAt: existing?.createdAt || nowIso,
    });
  };

  let licenseEvaluated = false;

  for (const veh of vehicles) {
    const snap = buildDashboardLiveSnapshot({
      activeVehicle: veh,
      totalVehiclesCount: vehicles.length,
      driverDocs,
      insuranceStore,
      rtmStore,
      finesStore,
      vehicleHistories,
      vehicleIntelligence,
      premiumHistories,
      referenceDate,
    });
    const plate = normalizeVehiclePlateKey(veh.plate);

    // 1. SOAT
    pushExpirationCheck({
      vehicleId: veh.id,
      plate,
      moduleId: 'soat',
      label: 'SOAT',
      dueDate: snap.soatExpiryDate,
    });

    // 2. Tecnomecánica
    pushExpirationCheck({
      vehicleId: veh.id,
      plate,
      moduleId: 'tecnomecanica',
      label: 'Tecnomecánica',
      dueDate: snap.rtmExpiryDate,
    });

    // 3. Seguro todo riesgo
    pushExpirationCheck({
      vehicleId: veh.id,
      plate,
      moduleId: 'todo_riesgo',
      label: 'Seguro todo riesgo',
      dueDate: snap.allRisk?.expiryDate ?? null,
      extraDetail: snap.allRisk?.insurer ? `Aseguradora: ${snap.allRisk.insurer}.` : undefined,
    });

    // 4. Impuestos (ONLY when a real unpaid dueDate exists)
    if (veh.meta.taxes.status !== 'paid' && veh.meta.taxes.status !== 'exempt') {
      pushExpirationCheck({
        vehicleId: veh.id,
        plate,
        moduleId: 'impuestos',
        label: `Impuesto ${veh.meta.taxes.year}`,
        dueDate: snap.taxesDueDate,
      });
    }

    // 5. Mantenimiento y llantas (all active reminders with a real dueDate)
    for (const rem of veh.meta.maintenanceReminders) {
      if (rem.completedAt || !rem.dueDate) continue;
      pushExpirationCheck({
        vehicleId: veh.id,
        plate,
        moduleId: 'mantenimiento',
        label: rem.title.trim() || 'Mantenimiento',
        dueDate: rem.dueDate,
      });
    }

    // 6. Licencia de conducción (personal driver doc linked to active/primary vehicle)
    const isLicenseAnchorVehicle =
      !licenseEvaluated &&
      (veh.id === activeVehicleId || (!activeVehicleId && veh === vehicles[0]));
    if (isLicenseAnchorVehicle && snap.licenseExpiryDate) {
      licenseEvaluated = true;
      pushExpirationCheck({
        vehicleId: veh.id,
        plate,
        moduleId: 'licencia',
        label: 'Licencia de conducción',
        dueDate: snap.licenseExpiryDate,
        extraDetail: driverDocs.driverLicenseCategory
          ? `Categoría ${driverDocs.driverLicenseCategory}.`
          : undefined,
      });
    }

    // 7. Pico y placa today (only if restricted today & enabled)
    if (enabledModules.has('pico_y_placa') && snap.picoToday?.isRestrictedDay) {
      const dedupeKey = `pico_${veh.id}_${todayIso}`.slice(0, 120);
      if (!seenDedupe.has(dedupeKey)) {
        seenDedupe.add(dedupeKey);
        const existing = existingByDedupe.get(dedupeKey);
        activeAlerts.push({
          id: existing?.id || `ntf_${dedupeKey}`.slice(0, 120),
          dedupeKey,
          ownerId: cleanOwnerId,
          vehicleId: veh.id,
          plate,
          moduleId: 'pico_y_placa',
          category: 'pico_y_placa',
          title: `Pico y placa hoy · ${plate}`.slice(0, 120),
          body: `${snap.picoToday.detail} Horario: ${snap.picoToday.scheduleLabel}.`.slice(0, 400),
          dueDate: todayIso,
          daysRemaining: 0,
          leadDays: 0,
          severity: 'yellow',
          read: Boolean(existing?.read),
          createdAt: existing?.createdAt || nowIso,
        });
      }
    }

    // 8. Multas pendientes verificadas (only if verified & pending > 0)
    if (enabledModules.has('multas') && snap.fines?.verified && snap.fines.pendingCount > 0) {
      const dedupeKey = `fines_${veh.id}_cnt${snap.fines.pendingCount}`.slice(0, 120);
      if (!seenDedupe.has(dedupeKey)) {
        seenDedupe.add(dedupeKey);
        const existing = existingByDedupe.get(dedupeKey);
        const amountNote =
          snap.fines.pendingAmountCop > 0
            ? ` Saldo pendiente estimado: ${formatCop(snap.fines.pendingAmountCop)}.`
            : '';
        activeAlerts.push({
          id: existing?.id || `ntf_${dedupeKey}`.slice(0, 120),
          dedupeKey,
          ownerId: cleanOwnerId,
          vehicleId: veh.id,
          plate,
          moduleId: 'multas',
          category: 'new_fines',
          title: `${snap.fines.pendingCount} ${snap.fines.pendingCount === 1 ? 'multa pendiente' : 'multas pendientes'} · ${plate}`.slice(
            0,
            120
          ),
          body: `Se registran infracciones pendientes en SIMIT para ${plate}.${amountNote}`.slice(
            0,
            400
          ),
          dueDate: null,
          daysRemaining: null,
          leadDays: 0,
          severity: 'red',
          read: Boolean(existing?.read),
          createdAt: existing?.createdAt || nowIso,
        });
      }
    }
  }

  // Sort active alerts: unread first, red before yellow, soonest expiration first
  const sevWeight = (s: EvaluatedVehicleExpirationAlert['severity']) =>
    s === 'red' ? 0 : s === 'yellow' ? 1 : s === 'green' ? 2 : 3;

  activeAlerts.sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    const sw = sevWeight(a.severity) - sevWeight(b.severity);
    if (sw !== 0) return sw;
    const da = a.daysRemaining ?? 9999;
    const db = b.daysRemaining ?? 9999;
    return da - db;
  });

  upcomingMilestones.sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));

  const persistedPayloads: PersistedVehicleNotification[] = activeAlerts.map((a) => ({
    id: a.id,
    ownerId: a.ownerId,
    vehicleId: a.vehicleId,
    category: a.category,
    dedupeKey: a.dedupeKey,
    title: a.title,
    body: a.body,
    severity: a.severity,
    read: a.read,
    dueDate: a.dueDate ?? undefined,
    leadDays: a.leadDays,
    createdAt: a.createdAt,
  }));

  const unreadCount = activeAlerts.filter((a) => !a.read).length;

  return {
    activeAlerts,
    persistedPayloads,
    upcomingMilestones,
    unreadCount,
  };
}
