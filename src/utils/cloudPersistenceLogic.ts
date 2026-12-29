import {
  deduplicateGarageVehiclesByPlate,
  inferDefaultFuelType,
  inferDefaultVehicleClassLabel,
  sanitizeAuthorizedTechnicalInfo,
  sanitizeVehicleLookupHistory,
  type ColombianCityCode,
  type GarageVehicleRecord,
  type MaintenanceReminderItem,
  type VehicleLookupHistoryItem,
  type VirtualGarageState,
} from './garageLogic.ts';
import type {
  DetailedFineItem,
  FinesStoreState,
} from './finesLogic.ts';
import type {
  InsurancePurchaseOrder,
  InsuranceStoreState,
  StoredDocumentMeta,
} from './insuranceLogic.ts';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic.ts';
import {
  DEFAULT_DRIVER_EXTRA_DOCS,
  type DriverExtraDocs,
  type TroppiActionId,
} from './troppiAssistantLogic.ts';
import { createDefaultVehicleProfile } from './vehicleLogic.ts';
import { LEY_1581_CONSENT_VERSION } from './vehicleLookupLogic.ts';
import type {
  IntelligenceCompleteness,
  IntelligenceStatusBreakdown,
  IntelligenceVerificationStatus,
  UnifiedVehicleIntelligence,
} from './vehicleIntelligenceTypes.ts';
import {
  isValidVehicleImageVerificationStatus,
  isValidVehicleSideImageSource,
  type VehicleImageVerificationStatus,
  type VehicleSideImageSourceTag,
} from './vehicleSideImageLogic.ts';
import {
  sanitizeCarImagesPersistedRef,
  sanitizeVehicle3DPersistedRef,
} from './carImagesNormalization.ts';
import {
  isValidSafeHttpsUrl,
  type OnePayTransactionRecord,
} from './onePayTypes.ts';
import type {
  LegalDraftDocumentType,
  UserLegalBookmark,
  UserLegalProcedureDoc,
} from './troppiLegalTypes.ts';

export const PROVIDER_RETENTION_POLICIES = {
  /** Third-party API vehicle history cache (PlacAPI / RUNT / SIMIT / Fasecolda) */
  apiVehicleHistoryDays: 30,
  /** Maximum allowed retention for third-party API snapshots per provider terms */
  apiVehicleHistoryMaxDays: 90,
  /** Ley 1581 authorization audit log (masked identifiers only, never raw cédula) */
  lookupAuditDays: 180,
  /** Third-party generated PDF report metadata retention */
  providerPdfReportDays: 90,
  /** User-uploaded policy / invoice / receipt document retention */
  userUploadedDocumentDays: 365,
  /** Troppi chat history default retention when user privacy allows saving */
  troppiConversationDefaultDays: 30,
  /** Maximum allowed Troppi conversation retention */
  troppiConversationMaxDays: 90,
} as const;

export interface UserPrivacySettings {
  saveTroppiConversations: boolean;
  providerRetentionConsentVersion: string;
  apiCacheRetentionDays: number;
  troppiRetentionDays: number;
}

export const DEFAULT_USER_PRIVACY_SETTINGS: UserPrivacySettings = {
  saveTroppiConversations: true,
  providerRetentionConsentVersion: LEY_1581_CONSENT_VERSION,
  apiCacheRetentionDays: PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays,
  troppiRetentionDays: PROVIDER_RETENTION_POLICIES.troppiConversationDefaultDays,
};

export interface PersistedTroppiTurn {
  id: string;
  role: 'user' | 'troppi';
  text: string;
  actionLabel?: string;
  actionId?: TroppiActionId;
  createdAt: string;
}

export interface PersistedTroppiConversation {
  id: string;
  ownerId: string;
  title: string;
  vehicleId: string;
  plate: string;
  messages: PersistedTroppiTurn[];
  retentionDays: number;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedOwnershipTimelineItem {
  ownerIndex: number;
  label: string;
  ownerCategory: 'persona_natural' | 'persona_juridica' | 'no_especificado';
  acquisitionDate: string;
  endDate: string;
  durationLabel: string;
  isCurrentOwner: boolean;
  hasFinancing: boolean;
  hasPledge: boolean;
  financialEntity: string;
}

export interface PersistedVehicleHistory {
  id: string;
  ownerId: string;
  vehicleId: string;
  reportId?: string;
  plate: string;
  sourceProvider:
    | 'placapi'
    | 'verifik'
    | 'placapi_verifik'
    | 'runt'
    | 'simit'
    | 'fasecolda'
    | 'soat'
    | 'rtm'
    | 'manual';
  summaryTitle: string;
  ownersCount: number;
  ownershipChangesCount?: number;
  financingCount?: number;
  pledgesCount?: number;
  hasActivePledge?: boolean;
  ownershipTimeline?: PersistedOwnershipTimelineItem[];
  accidentsCount: number;
  legalAlertsCount: number;
  marketValueCop: number;
  soatRecordsCount: number;
  rtmRecordsCount: number;
  finesCount: number;
  retentionPolicyDays: number;
  expiresAt: string;
  consentVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedVehicleIntelligence {
  id: string;
  ownerId: string;
  vehicleId: string;
  reportId: string;
  plate: string;
  schemaVersion: '1.0';
  completeness: IntelligenceCompleteness;
  isPartial: boolean;
  overallStatus: IntelligenceVerificationStatus;
  consultedAt: string;
  updatedAtSource: string;
  effectiveRetentionDays: number;
  expiresAt: string;
  thirdPartyPiiProtected: true;
  statusBreakdown: IntelligenceStatusBreakdown;
  providers: Array<{
    providerId: string;
    providerName: string;
    status: IntelligenceVerificationStatus;
    availability: string;
    configured: boolean;
    fromCache: boolean;
    consultedAt: string;
    updatedAt: string;
    retentionPolicyDays: number;
    errorCode: string;
  }>;
  inconsistencies: Array<{
    id: string;
    field: string;
    label: string;
    severity: 'info' | 'warning' | 'critical';
    summary: string;
    chosenProviderId: string;
    resolutionStrategy: string;
  }>;
  providerRetentions: Array<{
    providerId: string;
    retentionPolicyDays: number;
    expiresAt: string;
  }>;
  riskSummary: {
    fines: { confirmedClear: boolean | null; recordsCount: number | null; status: IntelligenceVerificationStatus; source: string };
    accidents: { confirmedClear: boolean | null; recordsCount: number | null; status: IntelligenceVerificationStatus; source: string };
    embargoes: { confirmedClear: boolean | null; recordsCount: number | null; status: IntelligenceVerificationStatus; source: string };
    pledges: { confirmedClear: boolean | null; recordsCount: number | null; status: IntelligenceVerificationStatus; source: string };
    theft: { confirmedClear: boolean | null; recordsCount: number | null; status: IntelligenceVerificationStatus; source: string };
  };
  consentVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedPdfReport {
  id: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  kind:
    | 'soat_pdf'
    | 'todo_riesgo_pdf'
    | 'rtm_pdf'
    | 'tarjeta_propiedad'
    | 'consulta_troppa_pdf'
    | 'comprobante_pago'
    | 'factura'
    | 'otro';
  label: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  sha256Hex: string;
  storagePath?: string;
  storageBackend?: 'firebase_storage' | 'server_private_vault';
  storageScope: 'firebase_storage' | 'cloud_metadata_and_local_vault' | 'external_provider_link';
  sourceProvider: string;
  reportNumber?: string;
  verificationCode?: string;
  reportStatus?: 'pending' | 'processing' | 'completed' | 'partial' | 'failed';
  fileExists?: boolean;
  savedToMyDocuments?: boolean;
  vehicleLabel?: string;
  consultedAt?: string;
  sideImageStoragePath?: string;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedPurchasePayment {
  id: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  product:
    | 'soat'
    | 'todo_riesgo'
    | 'consulta_troppa'
    | 'historial_vehicular_premium'
    | 'rtm_cda'
    | 'peritaje'
    | 'multa'
    | 'impuesto'
    | 'otro';
  providerId: string;
  providerName: string;
  status:
    | 'redirected_to_provider'
    | 'pending_provider_validation'
    | 'policy_verified'
    | 'completed'
    | 'cancelled'
    | 'pendiente'
    | 'aprobado'
    | 'rechazado'
    | 'cancelado'
    | 'reembolsado';
  channel: 'external_official_portal' | 'authorized_api' | 'in_app_order' | 'onepay_checkout';
  amountCop: number;
  currency: 'COP' | 'USD';
  externalReference: string;
  notes: string;
  transactionId?: string;
  gateway?: 'onepay';
  gatewayEnvironment?: 'sandbox' | 'production';
  onepayPaymentId?: string;
  onepayChargeId?: string;
  paymentMethod?: string;
  paymentLink?: string;
  receiptNumber?: string;
  reportId?: string;
  reportNumber?: string;
  refundStatus?: 'none' | 'requested' | 'completed' | 'unsupported';
  refundReason?: string;
  reconciledAt?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersistedVehicleNotification {
  id: string;
  ownerId: string;
  vehicleId: string;
  category:
    | 'soat_expiry'
    | 'rtm_expiry'
    | 'license_expiry'
    | 'all_risk_expiry'
    | 'new_fines'
    | 'fines_discount'
    | 'pico_y_placa'
    | 'vehicle_taxes'
    | 'document_change'
    | 'preventive_maintenance'
    | 'payment_confirmed';
  dedupeKey: string;
  title: string;
  body: string;
  severity: 'green' | 'yellow' | 'red' | 'gray';
  dueDate?: string;
  leadDays?: number;
  read: boolean;
  createdAt: string;
}

const VALID_CITY_CODES: ReadonlySet<string> = new Set<ColombianCityCode>([
  'bogota',
  'medellin',
  'cali',
  'barranquilla',
  'bucaramanga',
  'cartagena',
  'pereira',
  'manizales',
  'otra',
]);

export function computeRetentionExpiryIso(days: number, nowMs: number = Date.now()): string {
  const safeDays = Math.max(1, Math.min(365, Math.round(days)));
  return new Date(nowMs + safeDays * 86_400_000).toISOString();
}

export function isRecordExpired(expiresAt: unknown, nowMs: number = Date.now()): boolean {
  if (typeof expiresAt !== 'string' || !expiresAt.trim()) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return false;
  return parsed <= nowMs;
}

export function sanitizeFirestoreDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `${fallbackPrefix}_${Date.now().toString(36)}`;
}

export function sanitizePlateForCloud(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return /^[A-Z]{3}[0-9]{2}[A-Z0-9]?$/.test(cleaned) ? cleaned : '';
}

/**
 * Strictly sanitizes Verifik ownership timeline items before writing to Firestore.
 * Whitelists only anonymized tenure, category, financing, and pledge attributes so
 * third-party personal names or ID numbers can never be stored.
 */
export function sanitizeVerifikOwnershipTimelineForCloud(
  rawEntries: unknown
): PersistedOwnershipTimelineItem[] {
  if (!Array.isArray(rawEntries)) return [];
  const cleanDate = (v: unknown): string => {
    if (typeof v !== 'string') return '';
    const trimmed = v.trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
  };

  return rawEntries
    .filter((item): item is Record<string, unknown> => item !== null && typeof item === 'object')
    .slice(0, 30)
    .map((item, idx) => {
      const rawOrder =
        typeof item.order === 'number' && Number.isFinite(item.order) && item.order > 0
          ? item.order
          : typeof item.ownerIndex === 'number' && Number.isFinite(item.ownerIndex) && item.ownerIndex > 0
            ? item.ownerIndex
            : idx + 1;
      const ownerIndex = Math.min(200, Math.round(rawOrder));
      const rawCat = item.ownerCategory;
      const ownerCategory: PersistedOwnershipTimelineItem['ownerCategory'] =
        rawCat === 'persona_natural' || rawCat === 'persona_juridica'
          ? rawCat
          : 'no_especificado';
      const durationObj =
        item.duration && typeof item.duration === 'object'
          ? (item.duration as Record<string, unknown>)
          : null;
      const durationLabel =
        typeof item.durationLabel === 'string'
          ? item.durationLabel.trim().slice(0, 48)
          : typeof durationObj?.label === 'string'
            ? durationObj.label.trim().slice(0, 48)
            : '';

      const hasFinancing =
        item.hasFinancing === true ||
        Boolean(item.financingType) ||
        Boolean(item.financialEntity) ||
        (typeof item.financingMonths === 'number' && item.financingMonths > 0);
      const hasPledge =
        item.hasPledge === true ||
        item.pledgeActive === true ||
        Boolean(item.pledgeStatus);

      return {
        ownerIndex,
        label: `Propietario #${ownerIndex}`,
        ownerCategory,
        acquisitionDate: cleanDate(item.acquisitionDate),
        endDate: cleanDate(item.endDate),
        durationLabel,
        isCurrentOwner: item.isCurrent === true || item.isCurrentOwner === true,
        hasFinancing,
        hasPledge,
        financialEntity:
          typeof item.financialEntity === 'string'
            ? item.financialEntity.trim().slice(0, 80)
            : '',
      };
    });
}

/**
 * Builds a strictly whitelisted, PII-free Firestore payload for UnifiedVehicleIntelligence
 * honoring the strictest retention policy across contributing providers and user privacy settings.
 */
export function buildSanitizedVehicleIntelligencePayload(params: {
  uid: string;
  vehicleId?: string;
  intelligence: UnifiedVehicleIntelligence;
  privacySettings?: UserPrivacySettings;
}): Omit<PersistedVehicleIntelligence, 'id' | 'createdAt' | 'updatedAt'> | null {
  const plate = sanitizePlateForCloud(params.intelligence.plate);
  if (!plate) return null;
  const reportId = sanitizeFirestoreDocId(params.intelligence.reportId, 'vis');
  const vehicleId = params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '';
  const userMaxDays =
    params.privacySettings?.apiCacheRetentionDays ?? PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays;
  const effectiveRetentionDays = Math.max(
    1,
    Math.min(
      PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays,
      Math.round(params.intelligence.retention.effectiveRetentionDays || 30),
      Math.round(userMaxDays)
    )
  );
  const consultedAt = (params.intelligence.consultedAt || new Date().toISOString()).slice(0, 40);
  const updatedAtSource = (params.intelligence.updatedAt || consultedAt).slice(0, 40);
  const expiresAt = computeRetentionExpiryIso(
    effectiveRetentionDays,
    Date.parse(consultedAt) || Date.now()
  );

  const mapRisk = (r: {
    confirmedClear: boolean | null;
    recordsCount: number | null;
    verificationStatus: IntelligenceVerificationStatus;
    source: string | null;
  }) => ({
    confirmedClear: r.confirmedClear,
    recordsCount: r.recordsCount !== null ? Math.max(0, Math.round(r.recordsCount)) : null,
    status: r.verificationStatus,
    source: String(r.source ?? '').slice(0, 48),
  });

  return {
    ownerId: params.uid,
    vehicleId,
    reportId,
    plate,
    schemaVersion: '1.0',
    completeness: params.intelligence.completeness,
    isPartial: params.intelligence.isPartial === true,
    overallStatus: params.intelligence.overallStatus,
    consultedAt,
    updatedAtSource,
    effectiveRetentionDays,
    expiresAt,
    thirdPartyPiiProtected: true,
    statusBreakdown: {
      verified: Math.max(0, Math.round(params.intelligence.statusBreakdown.verified || 0)),
      stale: Math.max(0, Math.round(params.intelligence.statusBreakdown.stale || 0)),
      unavailable: Math.max(0, Math.round(params.intelligence.statusBreakdown.unavailable || 0)),
      query_error: Math.max(0, Math.round(params.intelligence.statusBreakdown.query_error || 0)),
    },
    providers: params.intelligence.providers.slice(0, 15).map((p) => ({
      providerId: String(p.providerId).slice(0, 48),
      providerName: String(p.providerName).slice(0, 120),
      status: p.status,
      availability: String(p.availability).slice(0, 40),
      configured: p.configured === true,
      fromCache: p.fromCache === true,
      consultedAt: String(p.consultedAt || consultedAt).slice(0, 40),
      updatedAt: String(p.updatedAt || '').slice(0, 40),
      retentionPolicyDays: Math.max(1, Math.min(365, Math.round(p.retentionPolicyDays || 30))),
      errorCode: String(p.errorCode || '').slice(0, 64),
    })),
    inconsistencies: params.intelligence.inconsistencies.slice(0, 30).map((inc) => ({
      id: sanitizeFirestoreDocId(inc.id, 'inc').slice(0, 64),
      field: String(inc.field).slice(0, 48),
      label: String(inc.label).slice(0, 80),
      severity: inc.severity,
      summary: String(inc.summary).slice(0, 240),
      chosenProviderId: String(inc.chosenProviderId || '').slice(0, 48),
      resolutionStrategy: String(inc.resolutionStrategy).slice(0, 48),
    })),
    providerRetentions: params.intelligence.retention.byProvider.slice(0, 15).map((r) => ({
      providerId: String(r.providerId).slice(0, 48),
      retentionPolicyDays: Math.max(1, Math.min(365, Math.round(r.retentionPolicyDays || 30))),
      expiresAt: String(r.expiresAt || expiresAt).slice(0, 40),
    })),
    riskSummary: {
      fines: mapRisk(params.intelligence.obligations.fines),
      accidents: mapRisk(params.intelligence.historyAndRisks.accidentsAndClaims),
      embargoes: mapRisk(params.intelligence.historyAndRisks.liensAndEmbargoes),
      pledges: mapRisk(params.intelligence.historyAndRisks.pledges),
      theft: mapRisk(params.intelligence.historyAndRisks.theftReport),
    },
    consentVersion: LEY_1581_CONSENT_VERSION,
  };
}

export function sanitizeDriverDocs(
  raw: unknown,
  fallback: DriverExtraDocs = DEFAULT_DRIVER_EXTRA_DOCS
): DriverExtraDocs {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const cleanDate = (v: unknown): string | null => {
    if (typeof v !== 'string') return null;
    const trimmed = v.trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
  };
  return {
    driverLicenseExpiryDate: cleanDate(src.driverLicenseExpiryDate),
    driverLicenseCategory:
      typeof src.driverLicenseCategory === 'string' && src.driverLicenseCategory.trim()
        ? src.driverLicenseCategory.trim().slice(0, 24)
        : fallback.driverLicenseCategory,
    allRiskExpiryDate: cleanDate(src.allRiskExpiryDate),
    allRiskInsurer:
      typeof src.allRiskInsurer === 'string' ? src.allRiskInsurer.trim().slice(0, 60) : '',
    allRiskPolicyNumber:
      typeof src.allRiskPolicyNumber === 'string'
        ? src.allRiskPolicyNumber.trim().slice(0, 40)
        : '',
    allRiskPhone:
      typeof src.allRiskPhone === 'string' ? src.allRiskPhone.trim().slice(0, 24) : '',
  };
}

export function sanitizePrivacySettings(
  raw: unknown,
  fallback: UserPrivacySettings = DEFAULT_USER_PRIVACY_SETTINGS
): UserPrivacySettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const apiDaysRaw =
    typeof src.apiCacheRetentionDays === 'number' && Number.isFinite(src.apiCacheRetentionDays)
      ? Math.round(src.apiCacheRetentionDays)
      : fallback.apiCacheRetentionDays;
  const troppiDaysRaw =
    typeof src.troppiRetentionDays === 'number' && Number.isFinite(src.troppiRetentionDays)
      ? Math.round(src.troppiRetentionDays)
      : fallback.troppiRetentionDays;

  return {
    saveTroppiConversations:
      typeof src.saveTroppiConversations === 'boolean'
        ? src.saveTroppiConversations
        : fallback.saveTroppiConversations,
    providerRetentionConsentVersion:
      typeof src.providerRetentionConsentVersion === 'string' &&
      src.providerRetentionConsentVersion.trim().length >= 2
        ? src.providerRetentionConsentVersion.trim().slice(0, 32)
        : fallback.providerRetentionConsentVersion,
    apiCacheRetentionDays: Math.max(
      1,
      Math.min(PROVIDER_RETENTION_POLICIES.apiVehicleHistoryMaxDays, apiDaysRaw)
    ),
    troppiRetentionDays: Math.max(
      1,
      Math.min(PROVIDER_RETENTION_POLICIES.troppiConversationMaxDays, troppiDaysRaw)
    ),
  };
}

export function sanitizeTroppiTurns(
  turns: Array<{
    id?: string;
    role: 'user' | 'troppi';
    text: string;
    actionLabel?: string;
    actionId?: TroppiActionId;
    createdAt?: string;
  }>,
  nowIso: string = new Date().toISOString()
): PersistedTroppiTurn[] {
  return turns
    .filter((t) => (t.role === 'user' || t.role === 'troppi') && typeof t.text === 'string' && t.text.trim().length > 0)
    .slice(-40)
    .map((t, index) => {
      const turn: PersistedTroppiTurn = {
        id: sanitizeFirestoreDocId(t.id || `turn_${index}`, 'turn').slice(0, 64),
        role: t.role,
        text: t.text.trim().slice(0, 3600),
        createdAt: typeof t.createdAt === 'string' && t.createdAt ? t.createdAt.slice(0, 40) : nowIso,
      };
      if (t.actionLabel && typeof t.actionLabel === 'string') {
        turn.actionLabel = t.actionLabel.trim().slice(0, 80);
      }
      if (t.actionId && typeof t.actionId === 'string') {
        turn.actionId = t.actionId;
      }
      return turn;
    });
}

export function canPersistTroppiConversation(privacy: UserPrivacySettings | null | undefined): boolean {
  return Boolean(privacy?.saveTroppiConversations);
}

/**
 * Serializes a GarageVehicleRecord into a native Firestore UserVehicle document
 * (bounded fields, zero raw base64 blobs, verbatim blueprint compliance).
 */
export function buildFirestoreVehiclePayload(params: {
  uid: string;
  vehicle: GarageVehicleRecord;
  isPrimary: boolean;
  imageUrl?: string;
  imageSource?: VehicleSideImageSourceTag;
  imageCreatedAt?: string;
  imageVerificationStatus?: VehicleImageVerificationStatus;
  imageIsRepresentative?: boolean;
  sideImageStoragePath?: string;
  maskedOwnerDoc?: string;
}): Record<string, unknown> {
  const { uid, vehicle, isPrimary } = params;
  const plate = sanitizePlateForCloud(vehicle.plate);
  if (!plate) {
    throw new Error(`Invalid plate for cloud sync: ${vehicle.plate}`);
  }

  const vehicleType = vehicle.profile.vehicle.type === 'moto' ? 'moto' : 'carro';
  const powertrain = vehicle.meta.powertrain ?? 'combustion';
  const vehicleClass =
    vehicleType === 'moto'
      ? 'moto'
      : powertrain === 'electrico'
        ? 'electrico'
        : powertrain === 'hibrido'
          ? 'hibrido'
          : 'carro';

  const reminders: MaintenanceReminderItem[] = (vehicle.meta.maintenanceReminders ?? [])
    .slice(0, 20)
    .map((r) => ({
      id: sanitizeFirestoreDocId(r.id, 'rem').slice(0, 64),
      title: String(r.title || 'Mantenimiento').trim().slice(0, 100),
      category: r.category,
      dueDate: r.dueDate ? String(r.dueDate).slice(0, 10) : null,
      dueKm: typeof r.dueKm === 'number' && Number.isFinite(r.dueKm) ? Math.max(0, Math.round(r.dueKm)) : null,
      notes: r.notes ? String(r.notes).trim().slice(0, 200) : '',
      completedAt: r.completedAt ? String(r.completedAt).slice(0, 20) : null,
    }));

  const vehicleClassLabel = String(
    vehicle.meta.vehicleClassLabel || inferDefaultVehicleClassLabel(vehicleType, powertrain)
  )
    .trim()
    .slice(0, 60);
  const bodywork = String(vehicle.meta.bodywork ?? '').trim().slice(0, 60);
  const fuelType = String(vehicle.meta.fuelType || inferDefaultFuelType(powertrain))
    .trim()
    .slice(0, 40);
  const lookupHistory = sanitizeVehicleLookupHistory(vehicle.meta.lookupHistory);
  const authorizedTechnicalInfo = sanitizeAuthorizedTechnicalInfo(
    vehicle.meta.authorizedTechnicalInfo
  );

  const payload: Record<string, unknown> = {
    ownerId: uid,
    plate,
    vehicleClass,
    vehicleClassLabel,
    vehicleType,
    bodywork,
    fuelType,
    cityCode: (VALID_CITY_CODES.has(vehicle.meta.city) ? vehicle.meta.city : 'bogota').slice(0, 32),
    isPrimary,
    brand: String(vehicle.profile.vehicle.brand ?? '').trim().slice(0, 60),
    model: String(vehicle.profile.vehicle.model ?? '').trim().slice(0, 60),
    line: String(vehicle.meta.line ?? '').trim().slice(0, 60),
    year: String(vehicle.profile.vehicle.year ?? '').trim().slice(0, 8),
    displacementCc: String(vehicle.profile.vehicle.displacementCc ?? '').trim().slice(0, 24),
    color: String(vehicle.meta.color ?? '').trim().slice(0, 40),
    serviceType: vehicle.meta.serviceType === 'publico' ? 'publico' : 'particular',
    powertrain,
    specsStatus: vehicle.meta.specsStatus === 'verified' ? 'verified' : 'pending',
    soatInsurer: String(vehicle.meta.soatInsurer ?? '').trim().slice(0, 80),
    rtmCdaName: String(vehicle.meta.rtmCdaName ?? '').trim().slice(0, 100),
    taxes: {
      consultationStatus: vehicle.meta.taxes.consultationStatus === 'verified' ? 'verified' : 'pending',
      year: Number.isFinite(vehicle.meta.taxes.year) ? Math.round(vehicle.meta.taxes.year) : new Date().getFullYear(),
      status: vehicle.meta.taxes.status,
      dueDate: vehicle.meta.taxes.dueDate ? String(vehicle.meta.taxes.dueDate).slice(0, 10) : '',
      discountDueDate: vehicle.meta.taxes.discountDueDate ? String(vehicle.meta.taxes.discountDueDate).slice(0, 10) : '',
      amountCop:
        typeof vehicle.meta.taxes.amountCop === 'number' && Number.isFinite(vehicle.meta.taxes.amountCop)
          ? Math.max(0, Math.round(vehicle.meta.taxes.amountCop))
          : -1,
      lastCheckedAt: vehicle.meta.taxes.lastCheckedAt ? String(vehicle.meta.taxes.lastCheckedAt).slice(0, 20) : '',
      sourceLabel: String(vehicle.meta.taxes.sourceLabel ?? '').trim().slice(0, 80),
    },
    odometer: {
      currentKm: Math.max(0, Math.round(vehicle.profile.odometer.currentKm || 0)),
      updatedAt: vehicle.profile.odometer.updatedAt ? String(vehicle.profile.odometer.updatedAt).slice(0, 20) : '',
    },
    oilReminder: {
      intervalKm: Math.max(500, Math.round(vehicle.profile.oilReminder.intervalKm || 5000)),
      lastChangeKm: Math.max(0, Math.round(vehicle.profile.oilReminder.lastChangeKm || 0)),
      lastChangeDate: vehicle.profile.oilReminder.lastChangeDate
        ? String(vehicle.profile.oilReminder.lastChangeDate).slice(0, 20)
        : '',
    },
    finesSummary: {
      consultationStatus: vehicle.meta.fines.consultationStatus === 'verified' ? 'verified' : 'pending',
      lastCheckedAt: vehicle.meta.fines.lastCheckedAt ? String(vehicle.meta.fines.lastCheckedAt).slice(0, 20) : '',
      sourceLabel: String(vehicle.meta.fines.sourceLabel ?? '').trim().slice(0, 80),
    },
    maintenanceReminders: reminders,
    lookupHistory,
  };

  const resolvedCatalogId = String(vehicle.meta.catalogId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  if (resolvedCatalogId) {
    payload.catalogId = resolvedCatalogId;
  }
  const resolvedVersion = String(vehicle.meta.version ?? '').trim().slice(0, 60);
  if (resolvedVersion) {
    payload.version = resolvedVersion;
  }
  const resolvedTrimLevel = String(vehicle.meta.trimLevel ?? '').trim().slice(0, 60);
  if (resolvedTrimLevel) {
    payload.trimLevel = resolvedTrimLevel;
  }
  const resolvedGeneration = String(vehicle.meta.generation ?? '').trim().slice(0, 60);
  if (resolvedGeneration) {
    payload.generation = resolvedGeneration;
  }
  const resolvedEngineSpec = String(vehicle.meta.engineSpec ?? '').trim().slice(0, 60);
  if (resolvedEngineSpec) {
    payload.engineSpec = resolvedEngineSpec;
  }
  const resolvedTransmission = String(vehicle.meta.transmission ?? '').trim().slice(0, 48);
  if (resolvedTransmission) {
    payload.transmission = resolvedTransmission;
  }
  const resolvedBatteryCapacityKwh = String(vehicle.meta.batteryCapacityKwh ?? '')
    .trim()
    .slice(0, 32);
  if (resolvedBatteryCapacityKwh) {
    payload.batteryCapacityKwh = resolvedBatteryCapacityKwh;
  }
  if (
    vehicle.meta.catalogProvider === 'troppa_catalog_co' ||
    vehicle.meta.catalogProvider === 'carimages_api' ||
    vehicle.meta.catalogProvider === 'placapi' ||
    vehicle.meta.catalogProvider === 'verifik' ||
    vehicle.meta.catalogProvider === 'manufacturer_official' ||
    vehicle.meta.catalogProvider === 'manual'
  ) {
    payload.catalogProvider = vehicle.meta.catalogProvider;
  }
  if (
    vehicle.meta.catalogValidationStatus === 'catalog_verified' ||
    vehicle.meta.catalogValidationStatus === 'pending_validation' ||
    vehicle.meta.catalogValidationStatus === 'provider_verified' ||
    vehicle.meta.catalogValidationStatus === 'user_confirmed'
  ) {
    payload.catalogValidationStatus = vehicle.meta.catalogValidationStatus;
  }
  const resolvedMaskedOwnerDoc = (params.maskedOwnerDoc ?? vehicle.meta.maskedOwnerDoc ?? '').trim();
  if (resolvedMaskedOwnerDoc) {
    payload.maskedOwnerDoc = resolvedMaskedOwnerDoc.slice(0, 32);
  }
  const resolvedImageUrl = (params.imageUrl ?? vehicle.meta.sideImageUrl ?? '').trim();
  if (resolvedImageUrl && /^(https?:\/\/.+|\/[a-zA-Z0-9_./-]+)$/.test(resolvedImageUrl) && resolvedImageUrl.length <= 500) {
    payload.imageUrl = resolvedImageUrl;
  }
  const resolvedSidePath = (params.sideImageStoragePath ?? vehicle.meta.sideImageStoragePath ?? '').trim();
  if (
    resolvedSidePath &&
    resolvedSidePath.startsWith(`users/${uid}/`) &&
    !resolvedSidePath.includes('..') &&
    resolvedSidePath.length <= 320
  ) {
    payload.sideImageStoragePath = resolvedSidePath;
  }
  const candidateImageSource = params.imageSource ?? vehicle.meta.sideImageSource;
  if (isValidVehicleSideImageSource(candidateImageSource)) {
    payload.imageSource = candidateImageSource;
  } else if (payload.imageUrl || payload.sideImageStoragePath) {
    payload.imageSource = 'generic_silhouette';
  }
  const resolvedImageCreatedAt = String(
    params.imageCreatedAt ?? vehicle.meta.imageCreatedAt ?? ''
  )
    .trim()
    .slice(0, 40);
  if (resolvedImageCreatedAt) {
    payload.imageCreatedAt = resolvedImageCreatedAt;
  }
  const candidateVerificationStatus =
    params.imageVerificationStatus ?? vehicle.meta.imageVerificationStatus;
  if (isValidVehicleImageVerificationStatus(candidateVerificationStatus)) {
    payload.imageVerificationStatus = candidateVerificationStatus;
  }
  const candidateIsRep =
    typeof params.imageIsRepresentative === 'boolean'
      ? params.imageIsRepresentative
      : typeof vehicle.meta.imageIsRepresentative === 'boolean'
        ? vehicle.meta.imageIsRepresentative
        : undefined;
  if (typeof candidateIsRep === 'boolean') {
    payload.imageIsRepresentative = candidateIsRep;
  }
  if (typeof vehicle.meta.imageTransparentVerified === 'boolean') {
    payload.imageTransparentVerified = vehicle.meta.imageTransparentVerified;
  }
  if (typeof vehicle.meta.imageRequiresUserConfirmation === 'boolean') {
    payload.imageRequiresUserConfirmation = vehicle.meta.imageRequiresUserConfirmation;
  }
  const sanitizedCarImagesRef = sanitizeCarImagesPersistedRef(vehicle.meta.carImagesRef);
  if (sanitizedCarImagesRef) {
    if (
      sanitizedCarImagesRef.storagePath &&
      !sanitizedCarImagesRef.storagePath.startsWith(`users/${uid}/`)
    ) {
      delete sanitizedCarImagesRef.storagePath;
    }
    payload.carImagesRef = sanitizedCarImagesRef;
  }
  const sanitizedModel3DRef = sanitizeVehicle3DPersistedRef(vehicle.meta.model3DRef);
  if (sanitizedModel3DRef) {
    payload.model3DRef = sanitizedModel3DRef;
  }
  if (authorizedTechnicalInfo) {
    payload.authorizedTechnicalInfo = authorizedTechnicalInfo;
  }
  if (vehicle.meta.specsCheckedAt) {
    payload.specsCheckedAt = String(vehicle.meta.specsCheckedAt).slice(0, 40);
  }
  if (vehicle.profile.documents.soatExpiryDate) {
    payload.soatExpiryDate = String(vehicle.profile.documents.soatExpiryDate).slice(0, 10);
  }
  if (vehicle.meta.soatCheckedAt) {
    payload.soatCheckedAt = String(vehicle.meta.soatCheckedAt).slice(0, 40);
  }
  if (vehicle.profile.documents.rtmExpiryDate) {
    payload.rtmExpiryDate = String(vehicle.profile.documents.rtmExpiryDate).slice(0, 10);
  }
  if (vehicle.meta.rtmCheckedAt) {
    payload.rtmCheckedAt = String(vehicle.meta.rtmCheckedAt).slice(0, 40);
  }

  return payload;
}

/**
 * Reconstructs a VirtualGarageState from Firestore UserVehicle documents + UserProfile.activeVehicleId + fines/maintenances.
 */
function coerceCloudTimestampIso(value: unknown, fallbackIso: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallbackIso;
    }
  }
  return fallbackIso;
}

export function reconstructGarageFromCloudDocs(params: {
  vehicleDocs: Array<{ id: string; data: Record<string, unknown> }>;
  activeVehicleId?: string | null;
  finesByPlate?: Record<string, DetailedFineItem[]>;
  maintenancesByPlate?: Record<
    string,
    Array<{
      id: string;
      entryKind: string;
      title: string;
      category: string;
      date: string;
      km: number;
      costCop: number;
      notes?: string;
    }>
  >;
  vehicleHistories?: Array<{
    id: string;
    plate: string;
    provider: string;
    consultedAt: string;
    summaryText?: string;
    cached?: boolean;
    sourcesCount?: number;
  }>;
  filesManifest?: Array<{
    vehicleId?: string;
    plate?: string;
    category: string;
    storagePath: string;
  }>;
}): VirtualGarageState {
  const vehicles: GarageVehicleRecord[] = [];
  const fallbackNowIso = new Date().toISOString();

  for (const { id, data } of params.vehicleDocs) {
    const plate = sanitizePlateForCloud(data.plate);
    if (!plate) continue;

    const baseProfile = createDefaultVehicleProfile();
    const vehicleType: 'carro' | 'moto' =
      data.vehicleType === 'moto' || data.vehicleClass === 'moto' ? 'moto' : 'carro';

    baseProfile.vehicle = {
      type: vehicleType,
      brand: typeof data.brand === 'string' ? data.brand : '',
      model: typeof data.model === 'string' ? data.model : '',
      displacementCc: typeof data.displacementCc === 'string' ? data.displacementCc : '',
      plate,
      year: typeof data.year === 'string' ? data.year : '',
    };

    const odo = (data.odometer && typeof data.odometer === 'object' ? data.odometer : {}) as Record<string, unknown>;
    baseProfile.odometer = {
      currentKm: typeof odo.currentKm === 'number' ? odo.currentKm : 0,
      updatedAt: typeof odo.updatedAt === 'string' && odo.updatedAt ? odo.updatedAt : null,
      history: [],
    };

    const oil = (data.oilReminder && typeof data.oilReminder === 'object' ? data.oilReminder : {}) as Record<string, unknown>;
    baseProfile.oilReminder = {
      intervalKm: typeof oil.intervalKm === 'number' && oil.intervalKm > 0 ? oil.intervalKm : vehicleType === 'moto' ? 3000 : 5000,
      lastChangeKm: typeof oil.lastChangeKm === 'number' ? oil.lastChangeKm : 0,
      lastChangeDate: typeof oil.lastChangeDate === 'string' && oil.lastChangeDate ? oil.lastChangeDate : null,
    };

    baseProfile.documents = {
      soatExpiryDate: typeof data.soatExpiryDate === 'string' && data.soatExpiryDate ? data.soatExpiryDate : null,
      rtmExpiryDate: typeof data.rtmExpiryDate === 'string' && data.rtmExpiryDate ? data.rtmExpiryDate : null,
    };

    const plateMaint = params.maintenancesByPlate?.[plate] ?? [];
    baseProfile.maintenanceHistory = plateMaint
      .filter((m) => m.entryKind === 'maintenance')
      .map((m) => ({
        id: m.id,
        date: m.date,
        type: m.title,
        km: m.km,
        costCop: m.costCop,
        notes: m.notes,
      }));
    baseProfile.expenses = plateMaint
      .filter((m) => m.entryKind === 'expense')
      .map((m) => ({
        id: m.id,
        date: m.date,
        category: (m.category || 'otros') as typeof baseProfile.expenses[number]['category'],
        description: m.title,
        amountCop: m.costCop,
      }));

    const taxesRaw = (data.taxes && typeof data.taxes === 'object' ? data.taxes : {}) as Record<string, unknown>;
    const finesSumRaw = (data.finesSummary && typeof data.finesSummary === 'object' ? data.finesSummary : {}) as Record<string, unknown>;
    const plateFines = params.finesByPlate?.[plate] ?? [];
    const cityCode =
      typeof data.cityCode === 'string' && VALID_CITY_CODES.has(data.cityCode)
        ? (data.cityCode as ColombianCityCode)
        : 'bogota';

    const remindersRaw = Array.isArray(data.maintenanceReminders)
      ? (data.maintenanceReminders as Array<Record<string, unknown>>)
      : [];

    const powertrain: 'combustion' | 'hibrido' | 'electrico' =
      data.powertrain === 'electrico' || data.powertrain === 'hibrido'
        ? data.powertrain
        : 'combustion';

    const createdAt = coerceCloudTimestampIso(data.createdAt, fallbackNowIso);
    const updatedAt = coerceCloudTimestampIso(data.updatedAt, createdAt);

    // Recover vehicle image path from vehicle doc or private Storage manifest without re-generating.
    // Priority 1: real photo provided by the user ('vehicle_photo') always beats generated/generic renders.
    const matchingUserPhoto = (params.filesManifest ?? []).find(
      (f) =>
        f.category === 'vehicle_photo' &&
        ((f.vehicleId && f.vehicleId === id) ||
          (f.plate && sanitizePlateForCloud(f.plate) === plate))
    );
    const matchingSideRender = (params.filesManifest ?? []).find(
      (f) =>
        f.category === 'vehicle_side_render' &&
        ((f.vehicleId && f.vehicleId === id) ||
          (f.plate && sanitizePlateForCloud(f.plate) === plate))
    );
    const matchingSideFile = matchingUserPhoto ?? matchingSideRender;
    const sideImageStoragePath =
      typeof data.sideImageStoragePath === 'string' && data.sideImageStoragePath.trim()
        ? data.sideImageStoragePath.trim()
        : (matchingSideFile?.storagePath ?? null);
    const hydratedImageSource: VehicleSideImageSourceTag = isValidVehicleSideImageSource(
      data.imageSource
    )
      ? data.imageSource
      : sideImageStoragePath?.includes('/photos/') || matchingUserPhoto
        ? 'user_photo'
        : 'generic_silhouette';

    // Merge embedded lookup history with vehicleHistories collection for this plate
    const docHistory = sanitizeVehicleLookupHistory(data.lookupHistory);
    const extraHistories: VehicleLookupHistoryItem[] = (params.vehicleHistories ?? [])
      .filter((h) => sanitizePlateForCloud(h.plate) === plate)
      .map((h) => ({
        id: h.id,
        consultedAt: h.consultedAt,
        provider: h.provider || 'placapi',
        summary: h.summaryText || 'Consulta vehicular guardada',
        cached: Boolean(h.cached),
        sourcesCount: typeof h.sourcesCount === 'number' ? h.sourcesCount : 0,
      }));
    const mergedHistory = sanitizeVehicleLookupHistory([...docHistory, ...extraHistories]);

    vehicles.push({
      id,
      plate,
      createdAt,
      updatedAt,
      profile: baseProfile,
      meta: {
        catalogId: typeof data.catalogId === 'string' ? data.catalogId.trim().slice(0, 80) : undefined,
        line: typeof data.line === 'string' ? data.line : '',
        version: typeof data.version === 'string' ? data.version.trim().slice(0, 60) : '',
        trimLevel: typeof data.trimLevel === 'string' ? data.trimLevel.trim().slice(0, 60) : '',
        generation: typeof data.generation === 'string' ? data.generation.trim().slice(0, 60) : '',
        engineSpec: typeof data.engineSpec === 'string' ? data.engineSpec.trim().slice(0, 60) : '',
        transmission: typeof data.transmission === 'string' ? data.transmission.trim().slice(0, 48) : '',
        batteryCapacityKwh:
          typeof data.batteryCapacityKwh === 'string'
            ? data.batteryCapacityKwh.trim().slice(0, 32)
            : '',
        catalogProvider:
          data.catalogProvider === 'troppa_catalog_co' ||
          data.catalogProvider === 'carimages_api' ||
          data.catalogProvider === 'placapi' ||
          data.catalogProvider === 'verifik' ||
          data.catalogProvider === 'manufacturer_official' ||
          data.catalogProvider === 'manual'
            ? data.catalogProvider
            : undefined,
        catalogValidationStatus:
          data.catalogValidationStatus === 'catalog_verified' ||
          data.catalogValidationStatus === 'pending_validation' ||
          data.catalogValidationStatus === 'provider_verified' ||
          data.catalogValidationStatus === 'user_confirmed'
            ? data.catalogValidationStatus
            : undefined,
        color: typeof data.color === 'string' ? data.color : '',
        vehicleClassLabel:
          typeof data.vehicleClassLabel === 'string' && data.vehicleClassLabel.trim()
            ? data.vehicleClassLabel.trim()
            : inferDefaultVehicleClassLabel(vehicleType, powertrain),
        bodywork: typeof data.bodywork === 'string' ? data.bodywork : '',
        fuelType:
          typeof data.fuelType === 'string' && data.fuelType.trim()
            ? data.fuelType.trim()
            : inferDefaultFuelType(powertrain),
        sideImageStoragePath,
        sideImageUrl:
          typeof data.imageUrl === 'string' && data.imageUrl.trim() ? data.imageUrl.trim() : null,
        sideImageSource: hydratedImageSource,
        imageCreatedAt:
          typeof data.imageCreatedAt === 'string' && data.imageCreatedAt.trim()
            ? data.imageCreatedAt.trim().slice(0, 40)
            : null,
        imageVerificationStatus: isValidVehicleImageVerificationStatus(
          data.imageVerificationStatus
        )
          ? data.imageVerificationStatus
          : hydratedImageSource === 'user_photo' || hydratedImageSource === 'user_url'
            ? 'user_confirmed'
            : hydratedImageSource === 'manufacturer_official' ||
                hydratedImageSource === 'authorized_catalog'
              ? 'verified'
              : 'pending',
        imageIsRepresentative:
          typeof data.imageIsRepresentative === 'boolean'
            ? data.imageIsRepresentative
            : hydratedImageSource !== 'user_photo' &&
              hydratedImageSource !== 'user_url' &&
              hydratedImageSource !== 'manufacturer_official',
        imageTransparentVerified:
          typeof data.imageTransparentVerified === 'boolean'
            ? data.imageTransparentVerified
            : undefined,
        imageRequiresUserConfirmation:
          typeof data.imageRequiresUserConfirmation === 'boolean'
            ? data.imageRequiresUserConfirmation
            : undefined,
        carImagesRef: sanitizeCarImagesPersistedRef(data.carImagesRef),
        model3DRef: sanitizeVehicle3DPersistedRef(data.model3DRef),
        maskedOwnerDoc:
          typeof data.maskedOwnerDoc === 'string' && data.maskedOwnerDoc.trim()
            ? data.maskedOwnerDoc.trim()
            : undefined,
        authorizedTechnicalInfo: sanitizeAuthorizedTechnicalInfo(data.authorizedTechnicalInfo),
        lookupHistory: mergedHistory,
        city: cityCode,
        serviceType: data.serviceType === 'publico' ? 'publico' : 'particular',
        powertrain,
        specsStatus: data.specsStatus === 'verified' ? 'verified' : 'pending',
        specsCheckedAt: typeof data.specsCheckedAt === 'string' && data.specsCheckedAt ? data.specsCheckedAt : null,
        soatInsurer: typeof data.soatInsurer === 'string' ? data.soatInsurer : '',
        soatCheckedAt: typeof data.soatCheckedAt === 'string' && data.soatCheckedAt ? data.soatCheckedAt : null,
        rtmCdaName: typeof data.rtmCdaName === 'string' ? data.rtmCdaName : '',
        rtmCheckedAt: typeof data.rtmCheckedAt === 'string' && data.rtmCheckedAt ? data.rtmCheckedAt : null,
        fines: {
          consultationStatus:
            finesSumRaw.consultationStatus === 'verified' || plateFines.length > 0
              ? 'verified'
              : 'pending',
          lastCheckedAt:
            typeof finesSumRaw.lastCheckedAt === 'string' && finesSumRaw.lastCheckedAt
              ? finesSumRaw.lastCheckedAt
              : null,
          sourceLabel:
            typeof finesSumRaw.sourceLabel === 'string' && finesSumRaw.sourceLabel
              ? finesSumRaw.sourceLabel
              : 'SIMIT Oficial',
          items: plateFines.map((f) => ({
            id: f.id,
            comparendoNumber: f.comparendoNumber,
            date: f.infractionDate,
            reason: f.description,
            amountCop: f.pendingAmountCop,
            discountDeadline: f.paymentDeadline,
            status:
              f.status === 'pagado' || f.status === 'anulado'
                ? 'pagado'
                : f.status === 'acuerdo_pago'
                  ? 'acuerdo_pago'
                  : 'pendiente',
          })),
        },
        taxes: {
          consultationStatus: taxesRaw.consultationStatus === 'verified' ? 'verified' : 'pending',
          year: typeof taxesRaw.year === 'number' ? taxesRaw.year : new Date().getFullYear(),
          status:
            typeof taxesRaw.status === 'string'
              ? (taxesRaw.status as GarageVehicleRecord['meta']['taxes']['status'])
              : 'pending_query',
          dueDate: typeof taxesRaw.dueDate === 'string' && taxesRaw.dueDate ? taxesRaw.dueDate : null,
          discountDueDate:
            typeof taxesRaw.discountDueDate === 'string' && taxesRaw.discountDueDate
              ? taxesRaw.discountDueDate
              : null,
          amountCop:
            typeof taxesRaw.amountCop === 'number' && taxesRaw.amountCop >= 0
              ? taxesRaw.amountCop
              : null,
          lastCheckedAt:
            typeof taxesRaw.lastCheckedAt === 'string' && taxesRaw.lastCheckedAt
              ? taxesRaw.lastCheckedAt
              : null,
          sourceLabel:
            typeof taxesRaw.sourceLabel === 'string' && taxesRaw.sourceLabel
              ? taxesRaw.sourceLabel
              : 'Secretaría de Hacienda',
        },
        maintenanceReminders: remindersRaw.slice(0, 20).map((r, idx) => ({
          id: typeof r.id === 'string' ? r.id : `rem_${idx}`,
          title: typeof r.title === 'string' ? r.title : 'Mantenimiento',
          category: (typeof r.category === 'string'
            ? r.category
            : 'general') as MaintenanceReminderItem['category'],
          dueDate: typeof r.dueDate === 'string' && r.dueDate ? r.dueDate : null,
          dueKm: typeof r.dueKm === 'number' ? r.dueKm : null,
          notes: typeof r.notes === 'string' ? r.notes : '',
          completedAt: typeof r.completedAt === 'string' && r.completedAt ? r.completedAt : null,
        })),
      },
    });
  }

  // Enforce strict per-account plate uniqueness even if legacy/duplicate docs exist in cloud
  const deduplicated = deduplicateGarageVehiclesByPlate(vehicles);

  const primaryDoc = params.vehicleDocs.find((d) => d.data.isPrimary === true);
  const resolvedActiveId =
    (params.activeVehicleId && deduplicated.some((v) => v.id === params.activeVehicleId)
      ? params.activeVehicleId
      : primaryDoc && deduplicated.some((v) => v.id === primaryDoc.id)
        ? primaryDoc.id
        : deduplicated[0]?.id) ?? null;

  return {
    version: 2,
    activeVehicleId: resolvedActiveId,
    vehicles: deduplicated,
  };
}

export function mapInsuranceOrderToPurchasePayment(
  uid: string,
  order: InsurancePurchaseOrder,
  vehicleId: string
): Omit<PersistedPurchasePayment, 'createdAt' | 'updatedAt'> {
  return {
    id: sanitizeFirestoreDocId(order.id, 'ord'),
    ownerId: uid,
    vehicleId: vehicleId ? sanitizeFirestoreDocId(vehicleId, 'veh') : '',
    plate: sanitizePlateForCloud(order.plate),
    product: order.product === 'todo_riesgo' ? 'todo_riesgo' : 'soat',
    providerId: String(order.providerId ?? '').slice(0, 64),
    providerName: String(order.providerName || 'Aseguradora').trim().slice(0, 120),
    status: order.status,
    channel: order.channel,
    amountCop: 0,
    currency: 'COP',
    externalReference: String(order.externalReference ?? '').trim().slice(0, 100),
    notes: String(order.notes ?? '').trim().slice(0, 400),
  };
}

/**
 * Serializes a One Pay transaction into a strictly bounded, PII-free Firestore
 * PurchasePayment payload (never stores card PAN, CVV, or bank credentials).
 */
export function mapOnePayTransactionToPurchasePayment(
  uid: string,
  tx: OnePayTransactionRecord
): Omit<PersistedPurchasePayment, 'createdAt' | 'updatedAt'> {
  const safeId = sanitizeFirestoreDocId(tx.transactionId, 'op');
  const safeVehicleId = tx.vehicleId ? sanitizeFirestoreDocId(tx.vehicleId, 'veh') : '';
  const payload: Omit<PersistedPurchasePayment, 'createdAt' | 'updatedAt'> = {
    id: safeId,
    ownerId: uid,
    vehicleId: safeVehicleId,
    plate: sanitizePlateForCloud(tx.plate),
    product: 'historial_vehicular_premium',
    providerId: 'onepay',
    providerName: 'One Pay',
    status: tx.status,
    channel: 'onepay_checkout',
    amountCop: Math.max(0, Math.min(500_000_000, Math.round(tx.amountCop || 0))),
    currency: 'COP',
    externalReference: String(tx.onepayPaymentId || tx.transactionId).slice(0, 100),
    notes: String(tx.notes ?? '').trim().slice(0, 400),
    transactionId: String(tx.transactionId).slice(0, 100),
    gateway: 'onepay',
    gatewayEnvironment: tx.environment === 'production' ? 'production' : 'sandbox',
    paymentMethod: String(tx.paymentMethod || 'onepay_omnichannel').slice(0, 64),
    refundStatus: tx.refundStatus || 'none',
  };

  if (tx.onepayPaymentId) {
    payload.onepayPaymentId = String(tx.onepayPaymentId).slice(0, 100);
  }
  if (tx.onepayChargeId) {
    payload.onepayChargeId = String(tx.onepayChargeId).slice(0, 100);
  }
  if (isValidSafeHttpsUrl(tx.paymentLink)) {
    payload.paymentLink = tx.paymentLink.slice(0, 500);
  }
  if (tx.receiptNumber) {
    payload.receiptNumber = String(tx.receiptNumber).slice(0, 64);
  }
  if (tx.fulfilledReportId) {
    payload.reportId = sanitizeFirestoreDocId(tx.fulfilledReportId, 'rep').slice(0, 128);
  }
  if (tx.fulfilledReportNumber) {
    payload.reportNumber = String(tx.fulfilledReportNumber).slice(0, 40);
  }
  if (tx.refundReason) {
    payload.refundReason = String(tx.refundReason).slice(0, 200);
  }
  if (tx.reconciledAt) {
    payload.reconciledAt = String(tx.reconciledAt).slice(0, 40);
  }
  if (tx.paidAt) {
    payload.paidAt = String(tx.paidAt).slice(0, 40);
  }

  return payload;
}

export function mapDocumentMetaToPdfReport(
  uid: string,
  docMeta: StoredDocumentMeta,
  vehicleId: string,
  storagePath?: string
): Omit<PersistedPdfReport, 'createdAt' | 'updatedAt'> {
  return {
    id: sanitizeFirestoreDocId(docMeta.id, 'pdf'),
    ownerId: uid,
    vehicleId: vehicleId ? sanitizeFirestoreDocId(vehicleId, 'veh') : '',
    plate: sanitizePlateForCloud(docMeta.plate),
    kind: docMeta.kind,
    label: String(docMeta.label || docMeta.fileName || 'Documento').trim().slice(0, 120),
    fileName: String(docMeta.fileName || 'documento.pdf').trim().slice(0, 160),
    mimeType: docMeta.mimeType,
    sizeBytes: Math.max(0, Math.min(10 * 1024 * 1024, Math.round(docMeta.sizeBytes || 0))),
    sha256Hex: String(docMeta.sha256Hex || 'sha256_unknown').slice(0, 128),
    storagePath,
    storageScope: storagePath ? 'firebase_storage' : 'cloud_metadata_and_local_vault',
    sourceProvider: 'user_upload',
    expiresAt: computeRetentionExpiryIso(PROVIDER_RETENTION_POLICIES.userUploadedDocumentDays),
  };
}

export function extractPlatesInStores(
  insuranceStore: InsuranceStoreState,
  finesStore: FinesStoreState,
  rtmStore: RtmPeritajeStoreState
): string[] {
  return Array.from(
    new Set([
      ...Object.keys(insuranceStore.byPlate),
      ...Object.keys(finesStore.byPlate),
      ...Object.keys(rtmStore.byPlate),
    ])
  ).filter((p) => Boolean(sanitizePlateForCloud(p)));
}

export function sanitizeLegalBookmarkPayload(params: {
  uid: string;
  bookmarkId?: string;
  kind: 'article' | 'favorite_query';
  recordId?: string;
  normCitation: string;
  articleNumber?: string;
  question?: string;
  summary: string;
  officialSourceUrl: string;
  jurisdictionCity?: string;
}): Omit<UserLegalBookmark, 'createdAt' | 'updatedAt'> {
  const safeUrl = isValidSafeHttpsUrl(params.officialSourceUrl) || /^http:\/\/www\.secretariasenado\.gov\.co\//.test(params.officialSourceUrl)
    ? params.officialSourceUrl.trim().slice(0, 500)
    : 'http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html';
  return {
    id: sanitizeFirestoreDocId(params.bookmarkId || `leg_${Date.now().toString(36)}`, 'leg').slice(0, 120),
    ownerId: params.uid,
    kind: params.kind === 'favorite_query' ? 'favorite_query' : 'article',
    ...(params.recordId ? { recordId: sanitizeFirestoreDocId(params.recordId, 'rec').slice(0, 120) } : {}),
    normCitation: String(params.normCitation || 'Ley 769 de 2002').trim().slice(0, 180),
    ...(params.articleNumber ? { articleNumber: String(params.articleNumber).trim().slice(0, 48) } : {}),
    ...(params.question ? { question: String(params.question).trim().slice(0, 240) } : {}),
    summary: String(params.summary || '').trim().slice(0, 600),
    officialSourceUrl: safeUrl,
    jurisdictionCity: (String(params.jurisdictionCity || 'Nacional').trim().slice(0, 40) as UserLegalBookmark['jurisdictionCity']),
  };
}

const VALID_LEGAL_DOC_CATEGORIES = new Set<UserLegalProcedureDoc['docCategory']>([
  'draft_document',
  'comparendo_analysis',
  'procedure_consultation',
]);

const VALID_LEGAL_DRAFT_TYPES = new Set<LegalDraftDocumentType>([
  'derecho_peticion',
  'solicitud_informacion',
  'solicitud_audiencia',
  'recurso_administrativo',
]);

export function sanitizeLegalProcedureDocPayload(params: {
  uid: string;
  docId?: string;
  docCategory: UserLegalProcedureDoc['docCategory'];
  draftType?: LegalDraftDocumentType;
  title: string;
  authorityName?: string;
  city?: string;
  plate?: string;
  comparendoNumber?: string;
  infractionCode?: string;
  infractionDate?: string;
  summary: string;
  contentText: string;
  citationsSummary?: string[];
  officialSourceUrls?: string[];
  authorizedByUserAt?: string;
}): Omit<UserLegalProcedureDoc, 'createdAt' | 'updatedAt'> {
  const safeCategory: UserLegalProcedureDoc['docCategory'] = VALID_LEGAL_DOC_CATEGORIES.has(
    params.docCategory
  )
    ? params.docCategory
    : 'procedure_consultation';

  const safeDraftType =
    params.draftType && VALID_LEGAL_DRAFT_TYPES.has(params.draftType)
      ? params.draftType
      : undefined;

  const rawTitle = String(params.title || 'Documento legal Troppi').trim().slice(0, 160);
  const title = rawTitle.length >= 2 ? rawTitle : 'Documento legal Troppi';

  const rawSummary = String(params.summary || title).trim().slice(0, 600);
  const summary = rawSummary.length >= 2 ? rawSummary : title;

  const rawContent = String(params.contentText || summary).trim().slice(0, 12000);
  const contentText =
    rawContent.length >= 10 ? rawContent : `${rawContent} (Borrador orientativo Troppi)`.slice(0, 12000);

  const rawCity = String(params.city || 'Nacional').trim().slice(0, 40);
  const city = (rawCity.length >= 2 ? rawCity : 'Nacional') as UserLegalProcedureDoc['city'];

  const safePlate = sanitizePlateForCloud(params.plate);
  const safeInfractionDate =
    typeof params.infractionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.infractionDate.trim())
      ? params.infractionDate.trim()
      : '';

  const citationsSummary = Array.isArray(params.citationsSummary)
    ? params.citationsSummary
        .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
        .map((c) => c.trim().slice(0, 180))
        .slice(0, 12)
    : [];

  const officialSourceUrls = Array.isArray(params.officialSourceUrls)
    ? Array.from(
        new Set(
          params.officialSourceUrls
            .filter(
              (u): u is string =>
                typeof u === 'string' &&
                /^https?:\/\/[a-zA-Z0-9.-]+\.gov\.co(\/.*)?$/i.test(u.trim())
            )
            .map((u) => u.trim().slice(0, 400))
        )
      ).slice(0, 12)
    : [];

  const authorizedByUserAt =
    typeof params.authorizedByUserAt === 'string' && params.authorizedByUserAt.trim().length >= 10
      ? params.authorizedByUserAt.trim().slice(0, 40)
      : new Date().toISOString();

  return {
    id: sanitizeFirestoreDocId(params.docId || `ldoc_${Date.now().toString(36)}`, 'ldoc').slice(0, 120),
    ownerId: params.uid,
    docCategory: safeCategory,
    ...(safeDraftType ? { draftType: safeDraftType } : {}),
    title,
    authorityName: String(params.authorityName || '').trim().slice(0, 160),
    city,
    plate: safePlate,
    comparendoNumber: String(params.comparendoNumber || '').trim().slice(0, 64),
    infractionCode: String(params.infractionCode || '').trim().slice(0, 24).toUpperCase(),
    infractionDate: safeInfractionDate,
    summary,
    contentText,
    citationsSummary,
    officialSourceUrls,
    submittedToAuthority: false,
    authorizedByUserAt,
  };
}


