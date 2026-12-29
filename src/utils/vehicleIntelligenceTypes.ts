import type {
  PlacApiFullBundle,
  VerifikOwnershipHistoryBlock,
} from './placapiFullTypes.ts';

// ============================================================================
// UNIFIED VEHICLE INTELLIGENCE MODEL & ATTRIBUTION CONTRACT
// ============================================================================

/**
 * Built-in provider identifiers plus any future registered authorized provider ID.
 */
export type KnownVehicleProviderId =
  | 'placapi'
  | 'verifik'
  | 'runt_direct'
  | 'simit_direct'
  | 'fasecolda_direct'
  | 'hacienda_direct'
  | 'rgm_direct'
  | 'pico_y_placa_engine';

export type VehicleProviderId = KnownVehicleProviderId | (string & {});

/**
 * Strict 4-state verification taxonomy required across every datum and section:
 * - verified: confirmed by an authorized provider within its freshness window
 * - stale: data came from cache or source timestamp older than the domain freshness threshold
 * - unavailable: provider is not configured, does not cover this field, or returned empty/unreported data
 * - query_error: upstream HTTP/network/timeout/rate-limit/credits failure while querying the provider
 */
export type IntelligenceVerificationStatus =
  | 'verified'
  | 'stale'
  | 'unavailable'
  | 'query_error';

export type IntelligenceAvailability =
  | 'available'
  | 'empty_not_confirmed'
  | 'provider_not_configured'
  | 'provider_error';

export type IntelligenceCompleteness = 'complete' | 'partial' | 'unavailable';

export type VehicleIntelligenceCapability =
  | 'technical_specs'
  | 'runt'
  | 'soat'
  | 'rtm'
  | 'fines_simit'
  | 'taxes'
  | 'commercial_valuation'
  | 'accidents_claims'
  | 'liens_embargoes'
  | 'pledges'
  | 'theft_report'
  | 'ownership_history'
  | 'financing_history'
  | 'driver_license'
  | 'pico_y_placa'
  | 'transfer_eligibility';

export interface ProviderRetentionTerms {
  /** Maximum days authorized by provider contract for persistent cloud storage */
  maxRetentionDays: number;
  /** Default freshness threshold (in hours) after which a cached/dated datum is classified as 'stale' */
  freshnessTtlHours: number;
  /** Whether third-party personal data (names/IDs) must be scrubbed before storage/display */
  requiresThirdPartyPiiScrubbing: boolean;
  /** Short legal/contractual basis note */
  policyNote: string;
}

export interface AttributedDatum<T> {
  value: T | null;
  source: VehicleProviderId | null;
  sourceLabel: string;
  consultedAt: string;
  updatedAt: string | null;
  verificationStatus: IntelligenceVerificationStatus;
  availability: IntelligenceAvailability;
  retentionPolicyDays: number | null;
  expiresAt: string | null;
  reason?: string | null;
}

/**
 * Risk-sensitive domain wrapper (fines, accidents, embargoes, pledges, theft).
 * CRITICAL RULE: Empty arrays or missing fields are NEVER interpreted as "clean/clear".
 * `confirmedClear` is `true` ONLY when an authorized provider explicitly queried and positively
 * confirmed zero records with no error. Otherwise it is `false` (records found) or `null` (unconfirmed).
 */
export interface RiskDomainAssessment<TDetail = unknown> {
  confirmedClear: boolean | null;
  recordsCount: number | null;
  detail: TDetail | null;
  source: VehicleProviderId | null;
  sourceLabel: string;
  consultedAt: string;
  updatedAt: string | null;
  verificationStatus: IntelligenceVerificationStatus;
  availability: IntelligenceAvailability;
  retentionPolicyDays: number | null;
  expiresAt: string | null;
  warningNote: string | null;
}

export interface ProviderExecutionTrace {
  providerId: VehicleProviderId;
  providerName: string;
  capabilities: VehicleIntelligenceCapability[];
  configured: boolean;
  attempted: boolean;
  status: IntelligenceVerificationStatus;
  availability: IntelligenceAvailability;
  fromCache: boolean;
  latencyMs: number;
  consultedAt: string;
  updatedAt: string | null;
  retentionPolicyDays: number;
  expiresAt: string | null;
  endpoint?: string | null;
  creditsConsumed?: number;
  queryCostCop?: number;
  deduplicatedReason?: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  providerRequestId?: string | null;
  errorCode?: string | null;
  message: string;
}

export interface ProviderFieldObservation {
  providerId: VehicleProviderId;
  providerName: string;
  value: string | number | boolean | null;
  consultedAt: string;
  updatedAt: string | null;
  verificationStatus: IntelligenceVerificationStatus;
}

export type InconsistencySeverity = 'info' | 'warning' | 'critical';

export interface ProviderInconsistency {
  id: string;
  field: string;
  label: string;
  severity: InconsistencySeverity;
  summary: string;
  valuesByProvider: ProviderFieldObservation[];
  chosenProviderId: VehicleProviderId | null;
  chosenValue: string | number | boolean | null;
  resolutionStrategy:
    | 'most_authoritative_source'
    | 'conservative_risk_flag'
    | 'most_recent_update';
  detectedAt: string;
}

export interface UnifiedVehicleIdentitySection {
  plate: AttributedDatum<string>;
  brand: AttributedDatum<string>;
  line: AttributedDatum<string>;
  modelYear: AttributedDatum<string>;
  color: AttributedDatum<string>;
  vehicleClass: AttributedDatum<string>;
  serviceType: AttributedDatum<string>;
  bodywork: AttributedDatum<string>;
  fuelType: AttributedDatum<string>;
  displacementCc: AttributedDatum<number>;
  vehicleStatus: AttributedDatum<string>;
  initialRegistrationDate: AttributedDatum<string>;
  transitAuthority: AttributedDatum<string>;
  maskedVin: AttributedDatum<string>;
}

export interface UnifiedDocumentsSection {
  soat: AttributedDatum<{
    policyNumber: string | null;
    insurer: string | null;
    startDate: string | null;
    expiryDate: string | null;
    state: string | null;
    historyCount: number;
  }>;
  rtm: AttributedDatum<{
    certificateNumber: string | null;
    cdaName: string | null;
    issueDate: string | null;
    expiryDate: string | null;
    state: string | null;
    exempt: boolean | null;
    historyCount: number;
  }>;
  driverLicense: AttributedDatum<{
    found: boolean;
    state: string | null;
    expiryDate: string | null;
    categoriesCount: number;
  }>;
}

export interface UnifiedObligationsSection {
  fines: RiskDomainAssessment<{
    totalDebtCop: number;
    comparendosCount: number;
    paymentAgreementsCount: number;
    simitStatus: string | null;
  }>;
  taxes: AttributedDatum<{
    upToDate: boolean | null;
    department: string | null;
    pendingYears: number[];
    pendingAmountCop: number | null;
    dueDate: string | null;
    discountDate: string | null;
  }>;
  commercialValuation: AttributedDatum<{
    fasecoldaCode: string | null;
    commercialValueCop: number | null;
    reference: string | null;
    validityYear: string | null;
  }>;
  picoYPlaca: AttributedDatum<{
    city: string | null;
    appliesToday: boolean | null;
    canCirculateToday: boolean | null;
    schedule: string | null;
    detail: string | null;
  }>;
}

export interface UnifiedHistoryAndRisksSection {
  accidentsAndClaims: RiskDomainAssessment<{
    totalLoss: boolean | null;
    claimsCount: number;
  }>;
  liensAndEmbargoes: RiskDomainAssessment<{
    embargoesCount: number;
    summary: string | null;
  }>;
  pledges: RiskDomainAssessment<{
    activePledge: boolean | null;
    pledgesCount: number;
    activeDescriptions: string[];
  }>;
  theftReport: RiskDomainAssessment<{
    reportText: string | null;
  }>;
  transferEligibility: AttributedDatum<{
    eligible: boolean | null;
    blockers: string[];
    transfersCount: number;
  }>;
  ownershipHistory: AttributedDatum<{
    ownersCount: number | null;
    ownershipChangesCount: number | null;
    financingCount: number;
    pledgesCount: number;
    hasActivePledge: boolean | null;
    privacyProtected: true;
    ownersTimeline: Array<{
      order: number;
      label: string;
      ownerCategory: 'persona_natural' | 'persona_juridica' | 'no_especificado';
      isCurrent: boolean;
      acquisitionDate: string | null;
      endDate: string | null;
      durationLabel: string | null;
      hasFinancing: boolean;
      hasPledge: boolean;
      financialEntity: string | null;
    }>;
  }>;
}

export interface IntelligenceStatusBreakdown {
  verified: number;
  stale: number;
  unavailable: number;
  query_error: number;
}

export interface UnifiedVehicleIntelligence {
  schemaVersion: '1.0';
  reportId: string;
  plate: string;
  consultedAt: string;
  updatedAt: string;
  completeness: IntelligenceCompleteness;
  isPartial: boolean;
  overallStatus: IntelligenceVerificationStatus;
  statusBreakdown: IntelligenceStatusBreakdown;
  providers: ProviderExecutionTrace[];
  inconsistencies: ProviderInconsistency[];
  /** Multi-provider field-level provenance log for auditing and reconciliation */
  traceability: Record<string, ProviderFieldObservation[]>;
  retention: {
    /** Strictest retention policy across all contributing providers */
    effectiveRetentionDays: number;
    expiresAt: string;
    byProvider: Array<{
      providerId: VehicleProviderId;
      retentionPolicyDays: number;
      expiresAt: string;
      policyNote: string;
    }>;
  };
  identity: UnifiedVehicleIdentitySection;
  documents: UnifiedDocumentsSection;
  obligations: UnifiedObligationsSection;
  historyAndRisks: UnifiedHistoryAndRisksSection;
  /** True when third-party owner PII was scrubbed before normalization */
  thirdPartyPiiProtected: true;
}

export interface ProviderContributionPayload {
  providerId: VehicleProviderId;
  providerName: string;
  capabilities: VehicleIntelligenceCapability[];
  configured: boolean;
  attempted: boolean;
  ok: boolean;
  fromCache: boolean;
  latencyMs: number;
  consultedAt: string;
  updatedAt: string | null;
  retention: ProviderRetentionTerms;
  endpoint?: string | null;
  creditsConsumed?: number;
  queryCostCop?: number;
  deduplicatedReason?: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  providerRequestId?: string | null;
  errorCode?: string | null;
  statusOverride?: IntelligenceVerificationStatus;
  message: string;
  /** Optional rich normalized slices supplied by built-in or future providers */
  placApiBundle?: PlacApiFullBundle | null;
  verifikBlock?: VerifikOwnershipHistoryBlock | null;
  /** Extensible generic overrides so future providers plug in with zero core schema edits */
  genericPatch?: {
    identity?: Partial<{
      brand: string | null;
      line: string | null;
      modelYear: string | null;
      color: string | null;
      vehicleClass: string | null;
      serviceType: string | null;
      bodywork: string | null;
      fuelType: string | null;
      displacementCc: number | null;
      vehicleStatus: string | null;
      initialRegistrationDate: string | null;
      transitAuthority: string | null;
      maskedVin: string | null;
    }>;
    soat?: {
      policyNumber: string | null;
      insurer: string | null;
      startDate: string | null;
      expiryDate: string | null;
      state: string | null;
      historyCount: number;
    } | null;
    rtm?: {
      certificateNumber: string | null;
      cdaName: string | null;
      issueDate: string | null;
      expiryDate: string | null;
      state: string | null;
      exempt: boolean | null;
      historyCount: number;
    } | null;
    fines?: {
      explicitlyConfirmed: boolean;
      totalDebtCop: number;
      comparendosCount: number;
      paymentAgreementsCount: number;
      simitStatus: string | null;
    } | null;
    accidents?: {
      explicitlyConfirmed: boolean;
      totalLoss: boolean | null;
      claimsCount: number;
    } | null;
    liensAndEmbargoes?: {
      explicitlyConfirmed: boolean;
      embargoesCount: number;
      summary: string | null;
    } | null;
    pledges?: {
      explicitlyConfirmed: boolean;
      activePledge: boolean | null;
      pledgesCount: number;
      activeDescriptions: string[];
    } | null;
    theftReport?: {
      explicitlyConfirmed: boolean;
      hasTheftReport: boolean;
      reportText: string | null;
    } | null;
    ownersCount?: number | null;
    ownershipChangesCount?: number | null;
    commercialValuation?: {
      fasecoldaCode: string | null;
      commercialValueCop: number | null;
      reference: string | null;
      validityYear: string | null;
    } | null;
    taxes?: {
      upToDate: boolean | null;
      department: string | null;
      pendingYears: number[];
      pendingAmountCop: number | null;
      dueDate: string | null;
      discountDate: string | null;
    } | null;
  };
}

// ============================================================================
// PURE CLASSIFICATION, INCONSISTENCY & RETENTION HELPERS
// ============================================================================

export function computeProviderExpiryIso(
  retentionPolicyDays: number,
  referenceIso: string = new Date().toISOString()
): string {
  const baseMs = Date.parse(referenceIso);
  const safeMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  const safeDays = Math.max(1, Math.min(365, Math.round(retentionPolicyDays)));
  return new Date(safeMs + safeDays * 86_400_000).toISOString();
}

/**
 * Classifies whether a successfully fetched datum is 'verified' or 'stale' based on
 * its update timestamp and provider freshness TTL.
 */
export function classifyFreshnessStatus(params: {
  updatedAt: string | null;
  consultedAt: string;
  freshnessTtlHours: number;
  nowMs?: number;
}): 'verified' | 'stale' {
  const now = params.nowMs ?? Date.parse(params.consultedAt) ?? Date.now();
  const safeNow = Number.isFinite(now) ? now : Date.now();
  const ttlMs = Math.max(1, params.freshnessTtlHours) * 3_600_000;
  const refIso = params.updatedAt ?? params.consultedAt;
  const refMs = Date.parse(refIso);
  if (!Number.isFinite(refMs)) return 'verified';
  return safeNow - refMs > ttlMs ? 'stale' : 'verified';
}

export function makeAttributedDatum<T>(params: {
  value: T | null;
  source: VehicleProviderId | null;
  sourceLabel: string;
  consultedAt: string;
  updatedAt: string | null;
  providerStatus: IntelligenceVerificationStatus;
  providerConfigured: boolean;
  retentionPolicyDays: number | null;
  reason?: string | null;
}): AttributedDatum<T> {
  const hasValue =
    params.value !== null &&
    params.value !== undefined &&
    (typeof params.value !== 'string' || params.value.trim().length > 0);

  if (params.providerStatus === 'query_error') {
    return {
      value: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: params.updatedAt,
      verificationStatus: 'query_error',
      availability: 'provider_error',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt:
        params.retentionPolicyDays !== null
          ? computeProviderExpiryIso(params.retentionPolicyDays, params.consultedAt)
          : null,
      reason: params.reason ?? 'Error al consultar la fuente autorizada.',
    };
  }

  if (!params.providerConfigured) {
    return {
      value: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: null,
      verificationStatus: 'unavailable',
      availability: 'provider_not_configured',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt: null,
      reason: params.reason ?? 'Proveedor autorizado no configurado en el servidor.',
    };
  }

  if (!hasValue) {
    return {
      value: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: params.updatedAt,
      verificationStatus: 'unavailable',
      availability: 'empty_not_confirmed',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt:
        params.retentionPolicyDays !== null
          ? computeProviderExpiryIso(params.retentionPolicyDays, params.consultedAt)
          : null,
      reason: params.reason ?? 'Dato no reportado por la fuente en esta consulta.',
    };
  }

  const finalStatus: IntelligenceVerificationStatus =
    params.providerStatus === 'stale' ? 'stale' : 'verified';

  return {
    value: params.value,
    source: params.source,
    sourceLabel: params.sourceLabel,
    consultedAt: params.consultedAt,
    updatedAt: params.updatedAt ?? params.consultedAt,
    verificationStatus: finalStatus,
    availability: 'available',
    retentionPolicyDays: params.retentionPolicyDays,
    expiresAt:
      params.retentionPolicyDays !== null
        ? computeProviderExpiryIso(params.retentionPolicyDays, params.consultedAt)
        : null,
    ...(finalStatus === 'stale'
      ? { reason: params.reason ?? 'Dato desactualizado respecto a la ventana de frescura.' }
      : {}),
  };
}

/**
 * Evaluates a sensitive risk domain (fines, accidents, embargoes, pledges, theft).
 * NEVER treats empty/missing responses as "clear": `confirmedClear` is `true` ONLY when
 * `explicitlyConfirmed === true && recordsCount === 0 && !hasPositiveRiskSignal`.
 */
export function evaluateRiskDomain<TDetail>(params: {
  domainLabel: string;
  source: VehicleProviderId | null;
  sourceLabel: string;
  consultedAt: string;
  updatedAt: string | null;
  providerConfigured: boolean;
  providerStatus: IntelligenceVerificationStatus;
  explicitlyConfirmed: boolean;
  recordsCount: number | null;
  hasPositiveRiskSignal: boolean;
  detail: TDetail | null;
  retentionPolicyDays: number | null;
  errorMessage?: string | null;
}): RiskDomainAssessment<TDetail> {
  const expiresAt =
    params.retentionPolicyDays !== null
      ? computeProviderExpiryIso(params.retentionPolicyDays, params.consultedAt)
      : null;

  if (params.providerStatus === 'query_error') {
    return {
      confirmedClear: null,
      recordsCount: null,
      detail: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: params.updatedAt,
      verificationStatus: 'query_error',
      availability: 'provider_error',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt,
      warningNote:
        params.errorMessage ??
        `Error consultando ${params.domainLabel}. No se puede asumir ausencia de registros.`,
    };
  }

  if (!params.providerConfigured) {
    return {
      confirmedClear: null,
      recordsCount: null,
      detail: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: null,
      verificationStatus: 'unavailable',
      availability: 'provider_not_configured',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt: null,
      warningNote: `Fuente de ${params.domainLabel} no configurada. No se puede asumir ausencia de registros.`,
    };
  }

  if (!params.explicitlyConfirmed) {
    return {
      confirmedClear: null,
      recordsCount: null,
      detail: null,
      source: params.source,
      sourceLabel: params.sourceLabel,
      consultedAt: params.consultedAt,
      updatedAt: params.updatedAt,
      verificationStatus: 'unavailable',
      availability: 'empty_not_confirmed',
      retentionPolicyDays: params.retentionPolicyDays,
      expiresAt,
      warningNote: `${params.domainLabel} sin confirmación de la fuente. Un campo vacío no equivale a ausencia de registros.`,
    };
  }

  const normalizedCount = Math.max(0, Math.round(params.recordsCount ?? 0));
  const isClear = !params.hasPositiveRiskSignal && normalizedCount === 0;
  const finalStatus: IntelligenceVerificationStatus =
    params.providerStatus === 'stale' ? 'stale' : 'verified';

  return {
    confirmedClear: isClear,
    recordsCount: normalizedCount,
    detail: params.detail,
    source: params.source,
    sourceLabel: params.sourceLabel,
    consultedAt: params.consultedAt,
    updatedAt: params.updatedAt ?? params.consultedAt,
    verificationStatus: finalStatus,
    availability: 'available',
    retentionPolicyDays: params.retentionPolicyDays,
    expiresAt,
    warningNote:
      finalStatus === 'stale'
        ? `Resultado de ${params.domainLabel} desactualizado; conviene refrescar antes de tomar decisiones.`
        : null,
  };
}

function normalizeComparableValue(v: string | number | boolean | null): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') {
    return v
      .trim()
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }
  return String(v);
}

/**
 * Pure inconsistency detector: inspects multi-provider field observations and emits
 * structured discrepancies whenever 2+ authorized sources disagree on the same datum.
 */
export function detectCrossProviderInconsistencies(params: {
  traceability: Record<string, ProviderFieldObservation[]>;
  fieldLabels: Record<string, string>;
  authoritativeOrderByField?: Record<string, VehicleProviderId[]>;
  riskFields?: ReadonlySet<string>;
  detectedAt: string;
}): ProviderInconsistency[] {
  const inconsistencies: ProviderInconsistency[] = [];
  const riskFields = params.riskFields ?? new Set(['hasActivePledge', 'hasEmbargoes', 'hasTheftReport']);

  for (const [field, observations] of Object.entries(params.traceability)) {
    const concrete = observations.filter(
      (obs) =>
        obs.value !== null &&
        obs.value !== undefined &&
        (typeof obs.value !== 'string' || obs.value.trim().length > 0) &&
        (obs.verificationStatus === 'verified' || obs.verificationStatus === 'stale')
    );

    if (concrete.length < 2) continue;

    // Deduplicate per provider (keep first/latest)
    const byProvider = new Map<VehicleProviderId, ProviderFieldObservation>();
    for (const obs of concrete) {
      if (!byProvider.has(obs.providerId)) {
        byProvider.set(obs.providerId, obs);
      }
    }
    const distinctProviders = Array.from(byProvider.values());
    if (distinctProviders.length < 2) continue;

    const uniqueNormalizedValues = new Set(
      distinctProviders.map((obs) => normalizeComparableValue(obs.value))
    );
    if (uniqueNormalizedValues.size <= 1) continue;

    const label = params.fieldLabels[field] ?? field;
    const isRiskField = riskFields.has(field);

    let chosen: ProviderFieldObservation | null = null;
    let resolutionStrategy: ProviderInconsistency['resolutionStrategy'] = 'most_authoritative_source';

    if (isRiskField) {
      // Conservative resolution: if ANY authorized provider reports a risk (true / > 0), flag it
      const riskPositive = distinctProviders.find(
        (obs) => obs.value === true || (typeof obs.value === 'number' && obs.value > 0)
      );
      if (riskPositive) {
        chosen = riskPositive;
        resolutionStrategy = 'conservative_risk_flag';
      }
    }

    if (!chosen) {
      const preferredOrder = params.authoritativeOrderByField?.[field] ?? [];
      for (const preferredId of preferredOrder) {
        const found = distinctProviders.find((obs) => obs.providerId === preferredId);
        if (found) {
          chosen = found;
          resolutionStrategy = 'most_authoritative_source';
          break;
        }
      }
    }

    if (!chosen) {
      chosen = [...distinctProviders].sort((a, b) =>
        (b.updatedAt ?? b.consultedAt).localeCompare(a.updatedAt ?? a.consultedAt)
      )[0];
      resolutionStrategy = 'most_recent_update';
    }

    const severity: InconsistencySeverity = isRiskField
      ? 'critical'
      : field === 'ownersCount' || field === 'ownershipChangesCount' || field === 'modelYear'
        ? 'warning'
        : 'info';

    const detailSummary = distinctProviders
      .map((obs) => `${obs.providerName}: ${String(obs.value)}`)
      .join(' vs ');

    inconsistencies.push({
      id: `inc_${field}_${distinctProviders.map((d) => d.providerId).sort().join('_')}`,
      field,
      label,
      severity,
      summary: `Diferencia detectada en ${label} (${detailSummary}).`,
      valuesByProvider: distinctProviders,
      chosenProviderId: chosen?.providerId ?? null,
      chosenValue: chosen?.value ?? null,
      resolutionStrategy,
      detectedAt: params.detectedAt,
    });
  }

  return inconsistencies;
}
