import type { GarageVehicleRecord } from './garageLogic.ts';
import { formatCop, formatKm } from './vehicleLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';
import type {
  IntelligenceCompleteness,
  IntelligenceStatusBreakdown,
  IntelligenceVerificationStatus,
  ProviderExecutionTrace,
  ProviderInconsistency,
  UnifiedVehicleIntelligence,
} from './vehicleIntelligenceTypes.ts';
import {
  computeRetentionExpiryIso,
  isRecordExpired,
  PROVIDER_RETENTION_POLICIES,
  sanitizeFirestoreDocId,
  sanitizePlateForCloud,
} from './cloudPersistenceLogic.ts';
import { LEY_1581_CONSENT_VERSION } from './vehicleLookupLogic.ts';

// ============================================================================
// 16 MANDATORY SECTIONS OF "HISTORIAL VEHICULAR PREMIUM"
// ============================================================================

export type PremiumHistorySectionId =
  | 'resumen_vehicular'
  | 'ficha_tecnica'
  | 'historial_propietarios'
  | 'historial_traspasos'
  | 'accidentes_siniestros'
  | 'perdidas_totales'
  | 'reparaciones_indemnizadas'
  | 'embargos_prendas'
  | 'limitaciones_propiedad'
  | 'historial_soat'
  | 'historial_tecnomecanica'
  | 'multas_comparendos'
  | 'impuestos'
  | 'avaluo_comercial'
  | 'financiacion'
  | 'historial_kilometraje';

export const PREMIUM_HISTORY_SECTION_ORDER: readonly PremiumHistorySectionId[] = [
  'resumen_vehicular',
  'ficha_tecnica',
  'historial_propietarios',
  'historial_traspasos',
  'accidentes_siniestros',
  'perdidas_totales',
  'reparaciones_indemnizadas',
  'embargos_prendas',
  'limitaciones_propiedad',
  'historial_soat',
  'historial_tecnomecanica',
  'multas_comparendos',
  'impuestos',
  'avaluo_comercial',
  'financiacion',
  'historial_kilometraje',
] as const;

export interface PremiumHistoryFieldItem {
  label: string;
  value: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger';
}

export interface PremiumHistoryRecordRow {
  id: string;
  title: string;
  subtitle?: string;
  date?: string;
  badge?: string;
  badgeTone?: 'neutral' | 'positive' | 'warning' | 'danger';
  meta?: string;
}

export interface PremiumHistorySection {
  id: PremiumHistorySectionId;
  title: string;
  status: IntelligenceVerificationStatus;
  /**
   * True ONLY when an authorized provider explicitly confirmed absence of risk/alerts.
   * False when a risk/alert was confirmed present.
   * Null when unknown, empty without confirmation, unavailable, or query_error.
   * NEVER treat null as favorable.
   */
  confirmedClear: boolean | null;
  sourceLabel: string;
  consultedAt: string | null;
  updatedAt: string | null;
  summaryText: string;
  /** Explicit truth notice whenever data is unavailable, stale, partial, or errored */
  cautionNotice: string | null;
  fields: PremiumHistoryFieldItem[];
  records: PremiumHistoryRecordRow[];
}

export interface PremiumHistoryProviderRetention {
  providerId: string;
  retentionPolicyDays: number;
  expiresAt: string;
  policyNote: string;
}

export interface PremiumHistoryProviderSummary {
  providerId: string;
  providerName: string;
  status: IntelligenceVerificationStatus;
  fromCache: boolean;
  consultedAt: string;
  updatedAt: string | null;
  message: string;
}

export interface PremiumHistoryInconsistencySummary {
  id: string;
  fieldLabel: string;
  severity: 'info' | 'warning' | 'critical';
  summary: string;
}

// ============================================================================
// CHRONOLOGICAL VEHICLE LIFECYCLE TIMELINE (10 EVENT CATEGORIES)
// ============================================================================

export type VehicleTimelineEventCategory =
  | 'matricula_inicial'
  | 'cambio_propietario'
  | 'traspaso'
  | 'accidente'
  | 'siniestro'
  | 'constitucion_prenda'
  | 'levantamiento_prenda'
  | 'revision_tecnomecanica'
  | 'expedicion_seguro'
  | 'otro_tramite';

export const VEHICLE_TIMELINE_CATEGORY_ORDER: readonly VehicleTimelineEventCategory[] = [
  'matricula_inicial',
  'cambio_propietario',
  'traspaso',
  'accidente',
  'siniestro',
  'constitucion_prenda',
  'levantamiento_prenda',
  'revision_tecnomecanica',
  'expedicion_seguro',
  'otro_tramite',
] as const;

export const VEHICLE_TIMELINE_CATEGORY_LABELS: Record<VehicleTimelineEventCategory, string> = {
  matricula_inicial: 'Matrícula inicial',
  cambio_propietario: 'Cambio de propietario',
  traspaso: 'Traspaso',
  accidente: 'Accidente',
  siniestro: 'Siniestro',
  constitucion_prenda: 'Constitución de prenda',
  levantamiento_prenda: 'Levantamiento de prenda',
  revision_tecnomecanica: 'Revisión tecnomecánica',
  expedicion_seguro: 'Expedición de seguro',
  otro_tramite: 'Otro trámite registrado',
};

export interface VehicleTimelineEvent {
  id: string;
  category: VehicleTimelineEventCategory;
  categoryLabel: string;
  /** Normalized YYYY-MM-DD date when confirmed by source; null when undated */
  date: string | null;
  /** Human-friendly date (DD/MM/YYYY) or 'Fecha no reportada' */
  displayDate: string;
  title: string;
  description: string;
  sourceLabel: string;
  verificationStatus: IntelligenceVerificationStatus;
  severityTone: 'neutral' | 'positive' | 'warning' | 'danger';
  meta?: string;
}

export interface ConfirmedOwnerTenureItem {
  order: number;
  label: string;
  ownerCategory: 'persona_natural' | 'persona_juridica' | 'no_especificado';
  isCurrent: boolean;
  acquisitionDate: string | null;
  endDate: string | null;
  /** Populated ONLY when explicitly confirmed by provider or computed from two confirmed dates */
  durationLabel: string | null;
  durationConfirmed: boolean;
  sourceLabel: string;
  verificationStatus: IntelligenceVerificationStatus;
}

export interface TimelineOwnershipSummary {
  /** True ONLY when an authorized provider confirmed ownersCount with verified/stale status */
  ownersCountConfirmed: boolean;
  ownersCount: number | null;
  ownershipChangesCount: number | null;
  sourceLabel: string;
  verificationStatus: IntelligenceVerificationStatus;
  consultedAt: string | null;
  tenures: ConfirmedOwnerTenureItem[];
  privacyNotice: string;
}

export interface VehicleLifecycleTimeline {
  events: VehicleTimelineEvent[];
  totalEventsCount: number;
  datedEventsCount: number;
  undatedEventsCount: number;
  ownershipSummary: TimelineOwnershipSummary;
  availableCategories: VehicleTimelineEventCategory[];
  thirdPartyPiiProtected: true;
  generatedAt: string;
  notice: string | null;
}

export type PremiumPdfReportStatus =
  | 'pending'
  | 'processing'
  | 'completed'
  | 'partial'
  | 'failed';

export interface PremiumHistoryPdfRef {
  reportNumber: string;
  fileName: string;
  storagePath: string;
  storageBackend: 'firebase_storage' | 'server_private_vault';
  sizeBytes: number;
  sha256Hex: string;
  verificationCode: string;
  expiresAt: string;
  /** Report lifecycle state: pending | processing | completed | partial | failed */
  status?: PremiumPdfReportStatus;
  /** True ONLY when the real PDF file has been verified to exist in private storage or verified buffer */
  fileExists?: boolean;
  /** True when user explicitly saved the report into "Mis documentos" */
  savedToMyDocuments?: boolean;
  /** Non-PII public QR verification URL (never exposes private download links) */
  verificationUrl?: string | null;
  /** Transient signed URL for current session only — NEVER written to Firestore */
  temporaryUrl?: string | null;
}

export interface PremiumVehicleHistoryReport {
  id: string;
  reportId: string;
  vehicleId: string;
  plate: string;
  vehicleType: 'carro' | 'moto';
  brand: string;
  line: string;
  model: string;
  year: string;
  color: string;
  sideImageStoragePath: string | null;
  sideImageUrl: string | null;
  consultedAt: string;
  updatedAtSource: string;
  completeness: IntelligenceCompleteness;
  isPartial: boolean;
  overallStatus: IntelligenceVerificationStatus;
  statusBreakdown: IntelligenceStatusBreakdown;
  effectiveRetentionDays: number;
  expiresAt: string;
  thirdPartyPiiProtected: true;
  providerRetentions: PremiumHistoryProviderRetention[];
  providers: PremiumHistoryProviderSummary[];
  inconsistencies: PremiumHistoryInconsistencySummary[];
  sections: PremiumHistorySection[];
  /** Chronological timeline of vehicle life events persisted with the user's history */
  timeline: VehicleLifecycleTimeline;
  /** Automatically generated private A4 corporate PDF reference (stored in private cloud) */
  pdfReport?: PremiumHistoryPdfRef | null;
  /** True when generated from an authorized VehicleIntelligenceService query (PlacApi/Verifik) */
  isAuthorizedConsultation: boolean;
  consentVersion: string;
  createdAt?: string;
}

export const LOCAL_PREMIUM_HISTORIES_STORAGE_KEY = 'troppa_premium_vehicle_histories_v1';

// ============================================================================
// SAFE STRING / PII SCRUBBING HELPERS (LEY 1581 DE 2012)
// ============================================================================

const THIRD_PARTY_PII_PATTERNS: RegExp[] = [
  /\b(?:C\.?C\.?|C[EÉ]DULA(?:\s+DE\s+CIUDADAN[IÍ]A)?|NIT|RUT|PASAPORTE|PAS|TI|CE|DOC(?:UMENTO)?|IDENTIFICACI[OÓ]N|ID)\s*[:#-]?\s*[0-9][0-9.\-]{4,17}[0-9]\b/gi,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
];

function cleanStr(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  let out = value.trim().replace(/\s+/g, ' ');
  for (const rx of THIRD_PARTY_PII_PATTERNS) {
    out = out.replace(rx, '[Documento protegido]');
  }
  return out.slice(0, maxLen);
}

function cleanOptionalDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, 40);
}

export function formatHistoryDisplayDate(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha registrada';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso.slice(0, 16);
  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function formatHistoryShortDate(iso: string | null | undefined): string {
  if (!iso) return 'Sin fecha';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso.slice(0, 10);
  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 10);
  }
}

export function describeVerificationStatus(status: IntelligenceVerificationStatus): {
  label: string;
  shortLabel: string;
  tone: 'positive' | 'warning' | 'neutral' | 'danger';
} {
  switch (status) {
    case 'verified':
      return { label: 'Verificado', shortLabel: 'Verificado', tone: 'positive' };
    case 'stale':
      return { label: 'Desactualizado', shortLabel: 'Desactualizado', tone: 'warning' };
    case 'query_error':
      return { label: 'Error de consulta', shortLabel: 'Error', tone: 'danger' };
    case 'unavailable':
    default:
      return { label: 'No disponible', shortLabel: 'No disponible', tone: 'neutral' };
  }
}

function isTotalLossClaim(tipo: string | null, descripcion: string | null): boolean {
  const combined = `${tipo ?? ''} ${descripcion ?? ''}`.toLowerCase();
  return (
    combined.includes('pérdida total') ||
    combined.includes('perdida total') ||
    combined.includes('daño total') ||
    combined.includes('dano total') ||
    combined.includes('hurto total') ||
    combined.includes('total loss')
  );
}

const TIMELINE_CATEGORY_SORT_PRIORITY: Record<VehicleTimelineEventCategory, number> = {
  matricula_inicial: 1,
  cambio_propietario: 2,
  traspaso: 3,
  constitucion_prenda: 4,
  expedicion_seguro: 5,
  revision_tecnomecanica: 6,
  otro_tramite: 7,
  accidente: 8,
  siniestro: 9,
  levantamiento_prenda: 10,
};

const VALID_TIMELINE_CATEGORIES = new Set<string>(VEHICLE_TIMELINE_CATEGORY_ORDER);

function normalizeTimelineDate(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // ISO YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    }
  }

  // YYYY/MM/DD
  const ymdSlashMatch = /^(\d{4})\/(\d{2})\/(\d{2})$/.exec(trimmed);
  if (ymdSlashMatch) {
    const y = Number(ymdSlashMatch[1]);
    const m = Number(ymdSlashMatch[2]);
    const d = Number(ymdSlashMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${ymdSlashMatch[1]}-${ymdSlashMatch[2]}-${ymdSlashMatch[3]}`;
    }
  }

  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getUTCFullYear();
    if (y >= 1900 && y <= 2100) {
      return dt.toISOString().slice(0, 10);
    }
  }

  return null;
}

function parseTimelineDateMs(normalizedDate: string | null): number | null {
  if (!normalizedDate) return null;
  const parsed = Date.parse(`${normalizedDate}T00:00:00.000Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Deterministically calculates ownership duration ONLY when BOTH start and end dates
 * are confirmed valid dates. Never invents durations when dates are missing.
 */
function computeConfirmedDurationLabel(
  startDate: string | null,
  endDate: string | null
): string | null {
  const startNorm = normalizeTimelineDate(startDate);
  const endNorm = normalizeTimelineDate(endDate);
  if (!startNorm || !endNorm) return null;
  const startMs = parseTimelineDateMs(startNorm);
  const endMs = parseTimelineDateMs(endNorm);
  if (startMs === null || endMs === null || endMs < startMs) return null;

  const totalDays = Math.floor((endMs - startMs) / 86_400_000);
  if (totalDays === 0) return 'Menos de 1 día';
  const years = Math.floor(totalDays / 365);
  const remAfterYears = totalDays % 365;
  const months = Math.floor(remAfterYears / 30);
  const days = remAfterYears % 30;

  const parts: string[] = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'año' : 'años'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'mes' : 'meses'}`);
  if (parts.length === 0 && days > 0) parts.push(`${days} ${days === 1 ? 'día' : 'días'}`);
  return parts.join(' y ') || `${totalDays} días`;
}

function classifyClaimTimelineCategory(
  tipo: string | null,
  descripcion: string | null,
  amparo: string | null,
  perdidaTotal: boolean
): 'accidente' | 'siniestro' {
  if (perdidaTotal || isTotalLossClaim(tipo, descripcion)) {
    return 'siniestro';
  }
  const combined = `${tipo ?? ''} ${descripcion ?? ''} ${amparo ?? ''}`.toLowerCase();
  if (/hurto|robo|incendio|terremoto|inundaci[oó]n|terrorismo/i.test(combined)) {
    return 'siniestro';
  }
  if (
    /choque|colisi[oó]n|accidente|volcamiento|impacto|atropello|da[ñn]o parcial|golpe/i.test(
      combined
    )
  ) {
    return 'accidente';
  }
  return 'siniestro';
}

function classifyTramiteTimelineCategory(
  tipo: string,
  detalle: string | null
): VehicleTimelineEventCategory {
  const combined = `${tipo} ${detalle ?? ''}`.toLowerCase();
  if (/matr[ií]cula\s+inicial|registro\s+inicial|inscripci[oó]n\s+inicial/i.test(combined)) {
    return 'matricula_inicial';
  }
  if (/traspaso|transferencia\s+de\s+propiedad/i.test(combined)) {
    return 'traspaso';
  }
  if (/prenda/i.test(combined)) {
    if (/levantamiento|cancelaci[oó]n|extinci[oó]n|paz\s+y\s+salvo|liberaci[oó]n/i.test(combined)) {
      return 'levantamiento_prenda';
    }
    return 'constitucion_prenda';
  }
  return 'otro_tramite';
}

function buildEmptyTimeline(generatedAt: string): VehicleLifecycleTimeline {
  return {
    events: [],
    totalEventsCount: 0,
    datedEventsCount: 0,
    undatedEventsCount: 0,
    ownershipSummary: {
      ownersCountConfirmed: false,
      ownersCount: null,
      ownershipChangesCount: null,
      sourceLabel: 'Verifik / PlacAPI (sin confirmación)',
      verificationStatus: 'unavailable',
      consultedAt: null,
      tenures: [],
      privacyNotice:
        'Protección de datos personales (Ley 1581 de 2012): nunca se muestran nombres ni documentos de identidad de terceros.',
    },
    availableCategories: [],
    thirdPartyPiiProtected: true,
    generatedAt,
    notice:
      'Aún no hay acontecimientos cronológicos verificados para este vehículo. Ejecuta una consulta autorizada en PlacAPI + Verifik para construir la línea de tiempo.',
  };
}

// ============================================================================
// CORE BUILDER: CONSOLIDATES VehicleIntelligenceService (PlacAPI + Verifik) + GARAGE
// ============================================================================

export function buildPremiumVehicleHistoryReport(params: {
  plate: string;
  vehicle?: GarageVehicleRecord | null;
  intelligence?: UnifiedVehicleIntelligence | null;
  bundle?: PlacApiFullBundle | null;
  nowIso?: string;
}): PremiumVehicleHistoryReport {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const vehicle = params.vehicle ?? null;
  const intel = params.intelligence ?? params.bundle?.intelligence ?? null;
  const bundle = params.bundle ?? null;

  const cleanPlate =
    sanitizePlateForCloud(intel?.plate || bundle?.plate || params.plate || vehicle?.plate) ||
    cleanStr(params.plate || vehicle?.plate, 6).toUpperCase();

  const consultedAt = intel?.consultedAt || bundle?.consultedAt || nowIso;
  const updatedAtSource = intel?.updatedAt || bundle?.consultedAt || consultedAt;

  const isAuthorizedConsultation = Boolean(intel || bundle);

  const reportId = sanitizeFirestoreDocId(
    intel?.reportId || bundle?.reportId || `hvp_${cleanPlate}_${Date.now().toString(36)}`,
    'hvp'
  );

  const vehicleType: 'carro' | 'moto' =
    bundle?.vehicle.tipoVehiculoDetectado === 'moto'
      ? 'moto'
      : bundle?.vehicle.tipoVehiculoDetectado === 'carro'
        ? 'carro'
        : vehicle?.profile.vehicle.type === 'moto'
          ? 'moto'
          : 'carro';

  const brand =
    cleanStr(intel?.identity.brand.value, 60) ||
    cleanStr(bundle?.vehicle.marca, 60) ||
    cleanStr(vehicle?.profile.vehicle.brand, 60) ||
    'No reportada';
  const line =
    cleanStr(intel?.identity.line.value, 60) ||
    cleanStr(bundle?.vehicle.linea, 60) ||
    cleanStr(vehicle?.meta.line, 60) ||
    'No reportada';
  const model =
    cleanStr(vehicle?.profile.vehicle.model, 60) ||
    cleanStr(bundle?.vehicle.linea, 60) ||
    (line !== 'No reportada' ? line : 'No reportado');
  const year =
    cleanStr(intel?.identity.modelYear.value, 8) ||
    cleanStr(bundle?.vehicle.modelo, 8) ||
    cleanStr(vehicle?.profile.vehicle.year, 8) ||
    'No reportado';
  const color =
    cleanStr(intel?.identity.color.value, 40) ||
    cleanStr(bundle?.vehicle.color, 40) ||
    cleanStr(vehicle?.meta.color, 40) ||
    'No reportado';

  const effectiveRetentionDays = Math.max(
    1,
    Math.min(
      PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays,
      Math.round(
        intel?.retention.effectiveRetentionDays ?? PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays
      )
    )
  );
  const consultedAtMs = Date.parse(consultedAt);
  const safeConsultedAtMs = Number.isFinite(consultedAtMs) ? consultedAtMs : Date.now();
  const expiresAt =
    intel?.retention.expiresAt || computeRetentionExpiryIso(effectiveRetentionDays, safeConsultedAtMs);

  const providerRetentions: PremiumHistoryProviderRetention[] = (
    intel?.retention.byProvider ?? []
  )
    .slice(0, 10)
    .map((r) => ({
      providerId: cleanStr(r.providerId, 40) || 'provider',
      retentionPolicyDays: Math.max(1, Math.min(90, Math.round(r.retentionPolicyDays || 30))),
      expiresAt: cleanStr(r.expiresAt, 40) || expiresAt,
      policyNote: cleanStr(r.policyNote, 240),
    }));

  const providers: PremiumHistoryProviderSummary[] = (intel?.providers ?? [])
    .slice(0, 10)
    .map((p: ProviderExecutionTrace) => ({
      providerId: cleanStr(p.providerId, 40) || 'provider',
      providerName: cleanStr(p.providerName, 120) || 'Proveedor autorizado',
      status: p.status,
      fromCache: Boolean(p.fromCache),
      consultedAt: cleanStr(p.consultedAt, 40) || consultedAt,
      updatedAt: cleanOptionalDate(p.updatedAt),
      message: cleanStr(p.message, 220),
    }));

  const inconsistencies: PremiumHistoryInconsistencySummary[] = (intel?.inconsistencies ?? [])
    .slice(0, 20)
    .map((inc: ProviderInconsistency, idx: number) => ({
      id: cleanStr(inc.id, 60) || `inc_${idx}`,
      fieldLabel: cleanStr(inc.label, 80) || 'Campo vehicular',
      severity: inc.severity,
      summary: cleanStr(inc.summary, 240),
    }));

  // --------------------------------------------------------------------------
  // BUILD ALL 16 SECTIONS WITH STRICT TRUTHFULNESS & SOURCE ATTRIBUTION
  // --------------------------------------------------------------------------

  const placTrace = intel?.providers.find((p) => p.providerId === 'placapi') ?? null;
  const verifikTrace = intel?.providers.find((p) => p.providerId === 'verifik') ?? null;

  // --- 2. Ficha técnica ---
  const specsHasAuthorized = Boolean(
    intel &&
      (intel.identity.brand.value ||
        intel.identity.line.value ||
        intel.identity.modelYear.value ||
        intel.identity.vehicleClass.value)
  );
  const specsHasGarageVerified = Boolean(
    vehicle &&
      (vehicle.profile.vehicle.brand ||
        vehicle.meta.line ||
        vehicle.profile.vehicle.year ||
        vehicle.meta.color)
  );
  const fichaStatus: IntelligenceVerificationStatus = specsHasAuthorized
    ? intel!.identity.brand.verificationStatus === 'stale'
      ? 'stale'
      : 'verified'
    : placTrace?.status === 'query_error'
      ? 'query_error'
      : specsHasGarageVerified && vehicle?.meta.specsStatus === 'verified'
        ? 'verified'
        : 'unavailable';

  const fichaSource = specsHasAuthorized
    ? intel!.identity.brand.sourceLabel || 'PlacAPI / RUNT'
    : specsHasGarageVerified
      ? vehicle?.meta.specsStatus === 'verified'
        ? 'Perfil verificado en Troppa'
        : 'Registro manual del vehículo en Troppa'
      : placTrace?.providerName || 'PlacAPI / RUNT';
  const fichaConsultedAt = specsHasAuthorized
    ? intel!.identity.brand.consultedAt
    : vehicle?.meta.specsCheckedAt || (isAuthorizedConsultation ? consultedAt : null);

  const fichaFields: PremiumHistoryFieldItem[] = [
    { label: 'Placa', value: cleanPlate || 'No reportada' },
    { label: 'Marca', value: brand },
    { label: 'Línea', value: line },
    { label: 'Modelo / Versión', value: model },
    { label: 'Año', value: year },
    { label: 'Color', value: color },
    {
      label: 'Clase de vehículo',
      value:
        cleanStr(intel?.identity.vehicleClass.value, 60) ||
        cleanStr(bundle?.vehicle.claseVehiculo, 60) ||
        cleanStr(vehicle?.meta.vehicleClassLabel, 60) ||
        'No reportada',
    },
    {
      label: 'Servicio',
      value:
        cleanStr(intel?.identity.serviceType.value, 40) ||
        cleanStr(bundle?.vehicle.tipoServicio, 40) ||
        (vehicle?.meta.serviceType === 'publico'
          ? 'Público'
          : vehicle?.meta.serviceType === 'particular'
            ? 'Particular'
            : 'No reportado'),
    },
    {
      label: 'Carrocería',
      value:
        cleanStr(intel?.identity.bodywork.value, 60) ||
        cleanStr(bundle?.vehicle.carroceria, 60) ||
        cleanStr(vehicle?.meta.bodywork, 60) ||
        'No reportada',
    },
    {
      label: 'Combustible',
      value:
        cleanStr(intel?.identity.fuelType.value, 40) ||
        cleanStr(bundle?.vehicle.combustible, 40) ||
        cleanStr(vehicle?.meta.fuelType, 40) ||
        'No reportado',
    },
    {
      label: 'Cilindraje',
      value:
        intel?.identity.displacementCc.value !== null &&
        intel?.identity.displacementCc.value !== undefined
          ? `${intel.identity.displacementCc.value} cc`
          : bundle?.vehicle.cilindraje !== null && bundle?.vehicle.cilindraje !== undefined
            ? `${bundle.vehicle.cilindraje} cc`
            : cleanStr(vehicle?.profile.vehicle.displacementCc, 24) || 'No reportado',
    },
    {
      label: 'Estado RUNT',
      value:
        cleanStr(intel?.identity.vehicleStatus.value, 40) ||
        cleanStr(bundle?.vehicle.estadoVehiculo, 40) ||
        cleanStr(vehicle?.meta.authorizedTechnicalInfo?.estadoVehiculo, 40) ||
        'No verificado',
    },
    {
      label: 'Fecha de matrícula',
      value:
        cleanStr(intel?.identity.initialRegistrationDate.value, 24) ||
        cleanStr(bundle?.vehicle.fechaMatricula, 24) ||
        cleanStr(vehicle?.meta.authorizedTechnicalInfo?.fechaMatricula, 24) ||
        'No reportada',
    },
    {
      label: 'Organismo de tránsito',
      value:
        cleanStr(intel?.identity.transitAuthority.value, 100) ||
        cleanStr(bundle?.vehicle.organismoTransito, 100) ||
        cleanStr(vehicle?.meta.authorizedTechnicalInfo?.organismoTransito, 100) ||
        'No reportado',
    },
    {
      label: 'VIN (protegido)',
      value:
        cleanStr(intel?.identity.maskedVin.value, 32) ||
        cleanStr(bundle?.vehicle.maskedVin, 32) ||
        cleanStr(vehicle?.meta.authorizedTechnicalInfo?.maskedVin, 32) ||
        'No reportado',
    },
  ];

  const sectionFichaTecnica: PremiumHistorySection = {
    id: 'ficha_tecnica',
    title: 'Ficha técnica',
    status: fichaStatus,
    confirmedClear: fichaStatus === 'verified' ? true : null,
    sourceLabel: fichaSource,
    consultedAt: fichaConsultedAt,
    updatedAt: intel?.identity.brand.updatedAt ?? fichaConsultedAt,
    summaryText:
      fichaStatus === 'verified'
        ? `Especificaciones técnicas consolidadas para ${cleanPlate} (${brand} ${line} ${year}).`
        : fichaStatus === 'query_error'
          ? 'No fue posible validar la ficha técnica RUNT en este intento por error del proveedor.'
          : 'Aún no se ha ejecutado una validación RUNT autorizada para completar la ficha técnica.',
    cautionNotice:
      fichaStatus === 'verified'
        ? null
        : 'Los campos marcados como "No reportado" requieren consulta oficial en PlacAPI / RUNT.',
    fields: fichaFields,
    records: [],
  };

  // --- 3. Historial de propietarios (PII-protected) ---
  const ownerDatum = intel?.historyAndRisks.ownershipHistory ?? null;
  const verifikBlock = bundle?.propietarios ?? null;
  const ownerStatus: IntelligenceVerificationStatus = ownerDatum
    ? ownerDatum.verificationStatus
    : verifikBlock?.available
      ? 'verified'
      : verifikTrace?.status === 'query_error'
        ? 'query_error'
        : 'unavailable';

  const ownersTimeline =
    ownerDatum?.value?.ownersTimeline ??
    (verifikBlock?.available
      ? verifikBlock.ownersHistory.map((o) => ({
          order: o.order,
          label: o.label,
          ownerCategory: o.ownerCategory,
          isCurrent: o.isCurrent,
          acquisitionDate: o.acquisitionDate,
          endDate: o.endDate,
          durationLabel: o.duration?.label ?? null,
          hasFinancing: Boolean(o.financingType || o.financialEntity || o.financingMonths),
          hasPledge: Boolean(o.pledgeStatus || o.pledgeActive === true),
          financialEntity: o.financialEntity,
        }))
      : []);

  const ownersCountVal = ownerDatum?.value?.ownersCount ?? verifikBlock?.ownersCount ?? null;
  const ownershipChangesVal =
    ownerDatum?.value?.ownershipChangesCount ?? verifikBlock?.ownershipChangesCount ?? null;

  const sectionPropietarios: PremiumHistorySection = {
    id: 'historial_propietarios',
    title: 'Historial de propietarios',
    status: ownerStatus,
    confirmedClear: ownerStatus === 'verified' && ownersCountVal !== null ? true : null,
    sourceLabel:
      ownerDatum?.sourceLabel ||
      (verifikBlock?.available ? 'Verifik (RUNT Propietarios Anónimos)' : 'Verifik / PlacAPI'),
    consultedAt: ownerDatum?.consultedAt ?? verifikBlock?.consultedAt ?? null,
    updatedAt: ownerDatum?.updatedAt ?? verifikBlock?.providerCertifiedAt ?? null,
    summaryText:
      ownersCountVal !== null
        ? `${ownersCountVal} propietario(s) histórico(s) identificado(s) con protección estricta de identidad de terceros (Ley 1581).`
        : ownerStatus === 'query_error'
          ? 'Error al consultar el historial de propietarios en Verifik/RUNT.'
          : 'No disponible. Ejecuta una consulta autorizada para obtener el historial anónimo de propietarios.',
    cautionNotice:
      'Por protección de datos personales (Ley 1581 de 2012), nunca se muestran nombres ni documentos de identidad de terceros.',
    fields: [
      {
        label: 'Cantidad de propietarios',
        value: ownersCountVal !== null ? String(ownersCountVal) : 'No disponible',
      },
      {
        label: 'Cambios de propietario',
        value: ownershipChangesVal !== null ? String(ownershipChangesVal) : 'No disponible',
      },
      {
        label: 'Protección de privacidad',
        value: 'Identidades de terceros anonimizadas',
        tone: 'positive',
      },
    ],
    records: ownersTimeline.slice(0, 20).map((o, idx) => {
      const catLabel =
        o.ownerCategory === 'persona_juridica'
          ? 'Persona Jurídica'
          : o.ownerCategory === 'persona_natural'
            ? 'Persona Natural'
            : 'Tipo no especificado';
      const periodParts = [
        o.acquisitionDate ? `Desde ${formatHistoryShortDate(o.acquisitionDate)}` : null,
        o.isCurrent
          ? 'Actual'
          : o.endDate
            ? `Hasta ${formatHistoryShortDate(o.endDate)}`
            : null,
      ].filter(Boolean);
      const flags = [
        o.durationLabel ? `Permanencia: ${o.durationLabel}` : null,
        o.hasFinancing ? 'Con financiación' : null,
        o.hasPledge ? 'Con prenda' : null,
      ].filter(Boolean);
      return {
        id: `own_${o.order}_${idx}`,
        title: cleanStr(o.label, 80) || `Propietario #${o.order}`,
        subtitle: `${catLabel}${o.financialEntity ? ` · ${cleanStr(o.financialEntity, 60)}` : ''}`,
        date: periodParts.join(' · ') || 'Fechas no reportadas',
        badge: o.isCurrent ? 'Actual' : 'Histórico',
        badgeTone: o.isCurrent ? 'positive' : 'neutral',
        meta: flags.join(' · ') || undefined,
      };
    }),
  };

  // --- 4. Historial de traspasos ---
  const transferDatum = intel?.historyAndRisks.transferEligibility ?? null;
  const traspasoObj = bundle?.traspaso ?? null;
  const transferStatus: IntelligenceVerificationStatus = transferDatum
    ? transferDatum.verificationStatus
    : traspasoObj
      ? 'verified'
      : placTrace?.status === 'query_error'
        ? 'query_error'
        : 'unavailable';

  const traspasoConfirmedClear =
    transferStatus === 'verified' || transferStatus === 'stale'
      ? transferDatum?.value?.eligible === true && (transferDatum?.value?.blockers.length ?? 0) === 0
        ? true
        : transferDatum?.value?.eligible === false || (transferDatum?.value?.blockers.length ?? 0) > 0
          ? false
          : null
      : null;

  const tramitesList = [
    ...(traspasoObj?.traspasos ?? []),
    ...(bundle?.vehicle.tramites ?? []),
  ].slice(0, 25);

  const sectionTraspasos: PremiumHistorySection = {
    id: 'historial_traspasos',
    title: 'Historial de traspasos',
    status: transferStatus,
    confirmedClear: traspasoConfirmedClear,
    sourceLabel: transferDatum?.sourceLabel || 'PlacAPI / RUNT Traspasos',
    consultedAt: transferDatum?.consultedAt ?? (traspasoObj ? consultedAt : null),
    updatedAt: transferDatum?.updatedAt ?? null,
    summaryText:
      transferStatus === 'verified' || transferStatus === 'stale'
        ? transferDatum?.value?.eligible === true
          ? `Apto para traspaso según consulta oficial (${transferDatum.value.transfersCount} traspaso(s) registrados).`
          : transferDatum?.value?.eligible === false
            ? `Presenta bloqueos o alertas para traspaso (${transferDatum.value.blockers.length} alerta(s)).`
            : `Consulta recibida con ${transferDatum?.value?.transfersCount ?? 0} traspaso(s) registrado(s); aptitud de traspaso no confirmada explícitamente.`
        : transferStatus === 'query_error'
          ? 'Error al consultar el historial de traspasos en la fuente oficial.'
          : 'No disponible. No se puede confirmar si el vehículo es apto para traspaso sin consulta verificada.',
    cautionNotice:
      traspasoConfirmedClear === null
        ? 'No asumas viabilidad de traspaso sin confirmación directa del RUNT y organismo de tránsito.'
        : null,
    fields: [
      {
        label: 'Apto para traspaso',
        value:
          transferDatum?.value?.eligible === true
            ? 'Sí (según consulta)'
            : transferDatum?.value?.eligible === false
              ? 'No — tiene bloqueos'
              : 'No confirmado',
        tone:
          transferDatum?.value?.eligible === true
            ? 'positive'
            : transferDatum?.value?.eligible === false
              ? 'danger'
              : 'neutral',
      },
      {
        label: 'Traspasos registrados',
        value:
          transferDatum?.value?.transfersCount !== undefined
            ? String(transferDatum.value.transfersCount)
            : ownershipChangesVal !== null
              ? String(ownershipChangesVal)
              : 'No disponible',
      },
      {
        label: 'Bloqueos detectados',
        value: transferDatum?.value
          ? String(transferDatum.value.blockers.length)
          : 'No verificado',
        tone:
          transferDatum?.value && transferDatum.value.blockers.length > 0 ? 'danger' : 'neutral',
      },
    ],
    records: [
      ...(transferDatum?.value?.blockers ?? []).slice(0, 10).map((b, idx) => ({
        id: `blk_${idx}`,
        title: cleanStr(b, 140),
        badge: 'Bloqueo',
        badgeTone: 'danger' as const,
      })),
      ...tramitesList.slice(0, 15).map((t, idx) => ({
        id: `trm_${idx}`,
        title: cleanStr(t.tipo, 100) || 'Trámite RUNT',
        subtitle: cleanStr(t.organismo || t.detalle, 100) || undefined,
        date: t.fecha ? formatHistoryShortDate(t.fecha) : undefined,
        badge: cleanStr(t.estado, 40) || 'Trámite',
        badgeTone: 'neutral' as const,
      })),
    ],
  };

  // --- 5. Accidentes y siniestros ---
  const accRisk = intel?.historyAndRisks.accidentsAndClaims ?? null;
  const siniestrosObj = bundle?.siniestros ?? null;
  const accStatus: IntelligenceVerificationStatus = accRisk
    ? accRisk.verificationStatus
    : siniestrosObj?.available
      ? 'verified'
      : siniestrosObj?.errorCode || siniestrosObj?.errorMessage
        ? 'query_error'
        : 'unavailable';

  const accConfirmedClear = accRisk ? accRisk.confirmedClear : null;
  const allClaims = siniestrosObj?.reclamaciones ?? [];

  const sectionAccidentes: PremiumHistorySection = {
    id: 'accidentes_siniestros',
    title: 'Accidentes y siniestros',
    status: accStatus,
    confirmedClear: accConfirmedClear,
    sourceLabel: accRisk?.sourceLabel || 'PlacAPI / Aseguradoras (Siniestros)',
    consultedAt: accRisk?.consultedAt ?? (siniestrosObj ? consultedAt : null),
    updatedAt: accRisk?.updatedAt ?? null,
    summaryText:
      accConfirmedClear === false
        ? `Se registran ${accRisk?.recordsCount ?? allClaims.length} siniestro(s) o reclamación(es) ante aseguradoras.`
        : accConfirmedClear === true
          ? 'La fuente aseguradora consultada confirmó cero siniestros registrados.'
          : accRisk?.warningNote ||
            (accStatus === 'query_error'
              ? siniestrosObj?.errorMessage || 'Error consultando el historial de siniestros.'
              : 'No disponible. Sin consulta autorizada no se puede confirmar ausencia de accidentes o siniestros.'),
    cautionNotice:
      accConfirmedClear === null
        ? 'La ausencia de datos o campos vacíos NO equivale a un vehículo libre de accidentes.'
        : null,
    fields: [
      {
        label: 'Reclamaciones registradas',
        value:
          accRisk?.recordsCount !== null && accRisk?.recordsCount !== undefined
            ? String(accRisk.recordsCount)
            : 'No verificado',
        tone:
          accRisk?.recordsCount && accRisk.recordsCount > 0
            ? 'danger'
            : accConfirmedClear === true
              ? 'positive'
              : 'neutral',
      },
      {
        label: 'Estado de confirmación',
        value:
          accConfirmedClear === true
            ? 'Sin siniestros confirmados'
            : accConfirmedClear === false
              ? 'Siniestros reportados'
              : 'No confirmado',
        tone:
          accConfirmedClear === true
            ? 'positive'
            : accConfirmedClear === false
              ? 'danger'
              : 'warning',
      },
    ],
    records: allClaims.slice(0, 20).map((c, idx) => ({
      id: `sin_${idx}`,
      title: cleanStr(c.tipo, 100) || 'Siniestro reportado',
      subtitle: cleanStr(c.descripcion || c.aseguradora, 140) || undefined,
      date: c.fecha ? formatHistoryShortDate(c.fecha) : undefined,
      badge:
        typeof c.valorIndemnizado === 'number' && c.valorIndemnizado > 0
          ? formatCop(c.valorIndemnizado)
          : 'Reportado',
      badgeTone: 'danger',
      meta: c.aseguradora ? `Aseguradora: ${cleanStr(c.aseguradora, 80)}` : undefined,
    })),
  };

  // --- 6. Pérdidas totales ---
  const totalLossClaims = allClaims.filter((c) => isTotalLossClaim(c.tipo, c.descripcion));
  const totalLossFlag =
    accRisk?.detail?.totalLoss ??
    (siniestrosObj?.available ? siniestrosObj.perdidaTotal : null);
  const totalLossStatus: IntelligenceVerificationStatus =
    accStatus === 'query_error'
      ? 'query_error'
      : (accStatus === 'verified' || accStatus === 'stale') &&
          (totalLossFlag !== null || accConfirmedClear === true)
        ? accStatus
        : 'unavailable';
  const totalLossConfirmedClear: boolean | null =
    totalLossFlag === true || totalLossClaims.length > 0
      ? false
      : totalLossStatus === 'verified' || totalLossStatus === 'stale'
        ? totalLossFlag === false || accConfirmedClear === true
          ? true
          : null
        : null;

  const sectionPerdidasTotales: PremiumHistorySection = {
    id: 'perdidas_totales',
    title: 'Pérdidas totales',
    status: totalLossStatus,
    confirmedClear: totalLossConfirmedClear,
    sourceLabel: accRisk?.sourceLabel || 'PlacAPI / Aseguradoras (Fasecolda)',
    consultedAt: accRisk?.consultedAt ?? null,
    updatedAt: accRisk?.updatedAt ?? null,
    summaryText:
      totalLossConfirmedClear === false
        ? 'Se registra alerta de pérdida total en el historial asegurador del vehículo.'
        : totalLossConfirmedClear === true
          ? 'La fuente aseguradora consultada confirmó que no registra pérdida total.'
          : totalLossStatus === 'query_error'
            ? 'Error de consulta en fuente de aseguradoras; no se puede descartar pérdida total.'
            : 'No disponible. No se ha confirmado si existen reportes de pérdida total por daño o hurto.',
    cautionNotice:
      totalLossConfirmedClear === null
        ? 'Información desconocida: nunca se interpreta como ausencia de pérdida total.'
        : null,
    fields: [
      {
        label: 'Reporte de pérdida total',
        value:
          totalLossConfirmedClear === false
            ? 'Sí — Pérdida total registrada'
            : totalLossConfirmedClear === true
              ? 'No reporta pérdida total'
              : 'No confirmado',
        tone:
          totalLossConfirmedClear === false
            ? 'danger'
            : totalLossConfirmedClear === true
              ? 'positive'
              : 'warning',
      },
      {
        label: 'Eventos de pérdida total',
        value:
          totalLossConfirmedClear !== null ? String(totalLossClaims.length) : 'No verificado',
      },
    ],
    records: totalLossClaims.slice(0, 10).map((c, idx) => ({
      id: `pt_${idx}`,
      title: cleanStr(c.tipo, 100) || 'Pérdida total',
      subtitle: cleanStr(c.descripcion, 140) || undefined,
      date: c.fecha ? formatHistoryShortDate(c.fecha) : undefined,
      badge:
        typeof c.valorIndemnizado === 'number' && c.valorIndemnizado > 0
          ? formatCop(c.valorIndemnizado)
          : 'Pérdida total',
      badgeTone: 'danger',
      meta: c.aseguradora ? `Aseguradora: ${cleanStr(c.aseguradora, 80)}` : undefined,
    })),
  };

  // --- 7. Reparaciones indemnizadas ---
  const indemnifiedRepairs = allClaims.filter(
    (c) =>
      (typeof c.valorIndemnizado === 'number' && c.valorIndemnizado > 0) ||
      (!isTotalLossClaim(c.tipo, c.descripcion) && Boolean(c.tipo || c.descripcion))
  );
  const totalIndemnizedCop = indemnifiedRepairs.reduce(
    (sum, c) => sum + (typeof c.valorIndemnizado === 'number' && c.valorIndemnizado > 0 ? c.valorIndemnizado : 0),
    0
  );
  const repairsStatus: IntelligenceVerificationStatus =
    accStatus === 'query_error'
      ? 'query_error'
      : accStatus === 'verified' || accStatus === 'stale'
        ? accStatus
        : 'unavailable';
  const repairsConfirmedClear: boolean | null =
    indemnifiedRepairs.length > 0
      ? false
      : accConfirmedClear === true
        ? true
        : null;

  const sectionReparaciones: PremiumHistorySection = {
    id: 'reparaciones_indemnizadas',
    title: 'Reparaciones indemnizadas',
    status: repairsStatus,
    confirmedClear: repairsConfirmedClear,
    sourceLabel: accRisk?.sourceLabel || 'PlacAPI / Aseguradoras',
    consultedAt: accRisk?.consultedAt ?? null,
    updatedAt: accRisk?.updatedAt ?? null,
    summaryText:
      indemnifiedRepairs.length > 0
        ? `Se registran ${indemnifiedRepairs.length} reparación(es) o reclamación(es) indemnizada(s) ante aseguradoras.`
        : repairsConfirmedClear === true
          ? 'La fuente aseguradora consultada confirmó cero reclamaciones indemnizadas.'
          : repairsStatus === 'query_error'
            ? 'Error consultando reparaciones indemnizadas en el proveedor.'
            : 'No disponible. Se requiere consulta verificada de siniestros para confirmar reparaciones indemnizadas.',
    cautionNotice:
      repairsConfirmedClear === null
        ? 'Sin confirmación del proveedor asegurador no se descartan reparaciones indemnizadas ni reparaciones particulares no aseguradas.'
        : 'Los registros cubren reclamaciones reportadas ante aseguradoras; reparaciones particulares no aseguradas no figuran aquí.',
    fields: [
      {
        label: 'Reparaciones indemnizadas',
        value:
          repairsConfirmedClear !== null ? String(indemnifiedRepairs.length) : 'No verificado',
        tone: indemnifiedRepairs.length > 0 ? 'warning' : 'neutral',
      },
      {
        label: 'Monto total indemnizado',
        value:
          totalIndemnizedCop > 0
            ? formatCop(totalIndemnizedCop)
            : repairsConfirmedClear === true
              ? '$0'
              : 'No disponible',
      },
    ],
    records: indemnifiedRepairs.slice(0, 15).map((c, idx) => ({
      id: `rep_${idx}`,
      title: cleanStr(c.tipo, 100) || 'Reparación indemnizada',
      subtitle: cleanStr(c.descripcion, 140) || undefined,
      date: c.fecha ? formatHistoryShortDate(c.fecha) : undefined,
      badge:
        typeof c.valorIndemnizado === 'number' && c.valorIndemnizado > 0
          ? formatCop(c.valorIndemnizado)
          : 'Indemnizada',
      badgeTone: 'warning',
      meta: c.aseguradora ? `Aseguradora: ${cleanStr(c.aseguradora, 80)}` : undefined,
    })),
  };

  // --- 8. Embargos y prendas ---
  const liensRisk = intel?.historyAndRisks.liensAndEmbargoes ?? null;
  const pledgesRisk = intel?.historyAndRisks.pledges ?? null;
  const embargosList = bundle?.antecedentes.embargos ?? [];
  const prendasPlacList = bundle?.antecedentes.prendas ?? [];
  const verifikPledges = verifikBlock?.available ? verifikBlock.pledgesHistory : [];

  const embargosHasError =
    liensRisk?.verificationStatus === 'query_error' ||
    pledgesRisk?.verificationStatus === 'query_error';
  const embargosAnyVerified =
    liensRisk?.verificationStatus === 'verified' ||
    pledgesRisk?.verificationStatus === 'verified';
  const embargosAnyStale =
    liensRisk?.verificationStatus === 'stale' ||
    pledgesRisk?.verificationStatus === 'stale';
  const embargosStatus: IntelligenceVerificationStatus = embargosAnyVerified
    ? 'verified'
    : embargosAnyStale
      ? 'stale'
      : embargosHasError
        ? 'query_error'
        : 'unavailable';

  const hasPositiveEmbargoOrPledge =
    liensRisk?.confirmedClear === false ||
    pledgesRisk?.confirmedClear === false ||
    embargosList.length > 0 ||
    prendasPlacList.length > 0 ||
    verifikPledges.some((p) => p.active === true);
  const bothConfirmedClear =
    liensRisk?.confirmedClear === true && pledgesRisk?.confirmedClear === true;
  const embargosConfirmedClear: boolean | null = hasPositiveEmbargoOrPledge
    ? false
    : bothConfirmedClear
      ? true
      : null;

  const embargosSourceParts = Array.from(
    new Set(
      [liensRisk?.sourceLabel, pledgesRisk?.sourceLabel].filter(
        (s): s is string => Boolean(s && s.trim())
      )
    )
  );

  const sectionEmbargosPrendas: PremiumHistorySection = {
    id: 'embargos_prendas',
    title: 'Embargos y prendas',
    status: embargosStatus,
    confirmedClear: embargosConfirmedClear,
    sourceLabel: embargosSourceParts.join(' · ') || 'PlacAPI (RUNT) · Verifik (Prendas)',
    consultedAt: pledgesRisk?.consultedAt ?? liensRisk?.consultedAt ?? null,
    updatedAt: pledgesRisk?.updatedAt ?? liensRisk?.updatedAt ?? null,
    summaryText:
      embargosConfirmedClear === false
        ? 'Se detectaron embargos judiciales y/o prendas registradas sobre el vehículo.'
        : embargosConfirmedClear === true
          ? 'Las fuentes consultadas confirmaron ausencia de embargos y prendas vigentes.'
          : embargosStatus === 'query_error'
            ? 'Error al consultar embargos o prendas; resultado incompleto.'
            : 'No disponible. No se puede afirmar ausencia de embargos ni prendas sin confirmación de RUNT y Verifik.',
    cautionNotice:
      embargosConfirmedClear === null
        ? 'Verifica directamente en RUNT y Registro de Garantías Mobiliarias antes de comprar o traspasar.'
        : null,
    fields: [
      {
        label: 'Embargos judiciales',
        value:
          liensRisk?.confirmedClear === false
            ? `${Math.max(1, liensRisk.recordsCount ?? embargosList.length)} detectado(s)`
            : liensRisk?.confirmedClear === true
              ? '0 confirmados'
              : 'No confirmado',
        tone:
          liensRisk?.confirmedClear === false
            ? 'danger'
            : liensRisk?.confirmedClear === true
              ? 'positive'
              : 'warning',
      },
      {
        label: 'Prenda vigente',
        value:
          pledgesRisk?.detail?.activePledge === true
            ? 'Sí — Prenda activa'
            : pledgesRisk?.confirmedClear === true
              ? 'No reporta prenda activa'
              : 'No confirmada',
        tone:
          pledgesRisk?.detail?.activePledge === true
            ? 'danger'
            : pledgesRisk?.confirmedClear === true
              ? 'positive'
              : 'warning',
      },
      {
        label: 'Registros históricos de prenda',
        value:
          pledgesRisk?.recordsCount !== null && pledgesRisk?.recordsCount !== undefined
            ? String(pledgesRisk.recordsCount)
            : 'No disponible',
      },
    ],
    records: [
      ...embargosList.slice(0, 10).map((e, idx) => ({
        id: `emb_${idx}`,
        title: cleanStr(e.tipo, 120) || 'Embargo / Limitación judicial',
        subtitle: cleanStr(e.entidad || e.detalle, 140) || undefined,
        date: e.fecha ? formatHistoryShortDate(e.fecha) : undefined,
        badge: cleanStr(e.estado, 32) || 'Embargo',
        badgeTone: 'danger' as const,
        meta: e.documento ? `Oficio: ${cleanStr(e.documento, 48)}` : undefined,
      })),
      ...prendasPlacList.slice(0, 10).map((p, idx) => ({
        id: `prp_${idx}`,
        title: cleanStr(p, 140),
        badge: 'Prenda RUNT',
        badgeTone: 'warning' as const,
      })),
      ...verifikPledges.slice(0, 10).map((p, idx) => ({
        id: `prv_${idx}`,
        title: cleanStr(p.financialEntity, 100) || 'Entidad acreedora registrada',
        subtitle: cleanStr(p.status, 80) || undefined,
        date:
          [
            p.startDate ? `Inicio: ${formatHistoryShortDate(p.startDate)}` : null,
            p.endDate ? `Fin: ${formatHistoryShortDate(p.endDate)}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
        badge: p.active === true ? 'Prenda activa' : p.active === false ? 'Levantada' : 'Prenda',
        badgeTone: (p.active === true ? 'danger' : 'neutral') as 'danger' | 'neutral',
      })),
    ],
  };

  // --- 9. Limitaciones a la propiedad ---
  const theftRisk = intel?.historyAndRisks.theftReport ?? null;
  const limitacionesItems = embargosList;
  const hasLimitacionesSignal =
    bundle?.antecedentes.tieneLimitaciones === true ||
    limitacionesItems.length > 0 ||
    theftRisk?.confirmedClear === false ||
    bundle?.traspaso?.tieneGravamenes === true;

  const limConfirmedSource = Boolean(
    bundle &&
      (bundle.antecedentes.tieneLimitaciones ||
        limitacionesItems.length > 0 ||
        Boolean(bundle.antecedentes.resumen && bundle.antecedentes.resumen.trim()) ||
        theftRisk?.confirmedClear !== null)
  );
  const limStatus: IntelligenceVerificationStatus =
    liensRisk?.verificationStatus === 'query_error' ||
    theftRisk?.verificationStatus === 'query_error'
      ? 'query_error'
      : limConfirmedSource
        ? liensRisk?.verificationStatus === 'stale'
          ? 'stale'
          : 'verified'
        : 'unavailable';
  const limConfirmedClear: boolean | null = hasLimitacionesSignal
    ? false
    : limConfirmedSource &&
        theftRisk?.confirmedClear === true &&
        liensRisk?.confirmedClear === true
      ? true
      : null;

  const sectionLimitaciones: PremiumHistorySection = {
    id: 'limitaciones_propiedad',
    title: 'Limitaciones a la propiedad',
    status: limStatus,
    confirmedClear: limConfirmedClear,
    sourceLabel: theftRisk?.sourceLabel || liensRisk?.sourceLabel || 'PlacAPI / RUNT Antecedentes',
    consultedAt: theftRisk?.consultedAt ?? liensRisk?.consultedAt ?? null,
    updatedAt: theftRisk?.updatedAt ?? liensRisk?.updatedAt ?? null,
    summaryText:
      limConfirmedClear === false
        ? 'Se detectaron limitaciones a la propiedad, gravámenes o alertas de hurto.'
        : limConfirmedClear === true
          ? 'RUNT confirmó ausencia de limitaciones a la propiedad, gravámenes y reportes de hurto.'
          : limStatus === 'query_error'
            ? 'Error consultando limitaciones a la propiedad en RUNT.'
            : 'No disponible. Sin consulta oficial verificada no se puede garantizar ausencia de limitaciones o alertas de hurto.',
    cautionNotice:
      limConfirmedClear === null
        ? 'La falta de registros visibles no implica que el vehículo esté libre de limitaciones judiciales o reportes de hurto.'
        : null,
    fields: [
      {
        label: 'Limitaciones registradas',
        value: limConfirmedSource ? String(limitacionesItems.length) : 'No verificado',
        tone: limitacionesItems.length > 0 || bundle?.antecedentes.tieneLimitaciones ? 'danger' : 'neutral',
      },
      {
        label: 'Gravámenes (traspaso)',
        value:
          bundle?.traspaso?.tieneGravamenes === true
            ? 'Sí — con gravámenes'
            : bundle?.traspaso?.tieneGravamenes === false
              ? 'Sin gravámenes reportados'
              : 'No verificado',
        tone:
          bundle?.traspaso?.tieneGravamenes === true
            ? 'danger'
            : bundle?.traspaso?.tieneGravamenes === false
              ? 'positive'
              : 'neutral',
      },
      {
        label: 'Reporte de hurto',
        value:
          theftRisk?.confirmedClear === false
            ? cleanStr(theftRisk.detail?.reportText, 80) || 'Alerta reportada'
            : theftRisk?.confirmedClear === true
              ? 'Sin reporte confirmado'
              : 'No confirmado',
        tone:
          theftRisk?.confirmedClear === false
            ? 'danger'
            : theftRisk?.confirmedClear === true
              ? 'positive'
              : 'warning',
      },
    ],
    records: limitacionesItems.slice(0, 12).map((l, idx) => ({
      id: `lim_${idx}`,
      title: cleanStr(l.tipo, 120) || 'Limitación a la propiedad',
      subtitle: cleanStr(l.entidad || l.detalle, 140) || undefined,
      date: l.fecha ? formatHistoryShortDate(l.fecha) : undefined,
      badge: cleanStr(l.estado, 32) || 'Limitación',
      badgeTone: 'danger' as const,
      meta: l.documento ? `Oficio: ${cleanStr(l.documento, 48)}` : undefined,
    })),
  };

  // --- 10. Historial del SOAT ---
  const soatDatum = intel?.documents.soat ?? null;
  const soatVigente = bundle?.soat.vigente ?? null;
  const soatHist = bundle?.soat.historico ?? [];
  const garageSoatExpiry = vehicle?.profile.documents.soatExpiryDate ?? null;

  const soatStatus: IntelligenceVerificationStatus = soatDatum
    ? soatDatum.verificationStatus
    : soatVigente || soatHist.length > 0
      ? 'verified'
      : garageSoatExpiry && vehicle?.meta.soatCheckedAt
        ? 'verified'
        : 'unavailable';

  const soatRows: PremiumHistoryRecordRow[] = [];
  if (soatVigente) {
    soatRows.push({
      id: 'soat_vigente',
      title: cleanStr(soatVigente.aseguradora, 90) || 'Póliza SOAT vigente',
      subtitle: soatVigente.numeroPoliza
        ? `Póliza ${cleanStr(soatVigente.numeroPoliza, 48)}`
        : undefined,
      date: [
        soatVigente.fechaInicio ? `Inicio: ${formatHistoryShortDate(soatVigente.fechaInicio)}` : null,
        soatVigente.fechaVencimiento
          ? `Vence: ${formatHistoryShortDate(soatVigente.fechaVencimiento)}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      badge: cleanStr(soatVigente.estado, 32) || 'Vigente',
      badgeTone:
        soatVigente.estado?.toLowerCase().includes('venc') ? 'danger' : 'positive',
    });
  }
  for (const [idx, h] of soatHist.slice(0, 15).entries()) {
    soatRows.push({
      id: `soat_h_${idx}`,
      title: cleanStr(h.aseguradora, 90) || `Póliza histórica #${idx + 1}`,
      subtitle: h.numeroPoliza ? `Póliza ${cleanStr(h.numeroPoliza, 48)}` : undefined,
      date: [
        h.fechaInicio ? `Inicio: ${formatHistoryShortDate(h.fechaInicio)}` : null,
        h.fechaVencimiento ? `Vence: ${formatHistoryShortDate(h.fechaVencimiento)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      badge: cleanStr(h.estado, 32) || 'Histórico',
      badgeTone: 'neutral',
    });
  }

  const sectionSoat: PremiumHistorySection = {
    id: 'historial_soat',
    title: 'Historial del SOAT',
    status: soatStatus,
    confirmedClear:
      soatStatus === 'verified' && (soatDatum?.value?.expiryDate || garageSoatExpiry)
        ? true
        : null,
    sourceLabel:
      soatDatum?.sourceLabel ||
      (garageSoatExpiry ? 'Registro guardado en Troppa' : 'PlacAPI / RUNT SOAT'),
    consultedAt: soatDatum?.consultedAt ?? vehicle?.meta.soatCheckedAt ?? null,
    updatedAt: soatDatum?.updatedAt ?? vehicle?.meta.soatCheckedAt ?? null,
    summaryText:
      soatDatum?.value?.expiryDate
        ? `SOAT consultado con vencimiento ${formatHistoryShortDate(soatDatum.value.expiryDate)} (${soatDatum.value.historyCount} póliza(s) históricas).`
        : garageSoatExpiry
          ? `SOAT guardado en tu garaje con vencimiento ${formatHistoryShortDate(garageSoatExpiry)}. Consulta oficial pendiente para pólizas históricas.`
          : soatStatus === 'query_error'
            ? 'Error al consultar el historial del SOAT en el proveedor.'
            : 'No disponible. Ejecuta una consulta autorizada para validar vigencia e historial del SOAT.',
    cautionNotice:
      soatStatus !== 'verified'
        ? 'Verifica siempre la vigencia del SOAT en el RUNT antes de circular.'
        : null,
    fields: [
      {
        label: 'Aseguradora actual',
        value:
          cleanStr(soatDatum?.value?.insurer, 80) ||
          cleanStr(vehicle?.meta.soatInsurer, 80) ||
          'No reportada',
      },
      {
        label: 'Vencimiento actual',
        value: soatDatum?.value?.expiryDate
          ? formatHistoryShortDate(soatDatum.value.expiryDate)
          : garageSoatExpiry
            ? formatHistoryShortDate(garageSoatExpiry)
            : 'No disponible',
      },
      {
        label: 'Estado reportado',
        value: cleanStr(soatDatum?.value?.state, 32) || (soatStatus === 'verified' ? 'Registrado' : 'No verificado'),
      },
      {
        label: 'Pólizas históricas',
        value:
          soatDatum?.value !== null && soatDatum?.value !== undefined
            ? String(soatDatum.value.historyCount)
            : 'No consultado',
      },
    ],
    records: soatRows,
  };

  // --- 11. Historial de tecnomecánica ---
  const rtmDatum = intel?.documents.rtm ?? null;
  const rtmVigente = bundle?.rtm.vigente ?? null;
  const rtmHist = bundle?.rtm.historico ?? [];
  const garageRtmExpiry = vehicle?.profile.documents.rtmExpiryDate ?? null;

  const rtmStatus: IntelligenceVerificationStatus = rtmDatum
    ? rtmDatum.verificationStatus
    : rtmVigente || rtmHist.length > 0 || bundle?.rtm.exento === true
      ? 'verified'
      : garageRtmExpiry && vehicle?.meta.rtmCheckedAt
        ? 'verified'
        : 'unavailable';

  const rtmRows: PremiumHistoryRecordRow[] = [];
  if (rtmVigente) {
    rtmRows.push({
      id: 'rtm_vigente',
      title: cleanStr(rtmVigente.cda, 100) || 'Certificado RTM vigente',
      subtitle: rtmVigente.numeroCertificado
        ? `Certificado ${cleanStr(rtmVigente.numeroCertificado, 48)}`
        : undefined,
      date: [
        rtmVigente.fechaExpedicion
          ? `Expedición: ${formatHistoryShortDate(rtmVigente.fechaExpedicion)}`
          : null,
        rtmVigente.fechaVencimiento
          ? `Vence: ${formatHistoryShortDate(rtmVigente.fechaVencimiento)}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
      badge: cleanStr(rtmVigente.estado, 32) || 'Vigente',
      badgeTone: rtmVigente.estado?.toLowerCase().includes('venc') ? 'danger' : 'positive',
    });
  }
  for (const [idx, h] of rtmHist.slice(0, 15).entries()) {
    rtmRows.push({
      id: `rtm_h_${idx}`,
      title: cleanStr(h.cda, 100) || `Revisión histórica #${idx + 1}`,
      subtitle: h.numeroCertificado
        ? `Certificado ${cleanStr(h.numeroCertificado, 48)}`
        : undefined,
      date: [
        h.fechaExpedicion ? `Expedición: ${formatHistoryShortDate(h.fechaExpedicion)}` : null,
        h.fechaVencimiento ? `Vence: ${formatHistoryShortDate(h.fechaVencimiento)}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      badge: cleanStr(h.estado, 32) || 'Histórico',
      badgeTone: 'neutral',
    });
  }

  const sectionRtm: PremiumHistorySection = {
    id: 'historial_tecnomecanica',
    title: 'Historial de tecnomecánica',
    status: rtmStatus,
    confirmedClear:
      rtmStatus === 'verified' &&
      (rtmDatum?.value?.exempt === true || Boolean(rtmDatum?.value?.expiryDate || garageRtmExpiry))
        ? true
        : null,
    sourceLabel:
      rtmDatum?.sourceLabel ||
      (garageRtmExpiry ? 'Registro guardado en Troppa' : 'PlacAPI / RUNT RTM'),
    consultedAt: rtmDatum?.consultedAt ?? vehicle?.meta.rtmCheckedAt ?? null,
    updatedAt: rtmDatum?.updatedAt ?? vehicle?.meta.rtmCheckedAt ?? null,
    summaryText:
      rtmDatum?.value?.exempt === true
        ? 'Vehículo marcado como exento de Revisión Tecnomecánica según fecha de matrícula.'
        : rtmDatum?.value?.expiryDate
          ? `RTM consultada con vencimiento ${formatHistoryShortDate(rtmDatum.value.expiryDate)} (${rtmDatum.value.historyCount} registro(s) históricos).`
          : garageRtmExpiry
            ? `RTM guardada en tu garaje con vencimiento ${formatHistoryShortDate(garageRtmExpiry)}. Consulta oficial pendiente para histórico completo.`
            : rtmStatus === 'query_error'
              ? 'Error al consultar la Revisión Tecnomecánica en el proveedor.'
              : 'No disponible. Ejecuta una consulta autorizada para validar vigencia e historial de RTM.',
    cautionNotice:
      rtmStatus !== 'verified'
        ? 'No asumas exención ni vigencia de tecnomecánica sin validación oficial en RUNT.'
        : null,
    fields: [
      {
        label: 'CDA / Centro',
        value:
          cleanStr(rtmDatum?.value?.cdaName, 100) ||
          cleanStr(vehicle?.meta.rtmCdaName, 100) ||
          'No reportado',
      },
      {
        label: 'Vencimiento actual',
        value:
          rtmDatum?.value?.exempt === true
            ? 'Exento por matrícula'
            : rtmDatum?.value?.expiryDate
              ? formatHistoryShortDate(rtmDatum.value.expiryDate)
              : garageRtmExpiry
                ? formatHistoryShortDate(garageRtmExpiry)
                : 'No disponible',
      },
      {
        label: 'Certificados históricos',
        value:
          rtmDatum?.value !== null && rtmDatum?.value !== undefined
            ? String(rtmDatum.value.historyCount)
            : 'No consultado',
      },
    ],
    records: rtmRows,
  };

  // --- 12. Multas y comparendos ---
  const finesRisk = intel?.obligations.fines ?? null;
  const simitObj = bundle?.simit ?? null;
  const finesStatus: IntelligenceVerificationStatus = finesRisk
    ? finesRisk.verificationStatus
    : 'unavailable';
  const finesConfirmedClear = finesRisk ? finesRisk.confirmedClear : null;

  const sectionMultas: PremiumHistorySection = {
    id: 'multas_comparendos',
    title: 'Multas y comparendos',
    status: finesStatus,
    confirmedClear: finesConfirmedClear,
    sourceLabel: finesRisk?.sourceLabel || 'PlacAPI / SIMIT',
    consultedAt: finesRisk?.consultedAt ?? null,
    updatedAt: finesRisk?.updatedAt ?? null,
    summaryText:
      finesConfirmedClear === false
        ? `Se registran ${finesRisk?.detail?.comparendosCount ?? 0} comparendo(s) en SIMIT por ${formatCop(finesRisk?.detail?.totalDebtCop ?? 0)}.`
        : finesConfirmedClear === true
          ? 'SIMIT confirmó cero multas y comparendos pendientes para esta placa.'
          : finesRisk?.warningNote ||
            'No disponible. Sin consulta verificada en SIMIT no se puede confirmar que el vehículo esté libre de multas o comparendos.',
    cautionNotice:
      finesConfirmedClear === null
        ? 'Un listado vacío sin confirmación de SIMIT nunca significa ausencia de multas o fotomultas.'
        : null,
    fields: [
      {
        label: 'Comparendos registrados',
        value:
          finesRisk?.detail !== null && finesRisk?.detail !== undefined
            ? String(finesRisk.detail.comparendosCount)
            : 'No verificado',
        tone:
          finesRisk?.detail && finesRisk.detail.comparendosCount > 0
            ? 'danger'
            : finesConfirmedClear === true
              ? 'positive'
              : 'neutral',
      },
      {
        label: 'Total adeudado',
        value:
          finesRisk?.detail !== null && finesRisk?.detail !== undefined
            ? formatCop(finesRisk.detail.totalDebtCop)
            : 'No verificado',
        tone: finesRisk?.detail && finesRisk.detail.totalDebtCop > 0 ? 'danger' : 'neutral',
      },
      {
        label: 'Acuerdos de pago',
        value:
          finesRisk?.detail !== null && finesRisk?.detail !== undefined
            ? String(finesRisk.detail.paymentAgreementsCount)
            : 'No verificado',
      },
    ],
    records: [
      ...(simitObj?.comparendos ?? []).slice(0, 20).map((c, idx) => ({
        id: `sim_${idx}`,
        title: cleanStr(c.numero, 48) || `Comparendo #${idx + 1}`,
        subtitle: cleanStr(c.descripcion || c.codigoInfraccion || c.secretaria, 120) || undefined,
        date: c.fecha ? formatHistoryShortDate(c.fecha) : undefined,
        badge:
          c.valorPagar > 0
            ? formatCop(c.valorPagar)
            : cleanStr(c.estado, 32) || 'Pendiente',
        badgeTone: 'danger' as const,
        meta: c.secretaria ? `Secretaría: ${cleanStr(c.secretaria, 80)}` : undefined,
      })),
      ...(simitObj?.acuerdosPago ?? []).slice(0, 10).map((a, idx) => ({
        id: `acu_${idx}`,
        title: `Acuerdo de pago ${cleanStr(a.numeroAcuerdo, 48)}`.trim(),
        subtitle: a.secretaria ? cleanStr(a.secretaria, 80) : undefined,
        date: a.proximaCuota ? `Próxima cuota: ${formatHistoryShortDate(a.proximaCuota)}` : undefined,
        badge:
          typeof a.saldoPendiente === 'number' && a.saldoPendiente > 0
            ? formatCop(a.saldoPendiente)
            : cleanStr(a.estado, 32) || 'Acuerdo',
        badgeTone: 'warning' as const,
      })),
    ],
  };

  // --- 13. Impuestos ---
  const taxesDatum = intel?.obligations.taxes ?? null;
  const impObj = bundle?.impuesto ?? null;
  const taxesStatus: IntelligenceVerificationStatus = taxesDatum
    ? taxesDatum.verificationStatus
    : 'unavailable';
  const taxesConfirmedClear: boolean | null =
    taxesDatum?.value?.upToDate === true && (taxesDatum.value.pendingYears.length ?? 0) === 0
      ? true
      : taxesDatum?.value?.upToDate === false || (taxesDatum?.value?.pendingYears.length ?? 0) > 0
        ? false
        : null;

  const sectionImpuestos: PremiumHistorySection = {
    id: 'impuestos',
    title: 'Impuestos',
    status: taxesStatus,
    confirmedClear: taxesConfirmedClear,
    sourceLabel: taxesDatum?.sourceLabel || 'PlacAPI / Secretaría de Hacienda',
    consultedAt: taxesDatum?.consultedAt ?? null,
    updatedAt: taxesDatum?.updatedAt ?? null,
    summaryText:
      taxesConfirmedClear === true
        ? `Impuesto vehicular al día según consulta${taxesDatum?.value?.department ? ` (${taxesDatum.value.department})` : ''}.`
        : taxesConfirmedClear === false
          ? `Se registran vigencias pendientes de impuesto vehicular (${taxesDatum?.value?.pendingYears.join(', ') || 'por verificar monto'}).`
          : taxesStatus === 'query_error'
            ? 'Error consultando el estado de impuestos vehiculares.'
            : 'No disponible. No se puede confirmar estado al día de impuestos sin consulta oficial en Hacienda.',
    cautionNotice:
      taxesConfirmedClear === null
        ? 'Confirma siempre el paz y salvo tributario en la Secretaría de Hacienda o Gobernación correspondiente.'
        : null,
    fields: [
      {
        label: 'Estado tributario',
        value:
          taxesConfirmedClear === true
            ? 'Al día'
            : taxesConfirmedClear === false
              ? 'Con vigencias pendientes'
              : 'No confirmado',
        tone:
          taxesConfirmedClear === true
            ? 'positive'
            : taxesConfirmedClear === false
              ? 'danger'
              : 'warning',
      },
      {
        label: 'Departamento / Jurisdicción',
        value: cleanStr(taxesDatum?.value?.department, 60) || 'No reportado',
      },
      {
        label: 'Valor pendiente',
        value:
          typeof taxesDatum?.value?.pendingAmountCop === 'number'
            ? formatCop(taxesDatum.value.pendingAmountCop)
            : 'No reportado',
        tone:
          typeof taxesDatum?.value?.pendingAmountCop === 'number' &&
          taxesDatum.value.pendingAmountCop > 0
            ? 'danger'
            : 'neutral',
      },
      {
        label: 'Fecha límite / Descuento',
        value:
          taxesDatum?.value?.dueDate
            ? formatHistoryShortDate(taxesDatum.value.dueDate)
            : taxesDatum?.value?.discountDate
              ? `Descuento: ${formatHistoryShortDate(taxesDatum.value.discountDate)}`
              : 'No reportada',
      },
    ],
    records: (impObj?.anios ?? []).slice(0, 15).map((yr, idx) => ({
      id: `imp_${yr.anio}_${idx}`,
      title: `Vigencia ${yr.anio}`,
      badge:
        yr.pagado === true
          ? 'Pagado'
          : yr.pagado === false
            ? 'Pendiente'
            : 'Registrado',
      badgeTone:
        yr.pagado === true ? 'positive' : yr.pagado === false ? 'danger' : 'neutral',
      meta: typeof yr.valor === 'number' ? `Valor: ${formatCop(yr.valor)}` : undefined,
    })),
  };

  // --- 14. Avalúo comercial ---
  const valDatum = intel?.obligations.commercialValuation ?? null;
  const garageCommercialVal = vehicle?.meta.authorizedTechnicalInfo?.valorComercialFasecolda ?? null;
  const valStatus: IntelligenceVerificationStatus = valDatum
    ? valDatum.verificationStatus
    : garageCommercialVal
      ? 'verified'
      : 'unavailable';
  const resolvedCommercialVal = valDatum?.value?.commercialValueCop ?? garageCommercialVal ?? null;

  const sectionAvaluo: PremiumHistorySection = {
    id: 'avaluo_comercial',
    title: 'Avalúo comercial',
    status: valStatus,
    confirmedClear: resolvedCommercialVal !== null && valStatus === 'verified' ? true : null,
    sourceLabel:
      valDatum?.sourceLabel ||
      (garageCommercialVal ? 'Fasecolda (guardado en Troppa)' : 'PlacAPI / Fasecolda'),
    consultedAt: valDatum?.consultedAt ?? vehicle?.meta.specsCheckedAt ?? null,
    updatedAt: valDatum?.updatedAt ?? null,
    summaryText:
      resolvedCommercialVal !== null
        ? `Avalúo comercial de referencia Fasecolda: ${formatCop(resolvedCommercialVal)}.`
        : valStatus === 'query_error'
          ? 'Error al consultar el avalúo comercial Fasecolda.'
          : 'No disponible. Ejecuta una consulta autorizada para obtener el código y avalúo comercial Fasecolda.',
    cautionNotice:
      resolvedCommercialVal === null
        ? 'El valor comercial depende de la referencia exacta Fasecolda y el estado mecánico del vehículo.'
        : null,
    fields: [
      {
        label: 'Valor comercial de referencia',
        value: resolvedCommercialVal !== null ? formatCop(resolvedCommercialVal) : 'No disponible',
        tone: resolvedCommercialVal !== null ? 'positive' : 'neutral',
      },
      {
        label: 'Código Fasecolda',
        value:
          cleanStr(valDatum?.value?.fasecoldaCode, 32) ||
          cleanStr(vehicle?.meta.authorizedTechnicalInfo?.codigoFasecolda, 32) ||
          'No reportado',
      },
      {
        label: 'Referencia',
        value: cleanStr(valDatum?.value?.reference, 100) || 'No reportada',
      },
      {
        label: 'Vigencia',
        value: cleanStr(valDatum?.value?.validityYear, 16) || 'No reportada',
      },
    ],
    records: [],
  };

  // --- 15. Financiación ---
  const financingList = verifikBlock?.available ? verifikBlock.financingHistory : [];
  const financingCount =
    ownerDatum?.value?.financingCount ?? (verifikBlock?.available ? financingList.length : null);
  const financingStatus: IntelligenceVerificationStatus = verifikBlock?.available
    ? verifikTrace?.status === 'stale'
      ? 'stale'
      : 'verified'
    : verifikTrace?.status === 'query_error'
      ? 'query_error'
      : ownerDatum && ownerDatum.source === 'verifik'
        ? ownerDatum.verificationStatus
        : 'unavailable';
  const financingConfirmedClear: boolean | null =
    financingList.length > 0 || (financingCount !== null && financingCount > 0)
      ? false
      : financingStatus === 'verified' || financingStatus === 'stale'
        ? true
        : null;

  const sectionFinanciacion: PremiumHistorySection = {
    id: 'financiacion',
    title: 'Financiación',
    status: financingStatus,
    confirmedClear: financingConfirmedClear,
    sourceLabel:
      verifikBlock?.available || verifikTrace
        ? 'Verifik (Historial de Financiación)'
        : 'Verifik (Proveedor complementario)',
    consultedAt: verifikBlock?.consultedAt ?? verifikTrace?.consultedAt ?? null,
    updatedAt: verifikBlock?.providerCertifiedAt ?? verifikTrace?.updatedAt ?? null,
    summaryText:
      financingList.length > 0
        ? `Se registran ${financingList.length} evento(s) de financiación en el historial del vehículo.`
        : financingConfirmedClear === true
          ? 'Verifik confirmó que no figuran contratos de financiación registrados.'
          : financingStatus === 'query_error'
            ? 'Error al consultar el historial de financiación en Verifik.'
            : 'No disponible. No se ha confirmado si el vehículo ha tenido contratos de financiación o leasing.',
    cautionNotice:
      financingConfirmedClear === null
        ? 'La ausencia de información de financiación no confirma compra de contado ni ausencia de obligaciones financieras.'
        : null,
    fields: [
      {
        label: 'Registros de financiación',
        value: financingCount !== null ? String(financingCount) : 'No disponible',
        tone: financingCount && financingCount > 0 ? 'warning' : 'neutral',
      },
      {
        label: 'Prenda asociada activa',
        value:
          pledgesRisk?.detail?.activePledge === true
            ? 'Sí — verificar paz y salvo'
            : pledgesRisk?.confirmedClear === true
              ? 'No reporta prenda activa'
              : 'No confirmada',
      },
    ],
    records: financingList.slice(0, 15).map((f, idx) => ({
      id: `fin_${idx}`,
      title: cleanStr(f.financialEntity, 100) || 'Entidad financiera registrada',
      subtitle: cleanStr(f.financingType, 80) || 'Financiación vehicular',
      date:
        [
          f.startDate ? `Inicio: ${formatHistoryShortDate(f.startDate)}` : null,
          f.endDate ? `Fin: ${formatHistoryShortDate(f.endDate)}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
      badge: f.endDate ? 'Histórica' : 'Registrada',
      badgeTone: f.endDate ? 'neutral' : 'warning',
      meta:
        typeof f.financingMonths === 'number' && f.financingMonths > 0
          ? `Plazo: ${f.financingMonths} meses`
          : undefined,
    })),
  };

  // --- 16. Historial de kilometraje (cuando esté disponible) ---
  interface MileageEntry {
    id: string;
    date: string;
    km: number;
    source: string;
    detail?: string;
  }
  const mileageEntries: MileageEntry[] = [];
  if (vehicle) {
    if (vehicle.profile.odometer.currentKm > 0) {
      mileageEntries.push({
        id: 'odo_current',
        date: vehicle.profile.odometer.updatedAt || vehicle.updatedAt || nowIso,
        km: Math.round(vehicle.profile.odometer.currentKm),
        source: 'Odómetro registrado en Troppa',
        detail: 'Lectura actual guardada por el propietario',
      });
    }
    for (const [idx, h] of (vehicle.profile.odometer.history ?? []).slice(0, 15).entries()) {
      if (typeof h.km === 'number' && h.km > 0) {
        mileageEntries.push({
          id: `odo_h_${idx}`,
          date: h.date,
          km: Math.round(h.km),
          source: 'Historial de odómetro en Troppa',
        });
      }
    }
    for (const [idx, m] of (vehicle.profile.maintenanceHistory ?? []).slice(0, 20).entries()) {
      if (typeof m.km === 'number' && m.km > 0) {
        mileageEntries.push({
          id: `mnt_km_${m.id || idx}`,
          date: m.date,
          km: Math.round(m.km),
          source: 'Mantenimiento registrado en Troppa',
          detail: cleanStr(m.type, 80) || 'Servicio registrado',
        });
      }
    }
  }
  // Deduplicate identical (date-day, km) readings and sort newest first
  const seenKmKey = new Set<string>();
  const dedupedMileage = mileageEntries
    .filter((entry) => {
      const k = `${entry.date.slice(0, 10)}:${entry.km}`;
      if (seenKmKey.has(k)) return false;
      seenKmKey.add(k);
      return true;
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 20);

  const hasMileage = dedupedMileage.length > 0;
  const mileageHasInconsistency = dedupedMileage.some(
    (entry, idx) => idx < dedupedMileage.length - 1 && entry.km < dedupedMileage[idx + 1].km
  );

  const sectionKilometraje: PremiumHistorySection = {
    id: 'historial_kilometraje',
    title: 'Historial de kilometraje',
    status: hasMileage ? 'verified' : 'unavailable',
    confirmedClear: hasMileage ? !mileageHasInconsistency : null,
    sourceLabel: hasMileage
      ? 'Registros guardados en Troppa (odómetro y mantenimientos)'
      : 'Fuentes externas / Troppa (sin lecturas)',
    consultedAt: hasMileage ? dedupedMileage[0].date : null,
    updatedAt: hasMileage ? dedupedMileage[0].date : null,
    summaryText: hasMileage
      ? mileageHasInconsistency
        ? `Se encontraron ${dedupedMileage.length} lectura(s) de kilometraje con una posible inconsistencia en el orden cronológico.`
        : `Último kilometraje registrado: ${formatKm(dedupedMileage[0].km)} (${dedupedMileage.length} lectura(s) disponibles).`
      : 'No disponible. Ni PlacAPI/Verifik ni el historial del vehículo reportan lecturas de kilometraje.',
    cautionNotice: hasMileage
      ? 'Las lecturas provienen del historial registrado por el usuario en Troppa; PlacAPI y Verifik no reportaron telemetría oficial de odómetro.'
      : 'No se inventan ni estiman kilómetros cuando las fuentes no disponen de lecturas verificables.',
    fields: [
      {
        label: 'Última lectura disponible',
        value: hasMileage ? formatKm(dedupedMileage[0].km) : 'No disponible',
      },
      {
        label: 'Lecturas registradas',
        value: String(dedupedMileage.length),
      },
      {
        label: 'Consistencia cronológica',
        value: !hasMileage
          ? 'Sin lecturas para evaluar'
          : mileageHasInconsistency
            ? 'Revisar salto de kilometraje'
            : 'Consistente en registros disponibles',
        tone: !hasMileage ? 'neutral' : mileageHasInconsistency ? 'warning' : 'positive',
      },
    ],
    records: dedupedMileage.map((m) => ({
      id: m.id,
      title: formatKm(m.km),
      subtitle: m.detail || m.source,
      date: formatHistoryShortDate(m.date),
      badge: m.source.includes('Mantenimiento') ? 'Mantenimiento' : 'Odómetro',
      badgeTone: 'neutral',
    })),
  };

  // --- 1. Resumen vehicular (built last so it summarizes the other 15 sections accurately!) ---
  const detailSections: PremiumHistorySection[] = [
    sectionFichaTecnica,
    sectionPropietarios,
    sectionTraspasos,
    sectionAccidentes,
    sectionPerdidasTotales,
    sectionReparaciones,
    sectionEmbargosPrendas,
    sectionLimitaciones,
    sectionSoat,
    sectionRtm,
    sectionMultas,
    sectionImpuestos,
    sectionAvaluo,
    sectionFinanciacion,
    sectionKilometraje,
  ];

  const verifiedSectionsCount = detailSections.filter((s) => s.status === 'verified').length;
  const staleSectionsCount = detailSections.filter((s) => s.status === 'stale').length;
  const unavailableSectionsCount = detailSections.filter((s) => s.status === 'unavailable').length;
  const errorSectionsCount = detailSections.filter((s) => s.status === 'query_error').length;
  const riskAlertsSections = detailSections.filter((s) => s.confirmedClear === false);

  const completeness: IntelligenceCompleteness = intel
    ? intel.completeness
    : verifiedSectionsCount === 0
      ? 'unavailable'
      : unavailableSectionsCount > 0 || errorSectionsCount > 0
        ? 'partial'
        : 'complete';

  const isPartial = completeness === 'partial';
  const overallStatus: IntelligenceVerificationStatus = intel
    ? intel.overallStatus
    : errorSectionsCount > 0 && verifiedSectionsCount === 0
      ? 'query_error'
      : verifiedSectionsCount > 0
        ? 'verified'
        : 'unavailable';

  const statusBreakdown: IntelligenceStatusBreakdown = intel?.statusBreakdown ?? {
    verified: verifiedSectionsCount,
    stale: staleSectionsCount,
    unavailable: unavailableSectionsCount,
    query_error: errorSectionsCount,
  };

  const activeProviderNames =
    providers.length > 0
      ? providers
          .filter((p) => p.status === 'verified' || p.status === 'stale')
          .map((p) => p.providerName)
      : [];

  const summarySourceLabel =
    activeProviderNames.length > 0
      ? activeProviderNames.join(' + ')
      : isAuthorizedConsultation
        ? 'VehicleIntelligenceService (PlacAPI + Verifik)'
        : 'Perfil guardado en Troppa (sin consulta externa aún)';

  const summaryConfirmedClear: boolean | null =
    riskAlertsSections.length > 0
      ? false
      : completeness === 'complete' &&
          errorSectionsCount === 0 &&
          unavailableSectionsCount === 0 &&
          inconsistencies.length === 0
        ? true
        : null;

  const sectionResumen: PremiumHistorySection = {
    id: 'resumen_vehicular',
    title: 'Resumen vehicular',
    status: overallStatus,
    confirmedClear: summaryConfirmedClear,
    sourceLabel: summarySourceLabel,
    consultedAt: isAuthorizedConsultation ? consultedAt : vehicle?.updatedAt ?? null,
    updatedAt: updatedAtSource,
    summaryText: !isAuthorizedConsultation
      ? `Vista preliminar de ${cleanPlate}. Ejecuta una consulta consolidada en PlacAPI + Verifik para verificar antecedentes, propietarios, siniestros, multas, impuestos y avalúo.`
      : riskAlertsSections.length > 0
        ? `Informe ${isPartial ? 'parcial' : 'consolidado'} con ${riskAlertsSections.length} alerta(s) confirmada(s) en: ${riskAlertsSections.map((s) => s.title).join(', ')}.`
        : completeness === 'complete'
          ? `Informe consolidado completo desde todas las fuentes activas (${verifiedSectionsCount} de 15 secciones verificadas).`
          : `Informe parcial: ${verifiedSectionsCount} sección(es) verificada(s), ${unavailableSectionsCount} no disponible(s) y ${errorSectionsCount} con error de consulta.`,
    cautionNotice:
      isPartial || !isAuthorizedConsultation || inconsistencies.length > 0
        ? inconsistencies.length > 0
          ? `Se detectaron ${inconsistencies.length} inconsistencia(s) entre proveedores; revisa el detalle por fuente.`
          : 'Resultado parcial o pendiente de consulta completa: las secciones marcadas como "No disponible" o "Error de consulta" no deben interpretarse como favorables.'
        : null,
    fields: [
      {
        label: 'Cobertura del informe',
        value:
          completeness === 'complete'
            ? 'Completa'
            : completeness === 'partial'
              ? 'Parcial'
              : 'Sin consulta externa',
        tone:
          completeness === 'complete'
            ? 'positive'
            : completeness === 'partial'
              ? 'warning'
              : 'neutral',
      },
      {
        label: 'Secciones verificadas',
        value: `${verifiedSectionsCount} / 15`,
      },
      {
        label: 'Alertas confirmadas',
        value: String(riskAlertsSections.length),
        tone: riskAlertsSections.length > 0 ? 'danger' : 'neutral',
      },
      {
        label: 'Conservación autorizada',
        value: `Hasta ${formatHistoryShortDate(expiresAt)} (${effectiveRetentionDays} días)`,
      },
    ],
    records: [
      ...providers.map((p) => ({
        id: `prov_${p.providerId}`,
        title: p.providerName,
        subtitle: p.message || undefined,
        date: formatHistoryDisplayDate(p.consultedAt),
        badge: describeVerificationStatus(p.status).shortLabel,
        badgeTone: describeVerificationStatus(p.status).tone,
      })),
      ...inconsistencies.map((inc) => ({
        id: inc.id,
        title: `Inconsistencia: ${inc.fieldLabel}`,
        subtitle: inc.summary,
        badge: inc.severity === 'critical' ? 'Crítica' : 'Advertencia',
        badgeTone: (inc.severity === 'critical' ? 'danger' : 'warning') as 'danger' | 'warning',
      })),
    ],
  };

  // --------------------------------------------------------------------------
  // BUILD CHRONOLOGICAL VEHICLE LIFECYCLE TIMELINE (10 EVENT CATEGORIES)
  // Strictly grounded in available & authorized records; zero fabricated events,
  // zero third-party PII, confirmed-only ownership counts & tenure durations.
  // --------------------------------------------------------------------------
  const rawTimelineEvents: VehicleTimelineEvent[] = [];
  const seenEventKeys = new Set<string>();

  const pushTimelineEvent = (paramsEvt: {
    id: string;
    category: VehicleTimelineEventCategory;
    rawDate: string | null | undefined;
    title: string;
    description: string;
    sourceLabel: string;
    verificationStatus: IntelligenceVerificationStatus;
    severityTone: 'neutral' | 'positive' | 'warning' | 'danger';
    meta?: string;
    dedupeHint?: string;
  }) => {
    const cleanTitle = cleanStr(paramsEvt.title, 120);
    const cleanDesc = cleanStr(paramsEvt.description, 260);
    if (!cleanTitle || !cleanDesc) return;
    const normDate = normalizeTimelineDate(paramsEvt.rawDate);
    const dedupeKey = `${paramsEvt.category}|${normDate ?? 'undated'}|${(
      paramsEvt.dedupeHint || cleanTitle
    )
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 48)}`;
    if (seenEventKeys.has(dedupeKey)) return;
    seenEventKeys.add(dedupeKey);

    rawTimelineEvents.push({
      id: sanitizeFirestoreDocId(paramsEvt.id, 'evt'),
      category: paramsEvt.category,
      categoryLabel: VEHICLE_TIMELINE_CATEGORY_LABELS[paramsEvt.category],
      date: normDate,
      displayDate: normDate ? formatHistoryShortDate(normDate) : 'Fecha no reportada',
      title: cleanTitle,
      description: cleanDesc,
      sourceLabel: cleanStr(paramsEvt.sourceLabel, 120) || 'Fuente no especificada',
      verificationStatus: paramsEvt.verificationStatus,
      severityTone: paramsEvt.severityTone,
      ...(paramsEvt.meta ? { meta: cleanStr(paramsEvt.meta, 140) } : {}),
    });
  };

  // 1) Matrícula inicial
  const matriculaRawDate =
    intel?.identity.initialRegistrationDate.value ||
    bundle?.vehicle.fechaMatricula ||
    vehicle?.meta.authorizedTechnicalInfo?.fechaMatricula ||
    null;
  const matriculaNormDate = normalizeTimelineDate(matriculaRawDate);
  if (matriculaNormDate) {
    const transitOrg =
      cleanStr(intel?.identity.transitAuthority.value, 90) ||
      cleanStr(bundle?.vehicle.organismoTransito, 90) ||
      cleanStr(vehicle?.meta.authorizedTechnicalInfo?.organismoTransito, 90);
    const matriculaStatus: IntelligenceVerificationStatus =
      intel?.identity.initialRegistrationDate.verificationStatus ??
      (bundle?.vehicle.fechaMatricula ? fichaStatus : 'verified');
    const matriculaSource =
      intel?.identity.initialRegistrationDate.sourceLabel ||
      (bundle?.vehicle.fechaMatricula
        ? 'PlacAPI / RUNT'
        : vehicle?.meta.authorizedTechnicalInfo?.sourceProvider || 'Perfil verificado en Troppa');

    pushTimelineEvent({
      id: `tl_mat_${cleanPlate}`,
      category: 'matricula_inicial',
      rawDate: matriculaNormDate,
      title: 'Matrícula inicial del vehículo',
      description: transitOrg
        ? `Registro inicial de la placa ${cleanPlate} ante ${transitOrg}.`
        : `Registro inicial de la placa ${cleanPlate} en el historial vehicular.`,
      sourceLabel: matriculaSource,
      verificationStatus: matriculaStatus,
      severityTone: 'positive',
      meta: [
        brand !== 'No reportada' ? brand : null,
        line !== 'No reportada' ? line : null,
        year !== 'No reportado' ? `Modelo ${year}` : null,
      ]
        .filter(Boolean)
        .join(' · ') || undefined,
      dedupeHint: 'matricula_inicial',
    });
  }

  // 2) Confirmed Ownership Summary + Cambios de propietario (strictly anonymized)
  const placReportedOwnersCount =
    typeof bundle?.traspaso?.historicoPropietarios === 'number' &&
    bundle.traspaso.historicoPropietarios > 0
      ? bundle.traspaso.historicoPropietarios
      : typeof bundle?.antecedentes.historicoPropietarios === 'number' &&
          bundle.antecedentes.historicoPropietarios > 0
        ? bundle.antecedentes.historicoPropietarios
        : null;

  const ownerSourceConfirmed =
    (ownerStatus === 'verified' || ownerStatus === 'stale') && ownersCountVal !== null;
  const placOwnersConfirmed =
    !ownerSourceConfirmed &&
    placReportedOwnersCount !== null &&
    (transferStatus === 'verified' || transferStatus === 'stale' || fichaStatus === 'verified');

  const timelineOwnersCountConfirmed = ownerSourceConfirmed || placOwnersConfirmed;
  const timelineOwnersCount = ownerSourceConfirmed
    ? ownersCountVal
    : placOwnersConfirmed
      ? placReportedOwnersCount
      : null;
  const timelineOwnershipChangesCount =
    ownershipChangesVal !== null && timelineOwnersCountConfirmed
      ? ownershipChangesVal
      : timelineOwnersCount !== null && timelineOwnersCount >= 1
        ? Math.max(0, timelineOwnersCount - 1)
        : null;

  const confirmedTenures: ConfirmedOwnerTenureItem[] =
    ownerStatus === 'verified' || ownerStatus === 'stale'
      ? ownersTimeline.slice(0, 25).map((o) => {
          const acqNorm = normalizeTimelineDate(o.acquisitionDate);
          const endNorm = normalizeTimelineDate(o.endDate);
          const explicitProviderDuration = cleanStr(o.durationLabel, 60) || null;
          const computedFromConfirmedDates =
            explicitProviderDuration ||
            (acqNorm && endNorm
              ? computeConfirmedDurationLabel(acqNorm, endNorm)
              : acqNorm && o.isCurrent && (ownerDatum?.consultedAt || verifikBlock?.consultedAt)
                ? computeConfirmedDurationLabel(
                    acqNorm,
                    ownerDatum?.consultedAt || verifikBlock?.consultedAt || consultedAt
                  )
                : null);

          const safeCategory: 'persona_natural' | 'persona_juridica' | 'no_especificado' =
            o.ownerCategory === 'persona_juridica'
              ? 'persona_juridica'
              : o.ownerCategory === 'persona_natural'
                ? 'persona_natural'
                : 'no_especificado';

          const anonymizedLabel = o.isCurrent
            ? `Propietario #${o.order} (Actual)`
            : `Propietario #${o.order}`;

          return {
            order: o.order,
            label: anonymizedLabel,
            ownerCategory: safeCategory,
            isCurrent: Boolean(o.isCurrent),
            acquisitionDate: acqNorm,
            endDate: endNorm,
            durationLabel: computedFromConfirmedDates,
            durationConfirmed: Boolean(computedFromConfirmedDates),
            sourceLabel: sectionPropietarios.sourceLabel,
            verificationStatus: ownerStatus,
          };
        })
      : [];

  const ownershipSummary: TimelineOwnershipSummary = {
    ownersCountConfirmed: timelineOwnersCountConfirmed,
    ownersCount: timelineOwnersCount,
    ownershipChangesCount: timelineOwnershipChangesCount,
    sourceLabel: ownerSourceConfirmed
      ? sectionPropietarios.sourceLabel
      : placOwnersConfirmed
        ? 'PlacAPI / RUNT'
        : sectionPropietarios.sourceLabel,
    verificationStatus: ownerSourceConfirmed
      ? ownerStatus
      : placOwnersConfirmed
        ? transferStatus === 'verified' || transferStatus === 'stale'
          ? transferStatus
          : fichaStatus
        : ownerStatus,
    consultedAt:
      sectionPropietarios.consultedAt ??
      (placOwnersConfirmed ? sectionTraspasos.consultedAt ?? consultedAt : null),
    tenures: confirmedTenures,
    privacyNotice:
      'Por protección de datos personales (Ley 1581 de 2012), se omiten nombres y documentos de identidad de terceros. La cantidad de propietarios y tiempos de permanencia se muestran únicamente cuando están confirmados por una fuente autorizada.',
  };

  for (const tenure of confirmedTenures) {
    const catText =
      tenure.ownerCategory === 'persona_juridica'
        ? 'Persona Jurídica'
        : tenure.ownerCategory === 'persona_natural'
          ? 'Persona Natural'
          : 'Tipo no especificado';
    const isFirstOwner = tenure.order === 1;
    const durationPart =
      tenure.durationConfirmed && tenure.durationLabel
        ? ` Permanencia confirmada: ${tenure.durationLabel}.`
        : '';
    const periodPart = [
      tenure.acquisitionDate ? `Inicio: ${formatHistoryShortDate(tenure.acquisitionDate)}` : null,
      tenure.isCurrent
        ? 'Vigente a la fecha de consulta'
        : tenure.endDate
          ? `Fin: ${formatHistoryShortDate(tenure.endDate)}`
          : null,
    ]
      .filter(Boolean)
      .join(' · ');

    pushTimelineEvent({
      id: `tl_own_${tenure.order}`,
      category: 'cambio_propietario',
      rawDate: tenure.acquisitionDate,
      title: isFirstOwner
        ? `Primer propietario registrado (${catText})`
        : `Cambio de propietario — ${tenure.label}`,
      description: isFirstOwner
        ? `Inicio de propiedad anónima (${catText}) sin exposición de identidad personal.${durationPart}`
        : `Transferencia a ${tenure.label} (${catText}) con identidad protegida.${durationPart}`,
      sourceLabel: tenure.sourceLabel,
      verificationStatus: tenure.verificationStatus,
      severityTone: 'neutral',
      meta: periodPart || undefined,
      dedupeHint: `owner_${tenure.order}`,
    });
  }

  // 3) Traspasos y 10) Otros trámites registrados (from PlacAPI traspasos + RUNT trámites)
  const combinedTramitesWithOrigin: Array<{
    item: { tipo: string; fecha: string | null; organismo: string | null; estado: string | null; detalle: string | null };
    sourceLabel: string;
    status: IntelligenceVerificationStatus;
    forceTraspaso?: boolean;
  }> = [
    ...(traspasoObj?.traspasos ?? []).map((t) => ({
      item: t,
      sourceLabel: transferDatum?.sourceLabel || 'PlacAPI / RUNT Traspasos',
      status: transferStatus === 'unavailable' ? ('verified' as const) : transferStatus,
      forceTraspaso: true,
    })),
    ...(bundle?.vehicle.tramites ?? []).map((t) => ({
      item: t,
      sourceLabel: intel?.identity.brand.sourceLabel || 'PlacAPI / RUNT Trámites',
      status: fichaStatus === 'unavailable' ? ('verified' as const) : fichaStatus,
      forceTraspaso: false,
    })),
  ];

  for (const [idx, entry] of combinedTramitesWithOrigin.slice(0, 35).entries()) {
    const t = entry.item;
    const cat: VehicleTimelineEventCategory = entry.forceTraspaso
      ? 'traspaso'
      : classifyTramiteTimelineCategory(t.tipo, t.detalle);
    const cleanTipo = cleanStr(t.tipo, 100) || (cat === 'traspaso' ? 'Traspaso de propiedad' : 'Trámite RUNT');
    const descParts = [
      cleanStr(t.detalle, 150) || `${cleanTipo} registrado ante organismo de tránsito.`,
      t.organismo ? `Organismo: ${cleanStr(t.organismo, 80)}.` : null,
      t.estado ? `Estado: ${cleanStr(t.estado, 40)}.` : null,
    ].filter(Boolean);

    pushTimelineEvent({
      id: `tl_trm_${cat}_${idx}`,
      category: cat,
      rawDate: t.fecha,
      title: cleanTipo,
      description: descParts.join(' '),
      sourceLabel: entry.sourceLabel,
      verificationStatus: entry.status,
      severityTone:
        cat === 'constitucion_prenda'
          ? 'warning'
          : cat === 'levantamiento_prenda'
            ? 'positive'
            : 'neutral',
      meta: [t.organismo ? cleanStr(t.organismo, 70) : null, t.estado ? cleanStr(t.estado, 36) : null]
        .filter(Boolean)
        .join(' · ') || undefined,
      dedupeHint: `${cleanTipo}_${t.organismo ?? ''}`,
    });
  }

  // 4) Accidentes y 5) Siniestros (from PlacAPI Aseguradoras / Fasecolda)
  if (siniestrosObj?.available && allClaims.length > 0) {
    for (const [idx, claim] of allClaims.slice(0, 20).entries()) {
      const claimCategory = classifyClaimTimelineCategory(
        claim.tipo,
        claim.descripcion,
        claim.amparo,
        Boolean(claim.perdidaTotal)
      );
      const claimTitle =
        cleanStr(claim.tipo, 100) ||
        (claimCategory === 'accidente' ? 'Accidente reportado' : 'Siniestro reportado');
      const descParts = [
        cleanStr(claim.descripcion, 160) ||
          (claim.amparo ? `Amparo: ${cleanStr(claim.amparo, 80)}.` : 'Reclamación registrada ante aseguradora.'),
        typeof claim.valorIndemnizado === 'number' && claim.valorIndemnizado > 0
          ? `Valor indemnizado: ${formatCop(claim.valorIndemnizado)}.`
          : null,
        claim.perdidaTotal ? 'Clasificado como pérdida total.' : null,
      ].filter(Boolean);

      pushTimelineEvent({
        id: `tl_clm_${idx}`,
        category: claimCategory,
        rawDate: claim.fecha,
        title: claimTitle,
        description: descParts.join(' '),
        sourceLabel: accRisk?.sourceLabel || 'PlacAPI / Aseguradoras (Siniestros)',
        verificationStatus: accStatus === 'unavailable' ? 'verified' : accStatus,
        severityTone: claim.perdidaTotal || claimCategory === 'siniestro' ? 'danger' : 'warning',
        meta: [
          claim.aseguradora ? `Aseguradora: ${cleanStr(claim.aseguradora, 70)}` : null,
          claim.amparo ? cleanStr(claim.amparo, 60) : null,
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
        dedupeHint: `${claimTitle}_${claim.aseguradora ?? ''}_${claim.valorIndemnizado ?? ''}`,
      });
    }
  }

  // 6) Constitución de prendas y 7) Levantamiento de prendas (Verifik + PlacAPI)
  const verifikPledgeStatus: IntelligenceVerificationStatus =
    pledgesRisk?.verificationStatus && pledgesRisk.verificationStatus !== 'unavailable'
      ? pledgesRisk.verificationStatus
      : verifikBlock?.available
        ? 'verified'
        : 'unavailable';

  for (const [idx, p] of verifikPledges.slice(0, 15).entries()) {
    const entity = cleanStr(p.financialEntity, 90) || 'Entidad acreedora registrada';
    const finType = cleanStr(p.financingType, 60);
    pushTimelineEvent({
      id: `tl_pr_const_${idx}`,
      category: 'constitucion_prenda',
      rawDate: p.startDate,
      title: `Constitución de prenda — ${entity}`,
      description: [
        `Registro de garantía prendaria a favor de ${entity}${finType ? ` (${finType})` : ''}.`,
        p.status ? `Estado reportado: ${cleanStr(p.status, 50)}.` : null,
      ]
        .filter(Boolean)
        .join(' '),
      sourceLabel: 'Verifik (Historial de Prendas)',
      verificationStatus: verifikPledgeStatus,
      severityTone: p.active === true ? 'danger' : 'warning',
      meta: `Propietario #${p.ownerOrder} (identidad protegida)`,
      dedupeHint: `const_prenda_${entity}`,
    });

    const isLifted =
      p.active === false ||
      Boolean(p.endDate) ||
      /levantad|cancelad|extinguid/i.test(p.status ?? '');
    if (isLifted) {
      pushTimelineEvent({
        id: `tl_pr_lev_${idx}`,
        category: 'levantamiento_prenda',
        rawDate: p.endDate,
        title: `Levantamiento de prenda — ${entity}`,
        description: `Cancelación o levantamiento de la prenda registrada con ${entity}${p.status ? ` (${cleanStr(p.status, 50)})` : ''}.`,
        sourceLabel: 'Verifik (Historial de Prendas)',
        verificationStatus: verifikPledgeStatus,
        severityTone: 'positive',
        meta: `Propietario #${p.ownerOrder} (identidad protegida)`,
        dedupeHint: `lev_prenda_${entity}`,
      });
    }
  }

  for (const [idx, prendaText] of prendasPlacList.slice(0, 12).entries()) {
    const cleaned = cleanStr(prendaText, 160);
    if (!cleaned) continue;
    const isLifted = /levantad|cancelad|extinguid/i.test(cleaned);
    pushTimelineEvent({
      id: `tl_pr_plac_${idx}`,
      category: isLifted ? 'levantamiento_prenda' : 'constitucion_prenda',
      rawDate: null,
      title: isLifted ? 'Levantamiento de prenda (RUNT)' : 'Prenda registrada en RUNT',
      description: cleaned,
      sourceLabel: 'PlacAPI / RUNT Antecedentes',
      verificationStatus: embargosStatus === 'unavailable' ? 'verified' : embargosStatus,
      severityTone: isLifted ? 'positive' : 'warning',
      dedupeHint: cleaned,
    });
  }

  // 8) Revisiones tecnomecánicas (PlacAPI vigente + histórico, or verified Troppa garage record)
  const rtmItemsForTimeline = [
    ...(rtmVigente ? [{ item: rtmVigente, isCurrent: true }] : []),
    ...rtmHist.slice(0, 15).map((item) => ({ item, isCurrent: false })),
  ];
  if (rtmItemsForTimeline.length > 0) {
    for (const [idx, entry] of rtmItemsForTimeline.entries()) {
      const r = entry.item;
      const cda = cleanStr(r.cda, 90) || 'Centro de Diagnóstico Automotor (CDA)';
      const eventDate = r.fechaExpedicion || r.fechaVencimiento;
      const dateContext = r.fechaExpedicion
        ? r.fechaVencimiento
          ? `Vigente hasta ${formatHistoryShortDate(r.fechaVencimiento)}.`
          : 'Certificado expedido ante RUNT.'
        : r.fechaVencimiento
          ? `Fecha de vencimiento reportada: ${formatHistoryShortDate(r.fechaVencimiento)}.`
          : 'Revisión registrada en RUNT.';

      pushTimelineEvent({
        id: `tl_rtm_${idx}`,
        category: 'revision_tecnomecanica',
        rawDate: eventDate,
        title: entry.isCurrent
          ? `Revisión tecnomecánica vigente — ${cda}`
          : `Revisión tecnomecánica — ${cda}`,
        description: [
          r.numeroCertificado
            ? `Certificado ${cleanStr(r.numeroCertificado, 48)} emitido por ${cda}.`
            : `Revisión registrada en ${cda}.`,
          dateContext,
          r.estado ? `Estado: ${cleanStr(r.estado, 36)}.` : null,
        ]
          .filter(Boolean)
          .join(' '),
        sourceLabel: rtmDatum?.sourceLabel || 'PlacAPI / RUNT RTM',
        verificationStatus: rtmStatus === 'unavailable' ? 'verified' : rtmStatus,
        severityTone: r.estado?.toLowerCase().includes('venc') ? 'warning' : 'positive',
        meta: r.numeroCertificado ? `Certificado ${cleanStr(r.numeroCertificado, 40)}` : undefined,
        dedupeHint: `${r.numeroCertificado ?? cda}_${r.fechaVencimiento ?? ''}`,
      });
    }
  } else if (rtmDatum?.value?.issueDate || rtmDatum?.value?.expiryDate) {
    const cda = cleanStr(rtmDatum.value.cdaName, 90) || 'CDA registrado';
    pushTimelineEvent({
      id: 'tl_rtm_datum',
      category: 'revision_tecnomecanica',
      rawDate: rtmDatum.value.issueDate || rtmDatum.value.expiryDate,
      title: `Revisión tecnomecánica — ${cda}`,
      description: rtmDatum.value.expiryDate
        ? `Revisión tecnomecánica con vencimiento ${formatHistoryShortDate(rtmDatum.value.expiryDate)}.`
        : 'Certificado de Revisión Tecnomecánica registrado.',
      sourceLabel: rtmDatum.sourceLabel || 'PlacAPI / RUNT RTM',
      verificationStatus: rtmDatum.verificationStatus,
      severityTone: 'positive',
      dedupeHint: `rtm_${rtmDatum.value.expiryDate ?? cda}`,
    });
  } else if (garageRtmExpiry && vehicle?.meta.rtmCheckedAt) {
    const cda = cleanStr(vehicle.meta.rtmCdaName, 90) || 'CDA guardado en Troppa';
    pushTimelineEvent({
      id: 'tl_rtm_garage',
      category: 'revision_tecnomecanica',
      rawDate: garageRtmExpiry,
      title: `Vigencia RTM guardada — ${cda}`,
      description: `Revisión tecnomecánica registrada en tu garaje con vencimiento ${formatHistoryShortDate(garageRtmExpiry)}.`,
      sourceLabel: 'Registro guardado en Troppa',
      verificationStatus: rtmStatus,
      severityTone: 'neutral',
      dedupeHint: `rtm_garage_${garageRtmExpiry}`,
    });
  }

  // 9) Expedición de seguros (SOAT vigente + histórico + Pólizas RC + fallback Troppa)
  const soatItemsForTimeline = [
    ...(soatVigente ? [{ item: soatVigente, isCurrent: true }] : []),
    ...soatHist.slice(0, 15).map((item) => ({ item, isCurrent: false })),
  ];
  if (soatItemsForTimeline.length > 0) {
    for (const [idx, entry] of soatItemsForTimeline.entries()) {
      const s = entry.item;
      const insurer = cleanStr(s.aseguradora, 90) || 'Aseguradora autorizada';
      const issueDate = s.fechaExpedicion || s.fechaInicio || s.fechaVencimiento;
      const vigText = [
        s.fechaInicio ? `Inicio: ${formatHistoryShortDate(s.fechaInicio)}` : null,
        s.fechaVencimiento ? `Vence: ${formatHistoryShortDate(s.fechaVencimiento)}` : null,
      ]
        .filter(Boolean)
        .join(' · ');

      pushTimelineEvent({
        id: `tl_soat_${idx}`,
        category: 'expedicion_seguro',
        rawDate: issueDate,
        title: entry.isCurrent
          ? `Expedición de SOAT vigente — ${insurer}`
          : `Expedición de SOAT — ${insurer}`,
        description: [
          s.numeroPoliza
            ? `Póliza SOAT ${cleanStr(s.numeroPoliza, 48)} expedida por ${insurer}.`
            : `Póliza SOAT expedida por ${insurer}.`,
          vigText ? `Vigencia: ${vigText}.` : null,
          s.estado ? `Estado: ${cleanStr(s.estado, 36)}.` : null,
        ]
          .filter(Boolean)
          .join(' '),
        sourceLabel: soatDatum?.sourceLabel || 'PlacAPI / RUNT SOAT',
        verificationStatus: soatStatus === 'unavailable' ? 'verified' : soatStatus,
        severityTone: s.estado?.toLowerCase().includes('venc') ? 'warning' : 'positive',
        meta: s.numeroPoliza ? `Póliza ${cleanStr(s.numeroPoliza, 40)}` : undefined,
        dedupeHint: `${s.numeroPoliza ?? insurer}_${s.fechaVencimiento ?? ''}`,
      });
    }
  } else if (soatDatum?.value?.startDate || soatDatum?.value?.expiryDate) {
    const insurer = cleanStr(soatDatum.value.insurer, 90) || 'Aseguradora SOAT';
    pushTimelineEvent({
      id: 'tl_soat_datum',
      category: 'expedicion_seguro',
      rawDate: soatDatum.value.startDate || soatDatum.value.expiryDate,
      title: `Expedición de SOAT — ${insurer}`,
      description: soatDatum.value.expiryDate
        ? `Póliza SOAT registrada con vencimiento ${formatHistoryShortDate(soatDatum.value.expiryDate)}.`
        : 'Póliza SOAT registrada.',
      sourceLabel: soatDatum.sourceLabel || 'PlacAPI / RUNT SOAT',
      verificationStatus: soatDatum.verificationStatus,
      severityTone: 'positive',
      dedupeHint: `soat_${soatDatum.value.expiryDate ?? insurer}`,
    });
  } else if (garageSoatExpiry && vehicle?.meta.soatCheckedAt) {
    const insurer = cleanStr(vehicle.meta.soatInsurer, 90) || 'Aseguradora guardada';
    pushTimelineEvent({
      id: 'tl_soat_garage',
      category: 'expedicion_seguro',
      rawDate: garageSoatExpiry,
      title: `Vigencia SOAT guardada — ${insurer}`,
      description: `SOAT registrado en tu garaje con vencimiento ${formatHistoryShortDate(garageSoatExpiry)}.`,
      sourceLabel: 'Registro guardado en Troppa',
      verificationStatus: soatStatus,
      severityTone: 'neutral',
      dedupeHint: `soat_garage_${garageSoatExpiry}`,
    });
  }

  for (const [idx, rc] of (bundle?.vehicle.polizasRc ?? []).slice(0, 10).entries()) {
    const insurer = cleanStr(rc.aseguradora, 90) || 'Aseguradora RC';
    const tipoRc = cleanStr(rc.tipo, 60) || 'Póliza RC';
    pushTimelineEvent({
      id: `tl_rc_${idx}`,
      category: 'expedicion_seguro',
      rawDate: rc.fechaInicio || rc.fechaVencimiento,
      title: `Expedición de ${tipoRc} — ${insurer}`,
      description: [
        rc.numeroPoliza
          ? `Póliza ${cleanStr(rc.numeroPoliza, 48)} expedida por ${insurer}.`
          : `${tipoRc} registrada con ${insurer}.`,
        rc.fechaVencimiento ? `Vence: ${formatHistoryShortDate(rc.fechaVencimiento)}.` : null,
        rc.estado ? `Estado: ${cleanStr(rc.estado, 36)}.` : null,
      ]
        .filter(Boolean)
        .join(' '),
      sourceLabel: 'PlacAPI / RUNT Pólizas RC',
      verificationStatus: fichaStatus === 'unavailable' ? 'verified' : fichaStatus,
      severityTone: 'positive',
      dedupeHint: `rc_${rc.numeroPoliza ?? insurer}_${rc.fechaVencimiento ?? ''}`,
    });
  }

  // 10b) Additional legal / administrative events (embargos, normalización, tarjeta de operación)
  for (const [idx, emb] of embargosList.slice(0, 10).entries()) {
    const embTipo = cleanStr(emb.tipo, 100) || 'Embargo o limitación judicial';
    pushTimelineEvent({
      id: `tl_emb_${idx}`,
      category: 'otro_tramite',
      rawDate: emb.fecha,
      title: embTipo,
      description: [
        cleanStr(emb.detalle, 150) || `${embTipo} registrado en antecedentes RUNT.`,
        emb.entidad ? `Entidad: ${cleanStr(emb.entidad, 80)}.` : null,
        emb.estado ? `Estado: ${cleanStr(emb.estado, 36)}.` : null,
      ]
        .filter(Boolean)
        .join(' '),
      sourceLabel: liensRisk?.sourceLabel || 'PlacAPI / RUNT Antecedentes',
      verificationStatus: embargosStatus === 'unavailable' ? 'verified' : embargosStatus,
      severityTone: 'danger',
      meta: emb.documento ? `Oficio: ${cleanStr(emb.documento, 48)}` : undefined,
      dedupeHint: `emb_${embTipo}_${emb.entidad ?? ''}`,
    });
  }

  if (bundle?.vehicle.normalizacion?.tieneDeficiencia) {
    const norm = bundle.vehicle.normalizacion;
    pushTimelineEvent({
      id: 'tl_norm_0',
      category: 'otro_tramite',
      rawDate: norm.fecha,
      title: 'Registro de normalización de matrícula',
      description:
        cleanStr(norm.descripcion, 180) ||
        `Alerta de normalización reportada en RUNT${norm.estado ? ` (${cleanStr(norm.estado, 40)})` : ''}.`,
      sourceLabel: 'PlacAPI / RUNT',
      verificationStatus: fichaStatus === 'unavailable' ? 'verified' : fichaStatus,
      severityTone: 'warning',
      dedupeHint: 'normalizacion_matricula',
    });
  }

  if (bundle?.vehicle.tarjetaOperacion?.numero) {
    const to = bundle.vehicle.tarjetaOperacion;
    pushTimelineEvent({
      id: 'tl_tarj_op_0',
      category: 'otro_tramite',
      rawDate: to.fechaExpedicion || to.fechaVencimiento,
      title: 'Expedición de tarjeta de operación',
      description: [
        `Tarjeta N.º ${cleanStr(to.numero, 40)}${to.empresa ? ` — ${cleanStr(to.empresa, 80)}` : ''}.`,
        to.modalidad ? `Modalidad: ${cleanStr(to.modalidad, 50)}.` : null,
        to.fechaVencimiento ? `Vence: ${formatHistoryShortDate(to.fechaVencimiento)}.` : null,
      ]
        .filter(Boolean)
        .join(' '),
      sourceLabel: 'PlacAPI / RUNT',
      verificationStatus: fichaStatus === 'unavailable' ? 'verified' : fichaStatus,
      severityTone: 'neutral',
      dedupeHint: `tarjeta_operacion_${to.numero}`,
    });
  }

  // Sort chronologically ascending (oldest -> newest); undated events placed cleanly at end
  const sortedTimelineEvents = [...rawTimelineEvents]
    .sort((a, b) => {
      const aMs = parseTimelineDateMs(a.date);
      const bMs = parseTimelineDateMs(b.date);
      if (aMs !== null && bMs !== null) {
        if (aMs !== bMs) return aMs - bMs;
        return (
          TIMELINE_CATEGORY_SORT_PRIORITY[a.category] -
          TIMELINE_CATEGORY_SORT_PRIORITY[b.category]
        );
      }
      if (aMs !== null) return -1;
      if (bMs !== null) return 1;
      return (
        TIMELINE_CATEGORY_SORT_PRIORITY[a.category] -
        TIMELINE_CATEGORY_SORT_PRIORITY[b.category]
      );
    })
    .slice(0, 80);

  const datedEventsCount = sortedTimelineEvents.filter((e) => e.date !== null).length;
  const undatedEventsCount = sortedTimelineEvents.length - datedEventsCount;
  const availableCategories = VEHICLE_TIMELINE_CATEGORY_ORDER.filter((cat) =>
    sortedTimelineEvents.some((e) => e.category === cat)
  );

  const timelineNotice: string | null =
    sortedTimelineEvents.length === 0
      ? 'No se registran acontecimientos verificados aún. Ejecuta una consulta autorizada en PlacAPI + Verifik para generar la línea de tiempo.'
      : isPartial || !isAuthorizedConsultation
        ? 'Línea de tiempo parcial: muestra únicamente acontecimientos disponibles y verificados por las fuentes consultadas. No se inventan fechas ni eventos.'
        : undatedEventsCount > 0
          ? `${undatedEventsCount} acontecimiento(s) fueron reportados sin fecha exacta por la fuente y se muestran al final.`
          : null;

  const timeline: VehicleLifecycleTimeline = {
    events: sortedTimelineEvents,
    totalEventsCount: sortedTimelineEvents.length,
    datedEventsCount,
    undatedEventsCount,
    ownershipSummary,
    availableCategories,
    thirdPartyPiiProtected: true,
    generatedAt: consultedAt,
    notice: timelineNotice,
  };

  return {
    id: reportId,
    reportId,
    vehicleId: vehicle?.id ? sanitizeFirestoreDocId(vehicle.id, 'veh') : '',
    plate: cleanPlate,
    vehicleType,
    brand,
    line,
    model,
    year,
    color,
    sideImageStoragePath: vehicle?.meta.sideImageStoragePath ?? null,
    sideImageUrl: vehicle?.meta.sideImageUrl ?? null,
    consultedAt,
    updatedAtSource,
    completeness,
    isPartial,
    overallStatus,
    statusBreakdown,
    effectiveRetentionDays,
    expiresAt,
    thirdPartyPiiProtected: true,
    providerRetentions,
    providers,
    inconsistencies,
    sections: [sectionResumen, ...detailSections],
    timeline,
    isAuthorizedConsultation,
    consentVersion: LEY_1581_CONSENT_VERSION,
  };
}

// ============================================================================
// CLOUD SERIALIZATION & VOLUMETRIC BOUNDS (FIRESTORE-SAFE, ZERO THIRD-PARTY PII)
// ============================================================================

const VALID_SECTION_IDS = new Set<string>(PREMIUM_HISTORY_SECTION_ORDER);
const VALID_STATUSES = new Set<string>(['verified', 'stale', 'unavailable', 'query_error']);
const VALID_COMPLETENESS = new Set<string>(['complete', 'partial', 'unavailable']);

export interface SanitizedPremiumHistoryCloudPayload {
  ownerId: string;
  vehicleId: string;
  reportId: string;
  plate: string;
  vehicleType: 'carro' | 'moto';
  brand: string;
  line: string;
  model: string;
  year: string;
  color: string;
  sideImageStoragePath?: string;
  consultedAt: string;
  updatedAtSource: string;
  completeness: IntelligenceCompleteness;
  isPartial: boolean;
  overallStatus: IntelligenceVerificationStatus;
  statusBreakdown: IntelligenceStatusBreakdown;
  effectiveRetentionDays: number;
  expiresAt: string;
  thirdPartyPiiProtected: true;
  providerRetentions: PremiumHistoryProviderRetention[];
  providers: PremiumHistoryProviderSummary[];
  inconsistencies: PremiumHistoryInconsistencySummary[];
  sections: PremiumHistorySection[];
  timeline: VehicleLifecycleTimeline;
  pdfReport?: {
    reportNumber: string;
    fileName: string;
    storagePath: string;
    storageBackend: 'firebase_storage' | 'server_private_vault';
    sizeBytes: number;
    sha256Hex: string;
    verificationCode: string;
    expiresAt: string;
    status?: PremiumPdfReportStatus;
    fileExists?: boolean;
    savedToMyDocuments?: boolean;
  };
  consentVersion: string;
}

function sanitizeTimelineForCloud(
  rawTimeline: VehicleLifecycleTimeline | null | undefined,
  fallbackGeneratedAt: string
): VehicleLifecycleTimeline {
  if (!rawTimeline || typeof rawTimeline !== 'object') {
    return buildEmptyTimeline(fallbackGeneratedAt);
  }

  const sanitizedEvents: VehicleTimelineEvent[] = (rawTimeline.events ?? [])
    .filter((e) => e && VALID_TIMELINE_CATEGORIES.has(e.category))
    .slice(0, 80)
    .map((e, idx) => {
      const normDate = normalizeTimelineDate(e.date);
      const safeTone =
        e.severityTone === 'positive' ||
        e.severityTone === 'warning' ||
        e.severityTone === 'danger'
          ? e.severityTone
          : 'neutral';
      return {
        id: sanitizeFirestoreDocId(e.id || `evt_${idx}`, 'evt'),
        category: e.category,
        categoryLabel: VEHICLE_TIMELINE_CATEGORY_LABELS[e.category],
        date: normDate,
        displayDate: normDate ? formatHistoryShortDate(normDate) : 'Fecha no reportada',
        title: cleanStr(e.title, 120) || VEHICLE_TIMELINE_CATEGORY_LABELS[e.category],
        description: cleanStr(e.description, 260),
        sourceLabel: cleanStr(e.sourceLabel, 120) || 'Fuente no especificada',
        verificationStatus: VALID_STATUSES.has(e.verificationStatus)
          ? e.verificationStatus
          : 'unavailable',
        severityTone: safeTone,
        ...(e.meta ? { meta: cleanStr(e.meta, 140) } : {}),
      };
    });

  const rawOwner = rawTimeline.ownershipSummary;
  const sanitizedTenures: ConfirmedOwnerTenureItem[] = (rawOwner?.tenures ?? [])
    .slice(0, 25)
    .map((t, idx) => {
      const order = Math.max(1, Math.min(200, Math.round(Number(t.order) || idx + 1)));
      const acqNorm = normalizeTimelineDate(t.acquisitionDate);
      const endNorm = normalizeTimelineDate(t.endDate);
      const safeDur = t.durationConfirmed && t.durationLabel ? cleanStr(t.durationLabel, 60) : null;
      return {
        order,
        label: t.isCurrent ? `Propietario #${order} (Actual)` : `Propietario #${order}`,
        ownerCategory:
          t.ownerCategory === 'persona_juridica'
            ? 'persona_juridica'
            : t.ownerCategory === 'persona_natural'
              ? 'persona_natural'
              : 'no_especificado',
        isCurrent: Boolean(t.isCurrent),
        acquisitionDate: acqNorm,
        endDate: endNorm,
        durationLabel: safeDur,
        durationConfirmed: Boolean(safeDur),
        sourceLabel: cleanStr(t.sourceLabel, 120) || 'Verifik',
        verificationStatus: VALID_STATUSES.has(t.verificationStatus)
          ? t.verificationStatus
          : 'unavailable',
      };
    });

  const ownersCountConfirmed = Boolean(rawOwner?.ownersCountConfirmed);
  const safeOwnersCount =
    ownersCountConfirmed && typeof rawOwner?.ownersCount === 'number' && Number.isFinite(rawOwner.ownersCount)
      ? Math.max(0, Math.min(200, Math.round(rawOwner.ownersCount)))
      : null;
  const safeChangesCount =
    ownersCountConfirmed &&
    typeof rawOwner?.ownershipChangesCount === 'number' &&
    Number.isFinite(rawOwner.ownershipChangesCount)
      ? Math.max(0, Math.min(200, Math.round(rawOwner.ownershipChangesCount)))
      : null;

  const datedCount = sanitizedEvents.filter((e) => e.date !== null).length;
  const undatedCount = sanitizedEvents.length - datedCount;
  const availableCategories = VEHICLE_TIMELINE_CATEGORY_ORDER.filter((cat) =>
    sanitizedEvents.some((e) => e.category === cat)
  );

  return {
    events: sanitizedEvents,
    totalEventsCount: sanitizedEvents.length,
    datedEventsCount: datedCount,
    undatedEventsCount: undatedCount,
    ownershipSummary: {
      ownersCountConfirmed: ownersCountConfirmed && safeOwnersCount !== null,
      ownersCount: safeOwnersCount,
      ownershipChangesCount: safeChangesCount,
      sourceLabel: cleanStr(rawOwner?.sourceLabel, 120) || 'Verifik / PlacAPI',
      verificationStatus: VALID_STATUSES.has(String(rawOwner?.verificationStatus))
        ? rawOwner.verificationStatus
        : 'unavailable',
      consultedAt: cleanOptionalDate(rawOwner?.consultedAt),
      tenures: sanitizedTenures,
      privacyNotice:
        cleanStr(rawOwner?.privacyNotice, 260) ||
        'Por protección de datos personales (Ley 1581 de 2012), se omiten nombres y documentos de identidad de terceros.',
    },
    availableCategories,
    thirdPartyPiiProtected: true,
    generatedAt: cleanStr(rawTimeline.generatedAt, 40) || fallbackGeneratedAt,
    notice: rawTimeline.notice ? cleanStr(rawTimeline.notice, 260) : null,
  };
}

export function sanitizePremiumVehicleHistoryForCloud(params: {
  uid: string;
  report: PremiumVehicleHistoryReport;
}): SanitizedPremiumHistoryCloudPayload {
  const { uid, report } = params;
  const safePlate = sanitizePlateForCloud(report.plate) || 'AAA000';
  const safeReportId = sanitizeFirestoreDocId(report.reportId || report.id, 'hvp');
  const safeVehicleId = report.vehicleId ? sanitizeFirestoreDocId(report.vehicleId, 'veh') : '';
  const retentionDays = Math.max(
    1,
    Math.min(
      PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays,
      Math.round(report.effectiveRetentionDays || 30)
    )
  );
  const consultedAt = cleanStr(report.consultedAt, 40) || new Date().toISOString();
  const consultedMs = Date.parse(consultedAt);
  const expiresAt =
    cleanStr(report.expiresAt, 40) ||
    computeRetentionExpiryIso(retentionDays, Number.isFinite(consultedMs) ? consultedMs : Date.now());

  const sanitizedSections: PremiumHistorySection[] = report.sections
    .filter((s) => VALID_SECTION_IDS.has(s.id))
    .slice(0, 16)
    .map((s) => ({
      id: s.id,
      title: cleanStr(s.title, 80) || s.id,
      status: VALID_STATUSES.has(s.status) ? s.status : 'unavailable',
      confirmedClear:
        s.confirmedClear === true ? true : s.confirmedClear === false ? false : null,
      sourceLabel: cleanStr(s.sourceLabel, 140) || 'Fuente no especificada',
      consultedAt: cleanOptionalDate(s.consultedAt),
      updatedAt: cleanOptionalDate(s.updatedAt),
      summaryText: cleanStr(s.summaryText, 320),
      cautionNotice: s.cautionNotice ? cleanStr(s.cautionNotice, 260) : null,
      fields: (s.fields ?? []).slice(0, 18).map((f) => ({
        label: cleanStr(f.label, 80),
        value: cleanStr(f.value, 140),
        ...(f.tone ? { tone: f.tone } : {}),
      })),
      records: (s.records ?? []).slice(0, 20).map((r, idx) => ({
        id: cleanStr(r.id, 64) || `row_${idx}`,
        title: cleanStr(r.title, 140),
        ...(r.subtitle ? { subtitle: cleanStr(r.subtitle, 160) } : {}),
        ...(r.date ? { date: cleanStr(r.date, 60) } : {}),
        ...(r.badge ? { badge: cleanStr(r.badge, 48) } : {}),
        ...(r.badgeTone ? { badgeTone: r.badgeTone } : {}),
        ...(r.meta ? { meta: cleanStr(r.meta, 140) } : {}),
      })),
    }));

  const sanitizedTimeline = sanitizeTimelineForCloud(report.timeline, consultedAt);

  const payload: SanitizedPremiumHistoryCloudPayload = {
    ownerId: uid,
    vehicleId: safeVehicleId,
    reportId: safeReportId,
    plate: safePlate,
    vehicleType: report.vehicleType === 'moto' ? 'moto' : 'carro',
    brand: cleanStr(report.brand, 60) || 'No reportada',
    line: cleanStr(report.line, 60) || 'No reportada',
    model: cleanStr(report.model, 60) || 'No reportado',
    year: cleanStr(report.year, 16) || 'No reportado',
    color: cleanStr(report.color, 40) || 'No reportado',
    consultedAt,
    updatedAtSource: cleanStr(report.updatedAtSource, 40) || consultedAt,
    completeness: VALID_COMPLETENESS.has(report.completeness) ? report.completeness : 'partial',
    isPartial: Boolean(report.isPartial),
    overallStatus: VALID_STATUSES.has(report.overallStatus) ? report.overallStatus : 'unavailable',
    statusBreakdown: {
      verified: Math.max(0, Math.min(100, Math.round(report.statusBreakdown?.verified ?? 0))),
      stale: Math.max(0, Math.min(100, Math.round(report.statusBreakdown?.stale ?? 0))),
      unavailable: Math.max(0, Math.min(100, Math.round(report.statusBreakdown?.unavailable ?? 0))),
      query_error: Math.max(0, Math.min(100, Math.round(report.statusBreakdown?.query_error ?? 0))),
    },
    effectiveRetentionDays: retentionDays,
    expiresAt,
    thirdPartyPiiProtected: true,
    providerRetentions: (report.providerRetentions ?? []).slice(0, 10).map((r) => ({
      providerId: cleanStr(r.providerId, 40),
      retentionPolicyDays: Math.max(1, Math.min(90, Math.round(r.retentionPolicyDays || 30))),
      expiresAt: cleanStr(r.expiresAt, 40) || expiresAt,
      policyNote: cleanStr(r.policyNote, 240),
    })),
    providers: (report.providers ?? []).slice(0, 10).map((p) => ({
      providerId: cleanStr(p.providerId, 40),
      providerName: cleanStr(p.providerName, 120),
      status: VALID_STATUSES.has(p.status) ? p.status : 'unavailable',
      fromCache: Boolean(p.fromCache),
      consultedAt: cleanStr(p.consultedAt, 40) || consultedAt,
      updatedAt: cleanOptionalDate(p.updatedAt),
      message: cleanStr(p.message, 220),
    })),
    inconsistencies: (report.inconsistencies ?? []).slice(0, 20).map((inc, idx) => ({
      id: cleanStr(inc.id, 60) || `inc_${idx}`,
      fieldLabel: cleanStr(inc.fieldLabel, 80),
      severity:
        inc.severity === 'critical' || inc.severity === 'warning' ? inc.severity : 'info',
      summary: cleanStr(inc.summary, 240),
    })),
    sections: sanitizedSections,
    timeline: sanitizedTimeline,
    consentVersion: cleanStr(report.consentVersion, 32) || LEY_1581_CONSENT_VERSION,
  };

  if (
    report.sideImageStoragePath &&
    report.sideImageStoragePath.startsWith(`users/${uid}/`) &&
    !report.sideImageStoragePath.includes('..') &&
    report.sideImageStoragePath.length <= 320
  ) {
    payload.sideImageStoragePath = report.sideImageStoragePath;
  }

  if (
    report.pdfReport &&
    typeof report.pdfReport.storagePath === 'string' &&
    report.pdfReport.storagePath.startsWith(`users/${uid}/`) &&
    !report.pdfReport.storagePath.includes('..') &&
    report.pdfReport.storagePath.length >= 8 &&
    report.pdfReport.storagePath.length <= 360
  ) {
    const safeReportNumber = cleanStr(report.pdfReport.reportNumber, 40);
    const safeFileName = cleanStr(report.pdfReport.fileName, 160);
    const safeSha = cleanStr(report.pdfReport.sha256Hex, 128);
    const safeCode = cleanStr(report.pdfReport.verificationCode, 64);
    const safeSize = Math.max(1, Math.min(10 * 1024 * 1024, Math.round(Number(report.pdfReport.sizeBytes) || 1)));
    const safePdfExpiry = cleanStr(report.pdfReport.expiresAt, 40) || expiresAt;
    if (safeReportNumber.length >= 4 && safeFileName.length >= 5 && safeSha.length >= 8 && safeCode.length >= 8) {
      const validStatuses = new Set<string>(['pending', 'processing', 'completed', 'partial', 'failed']);
      const safeStatus: PremiumPdfReportStatus =
        report.pdfReport.status && validStatuses.has(report.pdfReport.status)
          ? report.pdfReport.status
          : report.isPartial
            ? 'partial'
            : 'completed';
      payload.pdfReport = {
        reportNumber: safeReportNumber,
        fileName: safeFileName,
        storagePath: report.pdfReport.storagePath,
        storageBackend:
          report.pdfReport.storageBackend === 'firebase_storage'
            ? 'firebase_storage'
            : 'server_private_vault',
        sizeBytes: safeSize,
        sha256Hex: safeSha,
        verificationCode: safeCode,
        expiresAt: safePdfExpiry,
        status: safeStatus,
        fileExists: report.pdfReport.fileExists === true,
        savedToMyDocuments: report.pdfReport.savedToMyDocuments === true,
      };
    }
  }

  return payload;
}

export function reconstructPremiumHistoryFromCloudDoc(
  id: string,
  data: Record<string, unknown>,
  nowMs = Date.now()
): PremiumVehicleHistoryReport | null {
  if (isRecordExpired(data.expiresAt, nowMs)) return null;
  const plate = sanitizePlateForCloud(data.plate);
  if (!plate) return null;

  const rawSections = Array.isArray(data.sections)
    ? (data.sections as PremiumHistorySection[])
    : [];
  const validSections = rawSections.filter((s) => s && VALID_SECTION_IDS.has(s.id));
  if (validSections.length === 0) return null;

  const consultedAt = cleanStr(data.consultedAt, 40) || new Date(nowMs).toISOString();
  const timeline = sanitizeTimelineForCloud(
    data.timeline as VehicleLifecycleTimeline | undefined,
    consultedAt
  );

  return {
    id,
    reportId: cleanStr(data.reportId, 128) || id,
    vehicleId: cleanStr(data.vehicleId, 128),
    plate,
    vehicleType: data.vehicleType === 'moto' ? 'moto' : 'carro',
    brand: cleanStr(data.brand, 60) || 'No reportada',
    line: cleanStr(data.line, 60) || 'No reportada',
    model: cleanStr(data.model, 60) || 'No reportado',
    year: cleanStr(data.year, 16) || 'No reportado',
    color: cleanStr(data.color, 40) || 'No reportado',
    sideImageStoragePath:
      typeof data.sideImageStoragePath === 'string' && data.sideImageStoragePath.trim()
        ? data.sideImageStoragePath.trim()
        : null,
    sideImageUrl: null,
    consultedAt,
    updatedAtSource: cleanStr(data.updatedAtSource, 40) || consultedAt,
    completeness: VALID_COMPLETENESS.has(String(data.completeness))
      ? (data.completeness as IntelligenceCompleteness)
      : 'partial',
    isPartial: data.isPartial === true,
    overallStatus: VALID_STATUSES.has(String(data.overallStatus))
      ? (data.overallStatus as IntelligenceVerificationStatus)
      : 'unavailable',
    statusBreakdown: (data.statusBreakdown as IntelligenceStatusBreakdown) ?? {
      verified: 0,
      stale: 0,
      unavailable: 0,
      query_error: 0,
    },
    effectiveRetentionDays: Number(data.effectiveRetentionDays ?? 30),
    expiresAt: cleanStr(data.expiresAt, 40),
    thirdPartyPiiProtected: true,
    providerRetentions: Array.isArray(data.providerRetentions)
      ? (data.providerRetentions as PremiumHistoryProviderRetention[])
      : [],
    providers: Array.isArray(data.providers)
      ? (data.providers as PremiumHistoryProviderSummary[])
      : [],
    inconsistencies: Array.isArray(data.inconsistencies)
      ? (data.inconsistencies as PremiumHistoryInconsistencySummary[])
      : [],
    sections: validSections,
    timeline,
    pdfReport:
      data.pdfReport &&
      typeof data.pdfReport === 'object' &&
      typeof (data.pdfReport as Record<string, unknown>).storagePath === 'string' &&
      typeof (data.pdfReport as Record<string, unknown>).reportNumber === 'string'
        ? (() => {
            const rawPdf = data.pdfReport as Record<string, unknown>;
            const rawStatus = String(rawPdf.status ?? '');
            const validPdfStatus: PremiumPdfReportStatus =
              rawStatus === 'pending' ||
              rawStatus === 'processing' ||
              rawStatus === 'completed' ||
              rawStatus === 'partial' ||
              rawStatus === 'failed'
                ? rawStatus
                : data.isPartial === true
                  ? 'partial'
                  : 'completed';
            return {
              reportNumber: cleanStr(rawPdf.reportNumber, 40),
              fileName: cleanStr(rawPdf.fileName, 160),
              storagePath: cleanStr(rawPdf.storagePath, 360),
              storageBackend:
                rawPdf.storageBackend === 'firebase_storage'
                  ? 'firebase_storage'
                  : 'server_private_vault',
              sizeBytes: Number(rawPdf.sizeBytes ?? 0),
              sha256Hex: cleanStr(rawPdf.sha256Hex, 128),
              verificationCode: cleanStr(rawPdf.verificationCode, 64),
              expiresAt: cleanStr(rawPdf.expiresAt, 40) || cleanStr(data.expiresAt, 40),
              status: validPdfStatus,
              fileExists: rawPdf.fileExists !== false && Number(rawPdf.sizeBytes ?? 0) > 0,
              savedToMyDocuments: rawPdf.savedToMyDocuments === true,
            };
          })()
        : null,
    isAuthorizedConsultation: true,
    consentVersion: cleanStr(data.consentVersion, 32) || LEY_1581_CONSENT_VERSION,
  };
}

// ============================================================================
// LOCAL GUEST STORAGE (RETENTION-ENFORCED & PURGED ON SIGN-OUT)
// ============================================================================

export function loadLocalPremiumHistories(nowMs = Date.now()): PremiumVehicleHistoryReport[] {
  try {
    const raw = localStorage.getItem(LOCAL_PREMIUM_HISTORIES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PremiumVehicleHistoryReport[];
    if (!Array.isArray(parsed)) return [];
    const valid = parsed
      .filter(
        (item) =>
          item &&
          typeof item.plate === 'string' &&
          Array.isArray(item.sections) &&
          !isRecordExpired(item.expiresAt, nowMs)
      )
      .map((item) => ({
        ...item,
        timeline: sanitizeTimelineForCloud(
          item.timeline,
          typeof item.consultedAt === 'string' && item.consultedAt
            ? item.consultedAt
            : new Date(nowMs).toISOString()
        ),
      }));
    if (valid.length !== parsed.length) {
      localStorage.setItem(LOCAL_PREMIUM_HISTORIES_STORAGE_KEY, JSON.stringify(valid));
    }
    return valid.sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt));
  } catch {
    return [];
  }
}

export function saveLocalPremiumHistory(
  report: PremiumVehicleHistoryReport
): PremiumVehicleHistoryReport[] {
  const existing = loadLocalPremiumHistories();
  const next = [
    report,
    ...existing.filter((r) => r.reportId !== report.reportId),
  ].slice(0, 20);
  try {
    localStorage.setItem(LOCAL_PREMIUM_HISTORIES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function filterPremiumHistoriesForVehicle(
  histories: PremiumVehicleHistoryReport[],
  plate: string | null | undefined,
  vehicleId?: string | null,
  nowMs = Date.now()
): PremiumVehicleHistoryReport[] {
  const normPlate = sanitizePlateForCloud(plate ?? '');
  if (!normPlate && !vehicleId) return [];
  return histories
    .filter((h) => {
      if (isRecordExpired(h.expiresAt, nowMs)) return false;
      if (normPlate && sanitizePlateForCloud(h.plate) === normPlate) return true;
      if (vehicleId && h.vehicleId && h.vehicleId === vehicleId) return true;
      return false;
    })
    .sort((a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt));
}

// ============================================================================
// "MIS INFORMES" CATALOG & 5-STATE PDF DELIVERY LIFECYCLE
// (pending | processing | completed | partial | failed)
// ============================================================================

export function describePremiumPdfStatus(status: PremiumPdfReportStatus): {
  status: PremiumPdfReportStatus;
  label: string;
  shortLabel: string;
  tone: 'positive' | 'warning' | 'neutral' | 'danger';
  readyMessage: string | null;
} {
  switch (status) {
    case 'completed':
      return {
        status,
        label: 'Completado',
        shortLabel: 'Completado',
        tone: 'positive',
        readyMessage: 'Tu historial vehicular está listo',
      };
    case 'partial':
      return {
        status,
        label: 'Parcial',
        shortLabel: 'Parcial',
        tone: 'warning',
        readyMessage: 'Tu historial vehicular está listo',
      };
    case 'processing':
      return {
        status,
        label: 'Procesando',
        shortLabel: 'Procesando',
        tone: 'neutral',
        readyMessage: null,
      };
    case 'failed':
      return {
        status,
        label: 'Error',
        shortLabel: 'Error',
        tone: 'danger',
        readyMessage: null,
      };
    case 'pending':
    default:
      return {
        status: 'pending',
        label: 'Pendiente',
        shortLabel: 'Pendiente',
        tone: 'neutral',
        readyMessage: null,
      };
  }
}

/**
 * Download, preview, share, email, and save-to-documents MUST stay disabled until
 * the PDF file actually exists (verified binary/storage presence) AND is not expired/failed/pending/processing.
 */
export function canDownloadPremiumPdfReport(params: {
  status: PremiumPdfReportStatus;
  fileExists: boolean;
  expiresAt?: string | null;
  nowMs?: number;
}): boolean {
  if (params.fileExists !== true) return false;
  if (params.status !== 'completed' && params.status !== 'partial') return false;
  if (params.expiresAt && isRecordExpired(params.expiresAt, params.nowMs ?? Date.now())) {
    return false;
  }
  return true;
}

export interface MyVehicleReportItem {
  id: string;
  reportNumber: string;
  reportId: string;
  plate: string;
  vehicleId: string;
  vehicleType: 'carro' | 'moto';
  vehicleLabel: string;
  brand: string;
  line: string;
  model: string;
  year: string;
  color: string;
  sideImageStoragePath: string | null;
  sideImageUrl: string | null;
  consultedAt: string;
  expiresAt: string;
  status: PremiumPdfReportStatus;
  fileExists: boolean;
  savedToMyDocuments: boolean;
  fileName: string;
  sizeBytes: number;
  sha256Hex: string;
  storagePath: string | null;
  storageBackend: 'firebase_storage' | 'server_private_vault' | null;
  verificationCode: string | null;
  verificationUrl: string | null;
  temporaryUrl: string | null;
  /** Linked full consolidated report when available in cloud/session */
  linkedReport: PremiumVehicleHistoryReport | null;
  eventsCount: number;
}

export function buildMyVehicleReportsCatalog(params: {
  premiumHistories: PremiumVehicleHistoryReport[];
  pdfReports?: Array<{
    id: string;
    vehicleId: string;
    plate: string;
    kind: string;
    label: string;
    fileName: string;
    sizeBytes: number;
    sha256Hex: string;
    storagePath?: string;
    storageBackend?: 'firebase_storage' | 'server_private_vault';
    reportNumber?: string;
    verificationCode?: string;
    reportStatus?: PremiumPdfReportStatus;
    fileExists?: boolean;
    savedToMyDocuments?: boolean;
    vehicleLabel?: string;
    consultedAt?: string;
    sideImageStoragePath?: string;
    expiresAt: string;
    createdAt: string;
  }>;
  vehicles?: GarageVehicleRecord[];
  nowMs?: number;
}): MyVehicleReportItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const byKey = new Map<string, MyVehicleReportItem>();

  const findMatchingVehicle = (plate: string, vehicleId?: string): GarageVehicleRecord | null => {
    const normPlate = sanitizePlateForCloud(plate);
    for (const v of params.vehicles ?? []) {
      if (vehicleId && v.id === vehicleId) return v;
      if (normPlate && sanitizePlateForCloud(v.plate) === normPlate) return v;
    }
    return null;
  };

  // 1. Index full PremiumVehicleHistoryReport entries (respecting provider retention expiry)
  for (const h of params.premiumHistories) {
    if (!h || isRecordExpired(h.expiresAt, nowMs)) continue;
    const plate = sanitizePlateForCloud(h.plate);
    if (!plate) continue;

    const veh = findMatchingVehicle(plate, h.vehicleId);
    const pdf = h.pdfReport ?? null;
    const reportNumber = pdf?.reportNumber || h.reportId || h.id;
    const key = reportNumber.toUpperCase();

    const inferredStatus: PremiumPdfReportStatus = pdf?.status
      ? pdf.status
      : pdf?.fileExists === true
        ? h.isPartial
          ? 'partial'
          : 'completed'
        : 'pending';

    const vehicleParts = [h.brand, h.line, h.year]
      .map((s) => (s && s !== 'No reportada' && s !== 'No reportado' ? s : ''))
      .filter(Boolean);
    const vehicleLabel =
      vehicleParts.join(' ').trim() ||
      [veh?.profile.vehicle.brand, veh?.meta.line || veh?.profile.vehicle.model, veh?.profile.vehicle.year]
        .filter(Boolean)
        .join(' ')
        .trim() ||
      `Vehículo ${plate}`;

    byKey.set(key, {
      id: h.reportId || h.id,
      reportNumber,
      reportId: h.reportId || h.id,
      plate,
      vehicleId: h.vehicleId || veh?.id || '',
      vehicleType: h.vehicleType || veh?.profile.vehicle.type || 'carro',
      vehicleLabel,
      brand: h.brand,
      line: h.line,
      model: h.model,
      year: h.year,
      color: h.color,
      sideImageStoragePath: h.sideImageStoragePath || veh?.meta.sideImageStoragePath || null,
      sideImageUrl: h.sideImageUrl || veh?.meta.sideImageUrl || null,
      consultedAt: h.consultedAt,
      expiresAt: pdf?.expiresAt || h.expiresAt,
      status: inferredStatus,
      fileExists: Boolean(pdf?.fileExists === true && (pdf.storagePath || pdf.temporaryUrl || pdf.sizeBytes > 0)),
      savedToMyDocuments: pdf?.savedToMyDocuments === true,
      fileName: pdf?.fileName || `Troppa_Historial_Vehicular_${plate}_${h.consultedAt.slice(0, 10).replace(/-/g, '')}.pdf`,
      sizeBytes: pdf?.sizeBytes ?? 0,
      sha256Hex: pdf?.sha256Hex ?? '',
      storagePath: pdf?.storagePath || null,
      storageBackend: pdf?.storageBackend || null,
      verificationCode: pdf?.verificationCode || null,
      verificationUrl: pdf?.verificationUrl || null,
      temporaryUrl: pdf?.temporaryUrl || null,
      linkedReport: h,
      eventsCount: h.timeline?.totalEventsCount ?? 0,
    });
  }

  // 2. Merge standalone cloud pdfReports (kind === 'consulta_troppa_pdf') for automatic cross-device recovery
  for (const pdf of params.pdfReports ?? []) {
    if (!pdf || pdf.kind !== 'consulta_troppa_pdf') continue;
    if (isRecordExpired(pdf.expiresAt, nowMs)) continue;
    const plate = sanitizePlateForCloud(pdf.plate);
    if (!plate) continue;

    const reportNumber = pdf.reportNumber || pdf.id;
    const key = reportNumber.toUpperCase();
    const existing = byKey.get(key);
    const veh = findMatchingVehicle(plate, pdf.vehicleId);

    const hasStoredFile = Boolean(pdf.fileExists !== false && pdf.storagePath && pdf.sizeBytes > 0);
    const pdfStatus: PremiumPdfReportStatus = pdf.reportStatus
      ? pdf.reportStatus
      : hasStoredFile
        ? 'completed'
        : 'pending';

    if (existing) {
      byKey.set(key, {
        ...existing,
        storagePath: existing.storagePath || pdf.storagePath || null,
        storageBackend: existing.storageBackend || pdf.storageBackend || 'server_private_vault',
        sizeBytes: existing.sizeBytes || pdf.sizeBytes,
        sha256Hex: existing.sha256Hex || pdf.sha256Hex,
        fileName: existing.fileName || pdf.fileName,
        verificationCode: existing.verificationCode || pdf.verificationCode || null,
        status: existing.fileExists ? existing.status : pdfStatus,
        fileExists: existing.fileExists || hasStoredFile,
        savedToMyDocuments: existing.savedToMyDocuments || pdf.savedToMyDocuments === true,
        sideImageStoragePath:
          existing.sideImageStoragePath || pdf.sideImageStoragePath || veh?.meta.sideImageStoragePath || null,
      });
    } else {
      const vehicleLabel =
        pdf.vehicleLabel ||
        [veh?.profile.vehicle.brand, veh?.meta.line || veh?.profile.vehicle.model, veh?.profile.vehicle.year]
          .filter(Boolean)
          .join(' ')
          .trim() ||
        pdf.label ||
        `Vehículo ${plate}`;

      byKey.set(key, {
        id: pdf.id,
        reportNumber,
        reportId: pdf.id,
        plate,
        vehicleId: pdf.vehicleId || veh?.id || '',
        vehicleType: veh?.profile.vehicle.type || 'carro',
        vehicleLabel,
        brand: veh?.profile.vehicle.brand || 'No reportada',
        line: veh?.meta.line || veh?.profile.vehicle.model || 'No reportada',
        model: veh?.profile.vehicle.model || 'No reportado',
        year: veh?.profile.vehicle.year || 'No reportado',
        color: veh?.meta.color || 'No reportado',
        sideImageStoragePath: pdf.sideImageStoragePath || veh?.meta.sideImageStoragePath || null,
        sideImageUrl: veh?.meta.sideImageUrl || null,
        consultedAt: pdf.consultedAt || pdf.createdAt,
        expiresAt: pdf.expiresAt,
        status: pdfStatus,
        fileExists: hasStoredFile,
        savedToMyDocuments: pdf.savedToMyDocuments === true,
        fileName: pdf.fileName,
        sizeBytes: pdf.sizeBytes,
        sha256Hex: pdf.sha256Hex,
        storagePath: pdf.storagePath || null,
        storageBackend: pdf.storageBackend || 'server_private_vault',
        verificationCode: pdf.verificationCode || null,
        verificationUrl: null,
        temporaryUrl: null,
        linkedReport: null,
        eventsCount: 0,
      });
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => Date.parse(b.consultedAt) - Date.parse(a.consultedAt)
  );
}
