import type {
  IntelligenceVerificationStatus,
  VehicleProviderId,
} from './vehicleIntelligenceTypes.ts';

// ============================================================================
// INDEPENDENT REFRESH & RETENTION POLICIES PER VEHICLE DATA DOMAIN
// ============================================================================

export type VehicleDataDomain =
  | 'pico_y_placa'
  | 'fines_simit'
  | 'soat'
  | 'rtm'
  | 'taxes'
  | 'commercial_valuation'
  | 'technical_specs'
  | 'ownership_history'
  | 'accidents_claims'
  | 'liens_embargoes_pledges'
  | 'driver_license'
  | 'full_intelligence';

export type RefreshTriggerMode = 'manual' | 'scheduled' | 'initial';

export interface DomainRefreshPolicy {
  domain: VehicleDataDomain;
  label: string;
  /** Hours before cached data is considered stale and eligible for refresh */
  freshnessTtlHours: number;
  /** Accelerated freshness window (hours) when a policy/certificate is expiring soon */
  nearExpiryFreshnessHours?: number;
  /** Strict upper bound (days) for storing this domain in cache/cloud per contract & Ley 1581 */
  maxRetentionDays: number;
  /** Minimum cooldown (minutes) between manual refresh attempts while valid fresh data exists */
  minManualCooldownMinutes: number;
  /** Whether background/scheduled refresh is allowed under provider contract & Ley 1581 */
  allowScheduledRefresh: boolean;
  /** Scheduled refresh cadence in hours (null if manual-only) */
  scheduledIntervalHours: number | null;
  /** Whether querying upstream requires explicit owner document consent */
  requiresOwnerDocumentConsent: boolean;
  /** Human-readable contractual/legal note */
  policySummary: string;
}

/** Hard legal/contractual ceiling across all third-party vehicle provider snapshots (Ley 1581 + provider terms) */
export const LEGAL_MAX_PROVIDER_CACHE_DAYS = 30;

export const VEHICLE_DOMAIN_REFRESH_POLICIES: Record<VehicleDataDomain, DomainRefreshPolicy> = {
  pico_y_placa: {
    domain: 'pico_y_placa',
    label: 'Pico y Placa',
    freshnessTtlHours: 2,
    maxRetentionDays: 1,
    minManualCooldownMinutes: 15,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 6,
    requiresOwnerDocumentConsent: false,
    policySummary: 'Restricción diaria dinámica: caché de 2 h, retención máxima 24 h.',
  },
  fines_simit: {
    domain: 'fines_simit',
    label: 'Multas y comparendos (SIMIT)',
    freshnessTtlHours: 6,
    maxRetentionDays: 15,
    minManualCooldownMinutes: 30,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 24,
    requiresOwnerDocumentConsent: false,
    policySummary: 'Comparendos SIMIT: frescura de 6 h, actualización programada cada 24 h, retención máx. 15 días.',
  },
  soat: {
    domain: 'soat',
    label: 'SOAT',
    freshnessTtlHours: 168, // 7 days
    nearExpiryFreshnessHours: 24,
    maxRetentionDays: 30,
    minManualCooldownMinutes: 60,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 168,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Póliza SOAT: frescura de 7 días (24 h si vence en <= 15 días), retención máx. 30 días.',
  },
  rtm: {
    domain: 'rtm',
    label: 'Revisión Tecnomecánica (RTM)',
    freshnessTtlHours: 168, // 7 days
    nearExpiryFreshnessHours: 24,
    maxRetentionDays: 30,
    minManualCooldownMinutes: 60,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 168,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Certificado RTM: frescura de 7 días (24 h si vence en <= 15 días), retención máx. 30 días.',
  },
  taxes: {
    domain: 'taxes',
    label: 'Impuesto vehicular',
    freshnessTtlHours: 360, // 15 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 240,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 360,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Impuesto departamental: frescura de 15 días, retención máx. 30 días.',
  },
  commercial_valuation: {
    domain: 'commercial_valuation',
    label: 'Avalúo comercial (Fasecolda)',
    freshnessTtlHours: 720, // 30 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 720,
    allowScheduledRefresh: true,
    scheduledIntervalHours: 720,
    requiresOwnerDocumentConsent: false,
    policySummary: 'Guía de valores Fasecolda: actualización mensual (30 días), retención máx. 30 días.',
  },
  technical_specs: {
    domain: 'technical_specs',
    label: 'Ficha técnica RUNT',
    freshnessTtlHours: 720, // 30 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 720,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Datos técnicos estructurales del vehículo: frescura 30 días, solo actualización manual.',
  },
  ownership_history: {
    domain: 'ownership_history',
    label: 'Historial de propietarios (Verifik)',
    freshnessTtlHours: 720, // 30 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 720,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: false,
    policySummary: 'Consulta bajo contrato Verifik: solo actualización manual, anonimizada, retención máx. 30 días.',
  },
  accidents_claims: {
    domain: 'accidents_claims',
    label: 'Accidentes y siniestros',
    freshnessTtlHours: 720, // 30 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 720,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: false,
    policySummary: 'Siniestros y pérdida total en aseguradoras: actualización manual, retención máx. 30 días.',
  },
  liens_embargoes_pledges: {
    domain: 'liens_embargoes_pledges',
    label: 'Embargos, prendas y limitaciones',
    freshnessTtlHours: 168, // 7 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 360,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Limitaciones judiciales y prendas RGM: frescura 7 días, actualización manual, retención máx. 30 días.',
  },
  driver_license: {
    domain: 'driver_license',
    label: 'Licencia de conducción',
    freshnessTtlHours: 360, // 15 days
    maxRetentionDays: 30,
    minManualCooldownMinutes: 240,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Licencia RUNT: frescura 15 días, solo actualización manual con autorización del titular.',
  },
  full_intelligence: {
    domain: 'full_intelligence',
    label: 'Consulta integral consolidada',
    freshnessTtlHours: 24,
    maxRetentionDays: 30,
    minManualCooldownMinutes: 30,
    allowScheduledRefresh: false,
    scheduledIntervalHours: null,
    requiresOwnerDocumentConsent: true,
    policySummary: 'Consolidado multi-proveedor (PlacAPI + Verifik): frescura 24 h, enfriamiento 30 min, retención máx. 30 días.',
  },
};

export function getDomainRefreshPolicy(domain: VehicleDataDomain): DomainRefreshPolicy {
  return VEHICLE_DOMAIN_REFRESH_POLICIES[domain] ?? VEHICLE_DOMAIN_REFRESH_POLICIES.full_intelligence;
}

// ============================================================================
// PROVIDER CREDIT & COST SCHEDULES (EXTENSIBLE FOR FUTURE PROVIDERS)
// ============================================================================

export interface ProviderEndpointCostSpec {
  providerId: VehicleProviderId;
  endpoint: string;
  domain: VehicleDataDomain;
  defaultCredits: number;
  unitCreditCostCop: number;
  maxRetentionDays: number;
  allowScheduledRefresh: boolean;
}

/**
 * Reference unit cost per credit in COP (configurable via server env vars when available).
 * Zero credits & zero cost are always recorded when served from valid cache.
 */
export const DEFAULT_PROVIDER_COST_SPECS: Record<string, ProviderEndpointCostSpec> = {
  'placapi:/api/consulta-full': {
    providerId: 'placapi',
    endpoint: '/api/consulta-full',
    domain: 'full_intelligence',
    defaultCredits: 3,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: false,
  },
  'placapi:/api/consulta': {
    providerId: 'placapi',
    endpoint: '/api/consulta',
    domain: 'technical_specs',
    defaultCredits: 1,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: false,
  },
  'placapi:/api/multas': {
    providerId: 'placapi',
    endpoint: '/api/multas',
    domain: 'fines_simit',
    defaultCredits: 1,
    unitCreditCostCop: 1200,
    maxRetentionDays: 15,
    allowScheduledRefresh: true,
  },
  'placapi:/api/impuestos': {
    providerId: 'placapi',
    endpoint: '/api/impuestos',
    domain: 'taxes',
    defaultCredits: 2,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: true,
  },
  'placapi:/api/avaluo': {
    providerId: 'placapi',
    endpoint: '/api/avaluo',
    domain: 'commercial_valuation',
    defaultCredits: 1,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: true,
  },
  'placapi:/api/perdida-total': {
    providerId: 'placapi',
    endpoint: '/api/perdida-total',
    domain: 'accidents_claims',
    defaultCredits: 2,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: false,
  },
  'placapi:/api/garantias-rgm': {
    providerId: 'placapi',
    endpoint: '/api/garantias-rgm',
    domain: 'liens_embargoes_pledges',
    defaultCredits: 1,
    unitCreditCostCop: 1200,
    maxRetentionDays: 30,
    allowScheduledRefresh: false,
  },
  'placapi:/api/pico-y-placa': {
    providerId: 'placapi',
    endpoint: '/api/pico-y-placa',
    domain: 'pico_y_placa',
    defaultCredits: 1,
    unitCreditCostCop: 1200,
    maxRetentionDays: 1,
    allowScheduledRefresh: true,
  },
  'verifik:/v2/co/runt/vehiculo/owners': {
    providerId: 'verifik',
    endpoint: '/v2/co/runt/vehiculo/owners',
    domain: 'ownership_history',
    defaultCredits: 1,
    unitCreditCostCop: 1800,
    maxRetentionDays: 30,
    allowScheduledRefresh: false,
  },
};

export function resolveProviderEndpointCost(
  providerId: VehicleProviderId,
  endpoint: string,
  actualCreditsConsumed?: number | null
): { creditsConsumed: number; queryCostCop: number; currency: 'COP' } {
  const cleanEndpoint = sanitizeProviderEndpointPath(endpoint);
  const spec = DEFAULT_PROVIDER_COST_SPECS[`${providerId}:${cleanEndpoint}`];
  const credits =
    typeof actualCreditsConsumed === 'number' && Number.isFinite(actualCreditsConsumed)
      ? Math.max(0, Math.round(actualCreditsConsumed))
      : spec?.defaultCredits ?? 1;
  const unitCost = spec?.unitCreditCostCop ?? 1200;
  return {
    creditsConsumed: credits,
    queryCostCop: Math.max(0, Math.round(credits * unitCost)),
    currency: 'COP',
  };
}

// ============================================================================
// MANDATORY 10-FIELD QUERY CACHE & AUDIT RECORD CONTRACT
// ============================================================================

/**
 * Privacy-safe, normalized result summary authorized for cloud/cache storage.
 * Raw cédulas, personal names of third parties, and API secrets are NEVER stored here.
 */
export interface AuthorizedQueryResultSummary {
  reportId: string;
  completeness: 'complete' | 'partial' | 'unavailable';
  summaryHeadline: string;
  recordsCount: number;
  fieldsUpdated: string[];
  hasAlerts: boolean;
  /** Compact domain-specific verified highlights (strictly non-PII) */
  highlights: Record<string, string | number | boolean | null>;
}

/**
 * Complete query cache & audit record capturing ALL 10 mandatory dimensions:
 * 1. uid (UID del usuario)
 * 2. vehicleId (Identificador del vehículo)
 * 3. providerId (Proveedor)
 * 4. endpoint (Endpoint)
 * 5. authorizedResult (Resultado autorizado)
 * 6. queriedAt (Fecha y hora)
 * 7. verificationStatus (Estado de verificación)
 * 8. creditsConsumed (Créditos consumidos)
 * 9. queryCostCop (Costo de la consulta)
 * 10. expiresAt (Fecha de expiración del dato)
 */
export interface ProviderQueryCacheRecord {
  id: string;
  /** 1. UID del usuario */
  uid: string;
  /** Mirror ownerId for Firestore owner-scoped queries */
  ownerId: string;
  /** 2. Identificador del vehículo */
  vehicleId: string;
  plate: string;
  /** 3. Proveedor (placapi, verifik, o futuro proveedor registrado) */
  providerId: VehicleProviderId;
  providerName: string;
  /** 4. Endpoint consultado (ruta limpia sin credenciales ni PII) */
  endpoint: string;
  /** Dominio vehicular independiente para políticas de actualización */
  domain: VehicleDataDomain;
  /** 5. Resultado autorizado (normalizado y libre de PII de terceros) */
  authorizedResult: AuthorizedQueryResultSummary;
  /** 6. Fecha y hora exacta de la consulta (ISO-8601) */
  queriedAt: string;
  /** Fecha de última actualización de datos reportada por la fuente */
  sourceUpdatedAt: string | null;
  /** 7. Estado de verificación */
  verificationStatus: IntelligenceVerificationStatus;
  /** 8. Créditos consumidos (0 si provino de caché) */
  creditsConsumed: number;
  /** 9. Costo de la consulta en COP (0 si provino de caché) */
  queryCostCop: number;
  costCurrency: 'COP';
  /** 10. Fecha de expiración del dato conforme a contrato del proveedor y ley */
  expiresAt: string;
  /** Retención aplicada en días (strictly <= provider & domain max) */
  retentionPolicyDays: number;
  /** Frescura recomendada para actualización (ISO-8601) */
  staleAfterAt: string;
  /** Modo de activación: manual, scheduled o initial */
  triggerMode: RefreshTriggerMode;
  /** Si esta lectura fue servida sin consumir créditos */
  servedFromCache: boolean;
  /** Deduplicación aplicada (si se evitó llamada repetida o concurrente) */
  deduplicatedReason?: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  /** Identificador de trazabilidad de la solicitud en el proveedor (si existe) */
  providerRequestId?: string | null;
  /** Versión de consentimiento Ley 1581 */
  consentVersion: string;
}

// ============================================================================
// RETENTION, SANITIZATION & FRESHNESS HELPERS
// ============================================================================

export function sanitizeProviderEndpointPath(raw: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '/unknown';
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      return (parsed.pathname || '/').replace(/[^a-zA-Z0-9/_.-]/g, '').slice(0, 120) || '/';
    }
  } catch {
    // Fall through to path sanitization
  }
  const withoutQuery = trimmed.split('?')[0].split('#')[0];
  const cleaned = withoutQuery.replace(/[^a-zA-Z0-9/_.-]/g, '').slice(0, 120);
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

/**
 * Strictly computes the data expiration timestamp respecting:
 * - Domain policy maxRetentionDays
 * - Provider contract maxRetentionDays
 * - Legal maximum retention ceiling (30 days)
 * NEVER stores data longer than the strictest limit.
 */
export function computeStrictCacheExpiry(params: {
  domain: VehicleDataDomain;
  providerMaxRetentionDays?: number | null;
  queriedAtIso?: string;
}): { retentionPolicyDays: number; expiresAt: string; staleAfterAt: string } {
  const policy = getDomainRefreshPolicy(params.domain);
  const queriedMs = params.queriedAtIso ? Date.parse(params.queriedAtIso) : Date.now();
  const baseMs = Number.isFinite(queriedMs) ? queriedMs : Date.now();

  const candidateDays = [
    policy.maxRetentionDays,
    LEGAL_MAX_PROVIDER_CACHE_DAYS,
    typeof params.providerMaxRetentionDays === 'number' &&
    Number.isFinite(params.providerMaxRetentionDays) &&
    params.providerMaxRetentionDays > 0
      ? Math.floor(params.providerMaxRetentionDays)
      : LEGAL_MAX_PROVIDER_CACHE_DAYS,
  ];
  const retentionPolicyDays = Math.max(1, Math.min(...candidateDays));
  const maxExpiryMs = baseMs + retentionPolicyDays * 24 * 60 * 60 * 1000;
  const staleMs = Math.min(maxExpiryMs, baseMs + policy.freshnessTtlHours * 60 * 60 * 1000);

  return {
    retentionPolicyDays,
    expiresAt: new Date(maxExpiryMs).toISOString(),
    staleAfterAt: new Date(staleMs).toISOString(),
  };
}

export function isCacheRecordExpired(expiresAtIso: string | null | undefined, nowMs = Date.now()): boolean {
  if (!expiresAtIso) return true;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return true;
  return nowMs >= expMs;
}

export interface CacheFreshnessEvaluation {
  state: 'fresh' | 'stale' | 'expired';
  canServeWithoutCredits: boolean;
  withinManualCooldown: boolean;
  cooldownRemainingSeconds: number;
  scheduledRefreshDue: boolean;
  nextRecommendedRefreshAt: string;
  reason: string;
}

function isIsoDateExpiringSoon(isoDate: string | null | undefined, nowMs: number, windowDays = 15): boolean {
  if (!isoDate) return false;
  const parsed = Date.parse(isoDate.length === 10 ? `${isoDate}T23:59:59Z` : isoDate);
  if (!Number.isFinite(parsed)) return false;
  const diffDays = (parsed - nowMs) / (24 * 60 * 60 * 1000);
  return diffDays >= -7 && diffDays <= windowDays;
}

export function evaluateCacheEntryFreshness(
  record: Pick<
    ProviderQueryCacheRecord,
    'domain' | 'queriedAt' | 'expiresAt' | 'staleAfterAt' | 'verificationStatus'
  >,
  options?: {
    nowMs?: number;
    linkedExpiryDateIso?: string | null;
    providerAllowsScheduled?: boolean;
  }
): CacheFreshnessEvaluation {
  const nowMs = options?.nowMs ?? Date.now();
  const policy = getDomainRefreshPolicy(record.domain);
  const queriedMs = Date.parse(record.queriedAt);
  const expiresMs = Date.parse(record.expiresAt);

  if (!Number.isFinite(queriedMs) || !Number.isFinite(expiresMs) || nowMs >= expiresMs) {
    return {
      state: 'expired',
      canServeWithoutCredits: false,
      withinManualCooldown: false,
      cooldownRemainingSeconds: 0,
      scheduledRefreshDue: policy.allowScheduledRefresh && options?.providerAllowsScheduled !== false,
      nextRecommendedRefreshAt: new Date(nowMs).toISOString(),
      reason: 'El dato almacenado alcanzó su fecha contractual de expiración y debe renovarse.',
    };
  }

  // Accelerated freshness if SOAT/RTM is close to expiring
  const effectiveFreshnessHours =
    policy.nearExpiryFreshnessHours &&
    isIsoDateExpiringSoon(options?.linkedExpiryDateIso, nowMs, 15)
      ? Math.min(policy.freshnessTtlHours, policy.nearExpiryFreshnessHours)
      : policy.freshnessTtlHours;

  const effectiveStaleMs = Math.min(
    expiresMs,
    queriedMs + effectiveFreshnessHours * 60 * 60 * 1000
  );
  const isFresh = nowMs < effectiveStaleMs && record.verificationStatus === 'verified';

  const cooldownUntilMs = queriedMs + policy.minManualCooldownMinutes * 60 * 1000;
  const withinManualCooldown =
    record.verificationStatus === 'verified' && nowMs < cooldownUntilMs;
  const cooldownRemainingSeconds = withinManualCooldown
    ? Math.max(1, Math.ceil((cooldownUntilMs - nowMs) / 1000))
    : 0;

  const nearExpiryAccelerated = effectiveFreshnessHours < policy.freshnessTtlHours;
  const scheduledHours =
    policy.allowScheduledRefresh &&
    options?.providerAllowsScheduled !== false &&
    policy.scheduledIntervalHours !== null
      ? nearExpiryAccelerated
        ? Math.min(policy.scheduledIntervalHours, effectiveFreshnessHours)
        : policy.scheduledIntervalHours
      : null;

  const scheduledIntervalMs =
    scheduledHours !== null ? scheduledHours * 60 * 60 * 1000 : null;

  const scheduledRefreshDue =
    scheduledIntervalMs !== null && nowMs >= queriedMs + scheduledIntervalMs;

  if (isFresh) {
    return {
      state: 'fresh',
      canServeWithoutCredits: true,
      withinManualCooldown,
      cooldownRemainingSeconds,
      scheduledRefreshDue: false,
      nextRecommendedRefreshAt: new Date(effectiveStaleMs).toISOString(),
      reason: withinManualCooldown
        ? `Datos vigentes en caché (protección anti-repetición activa por ${Math.ceil(cooldownRemainingSeconds / 60)} min).`
        : 'Datos vigentes en caché: lectura inmediata sin consumir créditos.',
    };
  }

  return {
    state: 'stale',
    canServeWithoutCredits: true,
    withinManualCooldown: false,
    cooldownRemainingSeconds: 0,
    scheduledRefreshDue,
    nextRecommendedRefreshAt: new Date(nowMs).toISOString(),
    reason: scheduledRefreshDue
      ? 'Datos en caché disponibles para vista inmediata; actualización programada recomendada.'
      : 'Datos disponibles en caché; puedes actualizar manualmente cuando lo necesites.',
  };
}

export interface VehicleDomainScheduleItem {
  domain: VehicleDataDomain;
  label: string;
  policy: DomainRefreshPolicy;
  lastQueriedAt: string | null;
  expiresAt: string | null;
  providerId: VehicleProviderId | null;
  verificationStatus: IntelligenceVerificationStatus | 'not_cached';
  freshness: 'fresh' | 'stale' | 'expired' | 'not_cached';
  allowScheduledRefresh: boolean;
  scheduledDue: boolean;
  withinManualCooldown: boolean;
  cooldownRemainingSeconds: number;
  creditsSavedCount: number;
}

export interface VehicleRefreshScheduleReport {
  vehicleId: string;
  plate: string;
  evaluatedAt: string;
  lastUpdatedAt: string | null;
  hasInstantCachedData: boolean;
  domainsDueForScheduledRefresh: VehicleDataDomain[];
  domainsFreshInCache: VehicleDataDomain[];
  domainsManualOnly: VehicleDataDomain[];
  totalCreditsConsumed: number;
  totalQueryCostCop: number;
  entries: VehicleDomainScheduleItem[];
}

export function evaluateVehicleRefreshSchedule(params: {
  vehicleId: string;
  plate: string;
  cachedRecords: ProviderQueryCacheRecord[];
  soatExpiryDate?: string | null;
  rtmExpiryDate?: string | null;
  nowMs?: number;
}): VehicleRefreshScheduleReport {
  const nowMs = params.nowMs ?? Date.now();
  const normPlate = params.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const relevant = params.cachedRecords.filter((rec) => {
    const recPlate = rec.plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (
      (params.vehicleId && rec.vehicleId === params.vehicleId) ||
      (normPlate && recPlate === normPlate)
    );
  });

  const latestByDomain = new Map<VehicleDataDomain, ProviderQueryCacheRecord>();
  const cacheHitsByDomain = new Map<VehicleDataDomain, number>();
  let totalCreditsConsumed = 0;
  let totalQueryCostCop = 0;

  for (const rec of relevant) {
    totalCreditsConsumed += Math.max(0, rec.creditsConsumed || 0);
    totalQueryCostCop += Math.max(0, rec.queryCostCop || 0);
    if (rec.servedFromCache) {
      cacheHitsByDomain.set(rec.domain, (cacheHitsByDomain.get(rec.domain) ?? 0) + 1);
    }
    if (isCacheRecordExpired(rec.expiresAt, nowMs)) continue;
    const prev = latestByDomain.get(rec.domain);
    if (!prev || Date.parse(rec.queriedAt) > Date.parse(prev.queriedAt)) {
      latestByDomain.set(rec.domain, rec);
    }
  }

  const domainsToEvaluate: VehicleDataDomain[] = [
    'full_intelligence',
    'pico_y_placa',
    'fines_simit',
    'soat',
    'rtm',
    'taxes',
    'commercial_valuation',
    'technical_specs',
    'ownership_history',
    'accidents_claims',
    'liens_embargoes_pledges',
  ];

  const entries: VehicleDomainScheduleItem[] = [];
  const domainsDueForScheduledRefresh: VehicleDataDomain[] = [];
  const domainsFreshInCache: VehicleDataDomain[] = [];
  const domainsManualOnly: VehicleDataDomain[] = [];
  let latestUpdatedMs = 0;

  for (const domain of domainsToEvaluate) {
    const policy = getDomainRefreshPolicy(domain);
    if (!policy.allowScheduledRefresh) {
      domainsManualOnly.push(domain);
    }

    const latest = latestByDomain.get(domain) ?? null;
    if (!latest) {
      entries.push({
        domain,
        label: policy.label,
        policy,
        lastQueriedAt: null,
        expiresAt: null,
        providerId: null,
        verificationStatus: 'not_cached',
        freshness: 'not_cached',
        allowScheduledRefresh: policy.allowScheduledRefresh,
        scheduledDue: false,
        withinManualCooldown: false,
        cooldownRemainingSeconds: 0,
        creditsSavedCount: cacheHitsByDomain.get(domain) ?? 0,
      });
      continue;
    }

    const qMs = Date.parse(latest.queriedAt);
    if (Number.isFinite(qMs) && qMs > latestUpdatedMs) {
      latestUpdatedMs = qMs;
    }

    const linkedExpiry =
      domain === 'soat'
        ? params.soatExpiryDate
        : domain === 'rtm'
          ? params.rtmExpiryDate
          : null;

    const evalRes = evaluateCacheEntryFreshness(latest, {
      nowMs,
      linkedExpiryDateIso: linkedExpiry,
    });

    if (evalRes.state === 'fresh') {
      domainsFreshInCache.push(domain);
    }
    if (evalRes.scheduledRefreshDue) {
      domainsDueForScheduledRefresh.push(domain);
    }

    entries.push({
      domain,
      label: policy.label,
      policy,
      lastQueriedAt: latest.queriedAt,
      expiresAt: latest.expiresAt,
      providerId: latest.providerId,
      verificationStatus: latest.verificationStatus,
      freshness: evalRes.state,
      allowScheduledRefresh: policy.allowScheduledRefresh,
      scheduledDue: evalRes.scheduledRefreshDue,
      withinManualCooldown: evalRes.withinManualCooldown,
      cooldownRemainingSeconds: evalRes.cooldownRemainingSeconds,
      creditsSavedCount: cacheHitsByDomain.get(domain) ?? 0,
    });
  }

  return {
    vehicleId: params.vehicleId,
    plate: normPlate,
    evaluatedAt: new Date(nowMs).toISOString(),
    lastUpdatedAt: latestUpdatedMs > 0 ? new Date(latestUpdatedMs).toISOString() : null,
    hasInstantCachedData: latestByDomain.size > 0,
    domainsDueForScheduledRefresh,
    domainsFreshInCache,
    domainsManualOnly,
    totalCreditsConsumed,
    totalQueryCostCop,
    entries,
  };
}

// ============================================================================
// CLOUD SANITIZER (STRICTLY ALIGNED WITH firebase-blueprint.json & firestore.rules)
// ============================================================================

const SENSITIVE_DIGIT_SEQUENCE_RE = /\b\d{7,12}\b/g;

function scrubPiiText(raw: string, maxLen: number): string {
  return String(raw ?? '')
    .replace(SENSITIVE_DIGIT_SEQUENCE_RE, '••••')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export interface SanitizedProviderQueryCacheDoc {
  uid: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  providerId: string;
  providerName: string;
  endpoint: string;
  domain: VehicleDataDomain;
  authorizedResult: {
    reportId: string;
    completeness: 'complete' | 'partial' | 'unavailable';
    summaryHeadline: string;
    recordsCount: number;
    fieldsUpdated: string[];
    hasAlerts: boolean;
  };
  queriedAt: string;
  sourceUpdatedAt: string;
  verificationStatus: IntelligenceVerificationStatus;
  creditsConsumed: number;
  queryCostCop: number;
  costCurrency: 'COP';
  expiresAt: string;
  retentionPolicyDays: number;
  staleAfterAt: string;
  triggerMode: RefreshTriggerMode;
  servedFromCache: boolean;
  deduplicatedReason: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  consentVersion: string;
}

export function sanitizeProviderQueryCacheRecordForCloud(params: {
  uid: string;
  record: ProviderQueryCacheRecord;
}): SanitizedProviderQueryCacheDoc {
  const { uid, record } = params;
  const cleanPlate = String(record.plate ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const cleanVehicleId = String(record.vehicleId ?? '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const cleanProviderId = String(record.providerId ?? 'placapi')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48) || 'placapi';
  const cleanEndpoint = sanitizeProviderEndpointPath(record.endpoint);

  // Enforce strict contractual/legal expiry cap
  const strictExpiry = computeStrictCacheExpiry({
    domain: record.domain,
    providerMaxRetentionDays: record.retentionPolicyDays,
    queriedAtIso: record.queriedAt,
  });
  const requestedExpiryMs = Date.parse(record.expiresAt);
  const strictExpiryMs = Date.parse(strictExpiry.expiresAt);
  const finalExpiresAt =
    Number.isFinite(requestedExpiryMs) && requestedExpiryMs <= strictExpiryMs
      ? new Date(requestedExpiryMs).toISOString()
      : strictExpiry.expiresAt;

  const validStatus: IntelligenceVerificationStatus =
    record.verificationStatus === 'verified' ||
    record.verificationStatus === 'stale' ||
    record.verificationStatus === 'unavailable' ||
    record.verificationStatus === 'query_error'
      ? record.verificationStatus
      : 'unavailable';

  const validCompleteness =
    record.authorizedResult?.completeness === 'complete' ||
    record.authorizedResult?.completeness === 'partial' ||
    record.authorizedResult?.completeness === 'unavailable'
      ? record.authorizedResult.completeness
      : 'unavailable';

  const fieldsUpdated = Array.isArray(record.authorizedResult?.fieldsUpdated)
    ? record.authorizedResult.fieldsUpdated
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => f.trim().slice(0, 48))
        .slice(0, 24)
    : [];

  return {
    uid,
    ownerId: uid,
    vehicleId: cleanVehicleId,
    plate: cleanPlate || 'SIN000',
    providerId: cleanProviderId,
    providerName: scrubPiiText(record.providerName || cleanProviderId, 96),
    endpoint: cleanEndpoint,
    domain: record.domain in VEHICLE_DOMAIN_REFRESH_POLICIES ? record.domain : 'full_intelligence',
    authorizedResult: {
      reportId: String(record.authorizedResult?.reportId ?? 'rep').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'rep',
      completeness: validCompleteness,
      summaryHeadline: scrubPiiText(record.authorizedResult?.summaryHeadline || 'Consulta autorizada', 180),
      recordsCount: Math.max(0, Math.min(10000, Math.round(Number(record.authorizedResult?.recordsCount ?? 0) || 0))),
      fieldsUpdated,
      hasAlerts: Boolean(record.authorizedResult?.hasAlerts),
    },
    queriedAt: Number.isFinite(Date.parse(record.queriedAt))
      ? new Date(Date.parse(record.queriedAt)).toISOString()
      : new Date().toISOString(),
    sourceUpdatedAt:
      record.sourceUpdatedAt && Number.isFinite(Date.parse(record.sourceUpdatedAt))
        ? new Date(Date.parse(record.sourceUpdatedAt)).toISOString()
        : Number.isFinite(Date.parse(record.queriedAt))
          ? new Date(Date.parse(record.queriedAt)).toISOString()
          : new Date().toISOString(),
    verificationStatus: validStatus,
    creditsConsumed: Math.max(0, Math.min(1000, Math.round(Number(record.creditsConsumed ?? 0) || 0))),
    queryCostCop: Math.max(0, Math.min(5000000, Math.round(Number(record.queryCostCop ?? 0) || 0))),
    costCurrency: 'COP',
    expiresAt: finalExpiresAt,
    retentionPolicyDays: strictExpiry.retentionPolicyDays,
    staleAfterAt: strictExpiry.staleAfterAt,
    triggerMode:
      record.triggerMode === 'scheduled' || record.triggerMode === 'initial'
        ? record.triggerMode
        : 'manual',
    servedFromCache: Boolean(record.servedFromCache),
    deduplicatedReason:
      record.deduplicatedReason === 'cache_hit' ||
      record.deduplicatedReason === 'in_flight_coalesced' ||
      record.deduplicatedReason === 'cooldown_guard'
        ? record.deduplicatedReason
        : 'none',
    consentVersion: String(record.consentVersion || 'ley1581-v1').slice(0, 32),
  };
}

export function formatLastUpdatedEsCo(iso: string | null | undefined): string {
  if (!iso) return 'Sin actualización registrada';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(parsed));
}
