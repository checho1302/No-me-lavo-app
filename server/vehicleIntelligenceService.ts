import { validateColombianPlate } from '../src/utils/garageLogic.ts';
import type { PlacApiFullBundle } from '../src/utils/placapiFullTypes.ts';
import {
  classifyFreshnessStatus,
  computeProviderExpiryIso,
  detectCrossProviderInconsistencies,
  evaluateRiskDomain,
  makeAttributedDatum,
  type AttributedDatum,
  type IntelligenceAvailability,
  type IntelligenceCompleteness,
  type IntelligenceStatusBreakdown,
  type IntelligenceVerificationStatus,
  type ProviderContributionPayload,
  type ProviderExecutionTrace,
  type ProviderFieldObservation,
  type ProviderRetentionTerms,
  type RiskDomainAssessment,
  type UnifiedVehicleIntelligence,
  type VehicleIntelligenceCapability,
  type VehicleProviderId,
} from '../src/utils/vehicleIntelligenceTypes.ts';
import {
  isValidColombianDocumentType,
  maskSensitiveVehicleIdentifier,
  type ColombianDocumentType,
} from '../src/utils/vehicleLookupLogic.ts';
import {
  executePlacApiFullVerification,
  isPlacApiConfigured,
} from './placapiProvider.ts';
import {
  isVerifikConfigured,
  mergeVerifikIntoPlacApiBundle,
  queryVerifikVehicleOwners,
} from './verifikProvider.ts';

import {
  getDomainRefreshPolicy,
  resolveProviderEndpointCost,
  type ProviderQueryCacheRecord,
  type RefreshTriggerMode,
  type VehicleDataDomain,
} from '../src/utils/providerQueryCacheLogic.ts';
import {
  VehicleQueryCacheService,
  vehicleQueryCacheService,
} from './vehicleQueryCacheService.ts';

// ============================================================================
// EXTENSIBLE PROVIDER ADAPTER INTERFACE (ZERO-REBUILD ARCHITECTURE)
// ============================================================================

export interface VehicleIntelligenceQueryInput {
  plate: string;
  docType?: ColombianDocumentType;
  docNumber?: string;
  primerApellido?: string;
  ciudad?: string;
  lat?: number | null;
  lng?: number | null;
  refresh?: boolean;
  /** Optional subset of registered provider IDs; unknown IDs are ignored safely */
  providerIds?: VehicleProviderId[];
  callerId?: string;
  /** Authenticated user UID for private UID-scoped query cache & ledger */
  uid?: string;
  /** Vehicle identifier in Troppa garage */
  vehicleId?: string;
  /** Independent vehicle data domain governing freshness, cooldown & retention */
  domain?: VehicleDataDomain;
  /** Activation trigger: initial (zero-credit), manual, or scheduled */
  triggerMode?: RefreshTriggerMode;
  /** Optional SOAT/RTM expiry ISO for accelerated near-expiry freshness */
  linkedExpiryDateIso?: string | null;
}

export interface VehicleIntelligenceProviderAdapter {
  readonly id: VehicleProviderId;
  readonly name: string;
  /** Higher priority wins ties when two providers are equally authoritative */
  readonly priority: number;
  readonly capabilities: VehicleIntelligenceCapability[];
  readonly retention: ProviderRetentionTerms;
  /** Clean endpoint path for audit & cache key attribution (no secrets/PII) */
  readonly endpoint?: string;
  /** Primary vehicle data domain governed by this adapter */
  readonly primaryDomain?: VehicleDataDomain;
  /** Whether provider contract permits scheduled background refresh */
  readonly allowScheduledRefresh?: boolean;
  /** Default credits consumed on a live upstream call */
  readonly defaultCredits?: number;
  isConfigured(): boolean;
  query(input: VehicleIntelligenceQueryInput): Promise<ProviderContributionPayload>;
}

export interface RegisteredProviderSummary {
  id: VehicleProviderId;
  name: string;
  priority: number;
  capabilities: VehicleIntelligenceCapability[];
  configured: boolean;
  retention: ProviderRetentionTerms;
}

export interface VehicleIntelligenceQueryResult {
  ok: boolean;
  status: 'complete' | 'partial' | 'invalid_request' | 'unavailable' | 'rate_limited' | 'credits_exhausted';
  plate: string;
  maskedDocument: string;
  completeness: IntelligenceCompleteness;
  isPartial: boolean;
  latencyMs: number;
  retryAfterSeconds?: number | null;
  message: string;
  intelligence: UnifiedVehicleIntelligence | null;
  /** Backward-compatible combined bundle for existing Troppa views */
  bundle: PlacApiFullBundle | null;
  /** Mandatory 10-field query cache & audit records emitted for every consulted provider */
  queryCacheRecords?: ProviderQueryCacheRecord[];
  /** True when ALL active provider results were served from valid cache with zero new credits */
  servedFromCache?: boolean;
  /** Highest-priority deduplication reason applied */
  deduplicatedReason?: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  /** Remaining manual refresh cooldown in seconds when cooldown guard prevented repetitive spend */
  cooldownRemainingSeconds?: number;
}

// ============================================================================
// FIELD LABELS & AUTHORITATIVE RESOLUTION ORDER
// ============================================================================

const FIELD_LABELS: Record<string, string> = {
  brand: 'Marca',
  line: 'Línea',
  modelYear: 'Modelo / Año',
  color: 'Color',
  vehicleClass: 'Clase de vehículo',
  serviceType: 'Tipo de servicio',
  bodywork: 'Carrocería',
  fuelType: 'Combustible',
  displacementCc: 'Cilindraje',
  vehicleStatus: 'Estado del vehículo',
  initialRegistrationDate: 'Fecha de matrícula',
  transitAuthority: 'Organismo de tránsito',
  maskedVin: 'VIN enmascarado',
  soatExpiryDate: 'Vencimiento SOAT',
  rtmExpiryDate: 'Vencimiento RTM',
  ownersCount: 'Cantidad de propietarios',
  ownershipChangesCount: 'Cambios de propietario',
  hasActivePledge: 'Prenda vigente',
  hasEmbargoes: 'Embargos o limitaciones judiciales',
  hasTheftReport: 'Reporte de hurto',
  commercialValueCop: 'Avalúo comercial',
  taxesUpToDate: 'Estado de impuestos',
  finesCount: 'Comparendos SIMIT',
  accidentsClaimsCount: 'Siniestros / Reclamaciones',
};

const AUTHORITATIVE_ORDER_BY_FIELD: Record<string, VehicleProviderId[]> = {
  brand: ['runt_direct', 'placapi', 'verifik'],
  line: ['runt_direct', 'placapi', 'verifik'],
  modelYear: ['runt_direct', 'placapi', 'verifik'],
  color: ['runt_direct', 'placapi'],
  vehicleClass: ['runt_direct', 'placapi'],
  serviceType: ['runt_direct', 'placapi'],
  bodywork: ['runt_direct', 'placapi'],
  fuelType: ['runt_direct', 'placapi'],
  displacementCc: ['runt_direct', 'placapi'],
  vehicleStatus: ['runt_direct', 'placapi'],
  soatExpiryDate: ['runt_direct', 'placapi'],
  rtmExpiryDate: ['runt_direct', 'placapi'],
  ownersCount: ['verifik', 'runt_direct', 'placapi'],
  ownershipChangesCount: ['verifik', 'runt_direct', 'placapi'],
  commercialValueCop: ['fasecolda_direct', 'placapi'],
  taxesUpToDate: ['hacienda_direct', 'placapi'],
  finesCount: ['simit_direct', 'placapi'],
};

const RISK_CONSERVATIVE_FIELDS = new Set<string>([
  'hasActivePledge',
  'hasEmbargoes',
  'hasTheftReport',
]);

// ============================================================================
// BUILT-IN AUTHORIZED PROVIDER ADAPTERS
// ============================================================================

export class PlacApiIntelligenceAdapter implements VehicleIntelligenceProviderAdapter {
  readonly id: VehicleProviderId = 'placapi';
  readonly name = 'PlacAPI (RUNT, SOAT, RTM, SIMIT, Impuestos, Fasecolda y Siniestros)';
  readonly priority = 100;
  readonly endpoint = '/api/consulta-full';
  readonly primaryDomain: VehicleDataDomain = 'full_intelligence';
  readonly allowScheduledRefresh = false;
  readonly defaultCredits = 3;
  readonly capabilities: VehicleIntelligenceCapability[] = [
    'technical_specs',
    'runt',
    'soat',
    'rtm',
    'fines_simit',
    'taxes',
    'commercial_valuation',
    'accidents_claims',
    'liens_embargoes',
    'pledges',
    'theft_report',
    'driver_license',
    'pico_y_placa',
    'transfer_eligibility',
  ];
  readonly retention: ProviderRetentionTerms = {
    maxRetentionDays: 30,
    freshnessTtlHours: 24,
    requiresThirdPartyPiiScrubbing: false,
    policyNote: 'Retención máxima de 30 días conforme a política de caché de PlacAPI y Ley 1581 de 2012.',
  };

  isConfigured(): boolean {
    return isPlacApiConfigured();
  }

  async query(input: VehicleIntelligenceQueryInput): Promise<ProviderContributionPayload> {
    const consultedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        providerId: this.id,
        providerName: this.name,
        capabilities: this.capabilities,
        configured: false,
        attempted: false,
        ok: false,
        fromCache: false,
        latencyMs: 0,
        consultedAt,
        updatedAt: null,
        retention: this.retention,
        statusOverride: 'unavailable',
        errorCode: 'pending_credentials',
        message: 'PLACAPI_API_KEY no está configurada en el servidor.',
        placApiBundle: null,
      };
    }

    const cleanDoc = (input.docNumber ?? '').trim().replace(/[^A-Za-z0-9]/g, '');
    if (!cleanDoc) {
      return {
        providerId: this.id,
        providerName: this.name,
        capabilities: this.capabilities,
        configured: true,
        attempted: false,
        ok: false,
        fromCache: false,
        latencyMs: 0,
        consultedAt,
        updatedAt: null,
        retention: this.retention,
        statusOverride: 'unavailable',
        errorCode: 'owner_document_required',
        message: 'PlacAPI requiere el documento del propietario para consultar RUNT, SIMIT y SOAT.',
        placApiBundle: null,
      };
    }

    const res = await executePlacApiFullVerification(
      {
        plate: input.plate,
        docType: input.docType ?? 'CC',
        docNumber: cleanDoc,
        primerApellido: input.primerApellido,
        ciudad: input.ciudad,
        lat: input.lat,
        lng: input.lng,
        refresh: input.refresh,
      },
      {
        callerId: input.callerId,
        skipVerifikEnrichment: true,
      }
    );

    const statusOverride: IntelligenceVerificationStatus | undefined =
      res.ok
        ? undefined
        : res.status === 'not_found'
          ? 'unavailable'
          : 'query_error';

    const chargedCredits = res.fromCache
      ? 0
      : res.creditUsage?.creditsCharged ?? (res.ok ? this.defaultCredits : 0);
    const costInfo = resolveProviderEndpointCost(this.id, this.endpoint, chargedCredits);

    return {
      providerId: this.id,
      providerName: this.name,
      capabilities: this.capabilities,
      configured: res.configured,
      attempted: true,
      ok: res.ok && Boolean(res.bundle),
      fromCache: res.fromCache === true,
      latencyMs: res.latencyMs,
      consultedAt,
      updatedAt: res.bundle?.consultedAt ?? null,
      retention: this.retention,
      endpoint: this.endpoint,
      creditsConsumed: costInfo.creditsConsumed,
      queryCostCop: costInfo.queryCostCop,
      providerRequestId: res.bundle?.reportId ?? null,
      errorCode: res.ok ? null : res.creditUsage?.upstreamCode ?? res.status,
      statusOverride,
      message: res.message,
      placApiBundle: res.bundle,
    };
  }
}

export class VerifikIntelligenceAdapter implements VehicleIntelligenceProviderAdapter {
  readonly id: VehicleProviderId = 'verifik';
  readonly name = 'Verifik (Propietarios Anónimos, Financiación y Prendas)';
  readonly priority = 95;
  readonly endpoint = '/v2/co/runt/vehiculo/owners';
  readonly primaryDomain: VehicleDataDomain = 'ownership_history';
  readonly allowScheduledRefresh = false;
  readonly defaultCredits = 1;
  readonly capabilities: VehicleIntelligenceCapability[] = [
    'ownership_history',
    'financing_history',
    'pledges',
  ];
  readonly retention: ProviderRetentionTerms = {
    maxRetentionDays: 30,
    freshnessTtlHours: 24,
    requiresThirdPartyPiiScrubbing: true,
    policyNote:
      'Verifik actúa como encargado del tratamiento; datos personales de terceros son anonimizados antes de almacenar (retención máx. 30 días, Ley 1581).',
  };

  isConfigured(): boolean {
    return isVerifikConfigured();
  }

  async query(input: VehicleIntelligenceQueryInput): Promise<ProviderContributionPayload> {
    const consultedAt = new Date().toISOString();
    if (!this.isConfigured()) {
      return {
        providerId: this.id,
        providerName: this.name,
        capabilities: this.capabilities,
        configured: false,
        attempted: false,
        ok: false,
        fromCache: false,
        latencyMs: 0,
        consultedAt,
        updatedAt: null,
        retention: this.retention,
        statusOverride: 'unavailable',
        errorCode: 'pending_credentials',
        message: 'VERIFIK_TOKEN no está configurado en el servidor.',
        verifikBlock: null,
      };
    }

    const res = await queryVerifikVehicleOwners({
      plate: input.plate,
      refresh: input.refresh,
      callerId: input.callerId,
    });

    const statusOverride: IntelligenceVerificationStatus | undefined =
      res.ok && res.block.available
        ? undefined
        : res.block.status === 'not_found' || res.block.status === 'pending_credentials'
          ? 'unavailable'
          : 'query_error';

    const chargedCredits = res.fromCache ? 0 : res.ok && res.block.available ? this.defaultCredits : 0;
    const costInfo = resolveProviderEndpointCost(this.id, this.endpoint, chargedCredits);

    return {
      providerId: this.id,
      providerName: this.name,
      capabilities: this.capabilities,
      configured: res.configured,
      attempted: true,
      ok: res.ok && res.block.available,
      fromCache: res.fromCache,
      latencyMs: res.latencyMs,
      consultedAt,
      updatedAt: res.block.providerCertifiedAt ?? res.block.consultedAt,
      retention: this.retention,
      endpoint: this.endpoint,
      creditsConsumed: costInfo.creditsConsumed,
      queryCostCop: costInfo.queryCostCop,
      providerRequestId: res.block.providerRequestId,
      errorCode: res.ok ? null : res.block.status,
      statusOverride,
      message:
        res.block.errorMessage ??
        (res.ok
          ? 'Historial anónimo de propietarios, financiación y prendas consultado en Verifik.'
          : 'Verifik no devolvió historial de propietarios para esta placa.'),
      verifikBlock: res.block,
    };
  }
}

// ============================================================================
// CENTRALIZED VEHICLE INTELLIGENCE SERVICE
// ============================================================================

export class VehicleIntelligenceService {
  private readonly providers = new Map<VehicleProviderId, VehicleIntelligenceProviderAdapter>();
  private readonly cacheService: VehicleQueryCacheService;

  constructor(
    initialAdapters: VehicleIntelligenceProviderAdapter[] = [],
    cacheService?: VehicleQueryCacheService
  ) {
    this.cacheService = cacheService ?? new VehicleQueryCacheService({ persistToDisk: false });
    for (const adapter of initialAdapters) {
      this.registerProvider(adapter);
    }
  }

  getCacheService(): VehicleQueryCacheService {
    return this.cacheService;
  }

  /**
   * Registers a new authorized provider adapter (or replaces an existing one)
   * without requiring any application rebuild or UI modification.
   */
  registerProvider(adapter: VehicleIntelligenceProviderAdapter): void {
    const cleanId = String(adapter.id ?? '').trim();
    if (!cleanId) {
      throw new Error('Provider adapter must declare a non-empty id.');
    }
    this.providers.set(cleanId, adapter);
  }

  unregisterProvider(providerId: VehicleProviderId): boolean {
    return this.providers.delete(providerId);
  }

  listProviders(): RegisteredProviderSummary[] {
    return Array.from(this.providers.values())
      .sort((a, b) => b.priority - a.priority)
      .map((adapter) => ({
        id: adapter.id,
        name: adapter.name,
        priority: adapter.priority,
        capabilities: [...adapter.capabilities],
        configured: adapter.isConfigured(),
        retention: { ...adapter.retention },
      }));
  }

  /**
   * Queries all selected authorized providers concurrently with fault isolation,
   * normalizes all answers into the UnifiedVehicleIntelligence model, detects
   * cross-provider inconsistencies, preserves traceability, and returns partial
   * results gracefully if any provider fails.
   */
  async queryVehicle(input: VehicleIntelligenceQueryInput): Promise<VehicleIntelligenceQueryResult> {
    const started = Date.now();
    const consultedAt = new Date().toISOString();
    const plateCheck = validateColombianPlate(input.plate ?? '');
    const normalizedDocType: ColombianDocumentType = isValidColombianDocumentType(
      input.docType ?? 'CC'
    )
      ? ((input.docType ?? 'CC') as ColombianDocumentType)
      : 'CC';
    const cleanDoc = (input.docNumber ?? '').trim().replace(/[^A-Za-z0-9]/g, '');
    const maskedDocument = cleanDoc
      ? `${normalizedDocType} ${maskSensitiveVehicleIdentifier(cleanDoc, 3) ?? '••••'}`
      : `${normalizedDocType} ••••`;

    if (!plateCheck.valid) {
      return {
        ok: false,
        status: 'invalid_request',
        plate: (input.plate ?? '').trim().toUpperCase(),
        maskedDocument,
        completeness: 'unavailable',
        isPartial: false,
        latencyMs: Date.now() - started,
        message: plateCheck.error ?? 'Placa colombiana inválida.',
        intelligence: null,
        bundle: null,
      };
    }

    const cleanPlate = plateCheck.normalized;
    const reportId = `vis_${cleanPlate}_${Date.now().toString(36)}`;

    // Resolve registered adapters strictly against server registry (never trust arbitrary client IDs)
    const allAdapters = Array.from(this.providers.values()).sort((a, b) => b.priority - a.priority);
    const requestedSet =
      Array.isArray(input.providerIds) && input.providerIds.length > 0
        ? new Set(input.providerIds.map((p) => String(p).trim()).filter((p) => this.providers.has(p)))
        : null;
    const selectedAdapters = requestedSet
      ? allAdapters.filter((a) => requestedSet.has(a.id))
      : allAdapters;

    const ownerScope = (input.uid || input.callerId || 'anonymous_caller').trim();
    const vehicleId = (input.vehicleId ?? '').trim();
    const triggerMode: RefreshTriggerMode =
      input.triggerMode ?? (input.refresh ? 'manual' : 'initial');

    const settled = await Promise.allSettled(
      selectedAdapters.map(async (adapter) => {
        const domain: VehicleDataDomain =
          input.domain ?? adapter.primaryDomain ?? 'full_intelligence';
        const endpoint = adapter.endpoint ?? `/api/providers/${adapter.id}`;
        const policy = getDomainRefreshPolicy(domain);
        const providerAllowsScheduled =
          adapter.allowScheduledRefresh ?? policy.allowScheduledRefresh;

        const cacheRes = await this.cacheService.executeWithIntelligentCache<ProviderContributionPayload>({
          uid: ownerScope,
          vehicleId,
          plate: cleanPlate,
          providerId: adapter.id,
          providerName: adapter.name,
          endpoint,
          domain,
          providerMaxRetentionDays: adapter.retention.maxRetentionDays,
          providerAllowsScheduled,
          linkedExpiryDateIso: input.linkedExpiryDateIso,
          triggerMode,
          refresh: input.refresh === true,
          fetcher: async () => {
            const rawContribution = await adapter.query({
              ...input,
              plate: cleanPlate,
              docType: normalizedDocType,
              docNumber: cleanDoc,
            });
            const effectiveCredits = rawContribution.fromCache
              ? 0
              : rawContribution.creditsConsumed ??
                (rawContribution.ok ? adapter.defaultCredits ?? 1 : 0);
            const verificationStatus: IntelligenceVerificationStatus = !rawContribution.configured
              ? 'unavailable'
              : rawContribution.statusOverride === 'query_error' ||
                  (!rawContribution.ok && rawContribution.statusOverride !== 'unavailable')
                ? 'query_error'
                : !rawContribution.ok
                  ? 'unavailable'
                  : 'verified';

            return {
              ok: rawContribution.ok,
              payload: rawContribution,
              verificationStatus,
              sourceUpdatedAt: rawContribution.updatedAt ?? rawContribution.consultedAt,
              creditsConsumed: effectiveCredits,
              providerRequestId: rawContribution.providerRequestId ?? null,
              cacheable: rawContribution.ok,
              authorizedResult: {
                reportId,
                completeness: rawContribution.ok ? 'complete' : 'unavailable',
                summaryHeadline: rawContribution.message.slice(0, 180),
                recordsCount: rawContribution.ok ? 1 : 0,
                fieldsUpdated: rawContribution.capabilities.slice(0, 12),
                hasAlerts: Boolean(
                  rawContribution.placApiBundle?.simit.comparendos.length ||
                    rawContribution.placApiBundle?.antecedentes.tieneLimitaciones ||
                    rawContribution.verifikBlock?.hasActivePledge
                ),
                highlights: {
                  providerId: adapter.id,
                  fromCache: rawContribution.fromCache,
                  ok: rawContribution.ok,
                },
              },
            };
          },
        });

        const basePayload = cacheRes.payload;
        if (!basePayload) {
          const skippedContribution: ProviderContributionPayload = {
            providerId: adapter.id,
            providerName: adapter.name,
            capabilities: adapter.capabilities,
            configured: adapter.isConfigured(),
            attempted: false,
            ok: false,
            fromCache: false,
            latencyMs: 0,
            consultedAt,
            updatedAt: null,
            retention: adapter.retention,
            endpoint,
            creditsConsumed: 0,
            queryCostCop: 0,
            deduplicatedReason: cacheRes.deduplicatedReason,
            statusOverride: 'unavailable',
            errorCode: cacheRes.skippedBySchedulePolicy ? 'scheduled_policy_blocked' : 'unavailable',
            message: cacheRes.skippedBySchedulePolicy
              ? 'Actualización programada omitida por condiciones contractuales del proveedor.'
              : `Sin datos disponibles en ${adapter.name}.`,
          };
          return {
            contribution: skippedContribution,
            record: cacheRes.record,
            servedFromCache: cacheRes.servedFromCache,
            deduplicatedReason: cacheRes.deduplicatedReason,
            cooldownRemainingSeconds: cacheRes.cooldownRemainingSeconds,
          };
        }

        const enrichedContribution: ProviderContributionPayload = {
          ...basePayload,
          endpoint,
          fromCache: cacheRes.servedFromCache || basePayload.fromCache,
          creditsConsumed: cacheRes.servedFromCache ? 0 : cacheRes.record.creditsConsumed,
          queryCostCop: cacheRes.servedFromCache ? 0 : cacheRes.record.queryCostCop,
          deduplicatedReason: cacheRes.deduplicatedReason,
        };

        return {
          contribution: enrichedContribution,
          record: cacheRes.record,
          servedFromCache: cacheRes.servedFromCache,
          deduplicatedReason: cacheRes.deduplicatedReason,
          cooldownRemainingSeconds: cacheRes.cooldownRemainingSeconds,
        };
      })
    );

    const queryCacheRecords: ProviderQueryCacheRecord[] = [];
    let allServedFromCache = selectedAdapters.length > 0;
    let maxCooldownRemaining = 0;
    let primaryDeduplicatedReason: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard' = 'none';

    const contributions: ProviderContributionPayload[] = [];
    for (let idx = 0; idx < settled.length; idx += 1) {
      const outcome = settled[idx];
      const adapter = selectedAdapters[idx];
      if (outcome.status === 'fulfilled') {
        queryCacheRecords.push(outcome.value.record);
        if (!outcome.value.servedFromCache) {
          allServedFromCache = false;
        }
        if (outcome.value.cooldownRemainingSeconds > maxCooldownRemaining) {
          maxCooldownRemaining = outcome.value.cooldownRemainingSeconds;
        }
        if (outcome.value.deduplicatedReason === 'cooldown_guard') {
          primaryDeduplicatedReason = 'cooldown_guard';
        } else if (
          outcome.value.deduplicatedReason === 'in_flight_coalesced' &&
          primaryDeduplicatedReason !== 'cooldown_guard'
        ) {
          primaryDeduplicatedReason = 'in_flight_coalesced';
        } else if (
          outcome.value.deduplicatedReason === 'cache_hit' &&
          primaryDeduplicatedReason === 'none'
        ) {
          primaryDeduplicatedReason = 'cache_hit';
        }
        contributions.push(outcome.value.contribution);
        continue;
      }
      allServedFromCache = false;
      contributions.push({
        providerId: adapter.id,
        providerName: adapter.name,
        capabilities: adapter.capabilities,
        configured: adapter.isConfigured(),
        attempted: true,
        ok: false,
        fromCache: false,
        latencyMs: Date.now() - started,
        consultedAt,
        updatedAt: null,
        retention: adapter.retention,
        endpoint: adapter.endpoint ?? `/api/providers/${adapter.id}`,
        creditsConsumed: 0,
        queryCostCop: 0,
        deduplicatedReason: 'none',
        statusOverride: 'query_error',
        errorCode: 'adapter_exception',
        message: `Error inesperado consultando ${adapter.name}. Se preservan los resultados de los demás proveedores.`,
      });
    }

    const { intelligence, combinedBundle } = this.normalizeContributions({
      plate: cleanPlate,
      reportId,
      consultedAt,
      contributions,
    });

    const hasAnyRateLimit = contributions.some((c) => c.errorCode === 'rate_limited' || c.errorCode === 'local_rate_limited');
    const hasAnyCreditsExhausted = contributions.some((c) => c.errorCode === 'credits_exhausted' || c.errorCode === 'daily_credit_limit_reached');

    const ok = intelligence.completeness !== 'unavailable';
    const resultStatus: VehicleIntelligenceQueryResult['status'] =
      intelligence.completeness === 'complete'
        ? 'complete'
        : intelligence.completeness === 'partial'
          ? 'partial'
          : hasAnyRateLimit
            ? 'rate_limited'
            : hasAnyCreditsExhausted
              ? 'credits_exhausted'
              : 'unavailable';

    const message =
      primaryDeduplicatedReason === 'cooldown_guard' && ok
        ? `Datos vigentes entregados desde caché sin consumir créditos (protección anti-repetición activa por ${Math.max(1, Math.ceil(maxCooldownRemaining / 60))} min).`
        : allServedFromCache && ok
          ? 'Información vehicular recuperada instantáneamente desde caché autorizado sin consumir nuevos créditos.'
          : intelligence.completeness === 'complete'
            ? 'Información vehicular unificada y verificada desde todas las fuentes activas.'
            : intelligence.completeness === 'partial'
              ? 'Resultado parcial: se muestra la información disponible de las fuentes que respondieron; una o más fuentes presentaron error o no reportaron datos.'
              : 'Ninguna fuente autorizada pudo confirmar información para esta placa en este momento. No se inventan datos.';

    return {
      ok,
      status: resultStatus,
      plate: cleanPlate,
      maskedDocument,
      completeness: intelligence.completeness,
      isPartial: intelligence.isPartial,
      latencyMs: Date.now() - started,
      message,
      intelligence,
      bundle: combinedBundle,
      queryCacheRecords,
      servedFromCache: allServedFromCache && ok,
      deduplicatedReason: primaryDeduplicatedReason,
      cooldownRemainingSeconds: maxCooldownRemaining,
    };
  }

  /**
   * Pure deterministic normalizer: transforms raw provider contributions into a single
   * UnifiedVehicleIntelligence document with per-field attribution, 4-state status taxonomy,
   * conservative risk evaluation, cross-provider inconsistency detection, and retention rules.
   */
  normalizeContributions(params: {
    plate: string;
    reportId: string;
    consultedAt: string;
    contributions: ProviderContributionPayload[];
    nowMs?: number;
  }): {
    intelligence: UnifiedVehicleIntelligence;
    combinedBundle: PlacApiFullBundle | null;
  } {
    const { plate, reportId, consultedAt, contributions } = params;
    const nowMs = params.nowMs ?? Date.parse(consultedAt);

    // 1. Classify every provider execution trace
    const traceByProvider = new Map<VehicleProviderId, ProviderExecutionTrace>();
    const providerTraces: ProviderExecutionTrace[] = contributions.map((c) => {
      let status: IntelligenceVerificationStatus;
      let availability: IntelligenceAvailability;

      if (!c.configured) {
        status = 'unavailable';
        availability = 'provider_not_configured';
      } else if (c.statusOverride === 'query_error' || (!c.ok && c.statusOverride !== 'unavailable')) {
        status = 'query_error';
        availability = 'provider_error';
      } else if (!c.ok) {
        status = 'unavailable';
        availability = 'empty_not_confirmed';
      } else {
        status = classifyFreshnessStatus({
          updatedAt: c.updatedAt,
          consultedAt: c.consultedAt,
          freshnessTtlHours: c.retention.freshnessTtlHours,
          nowMs,
        });
        availability = 'available';
      }

      const trace: ProviderExecutionTrace = {
        providerId: c.providerId,
        providerName: c.providerName,
        capabilities: [...c.capabilities],
        configured: c.configured,
        attempted: c.attempted,
        status,
        availability,
        fromCache: c.fromCache,
        latencyMs: c.latencyMs,
        consultedAt: c.consultedAt,
        updatedAt: c.updatedAt,
        retentionPolicyDays: c.retention.maxRetentionDays,
        expiresAt:
          status === 'verified' || status === 'stale'
            ? computeProviderExpiryIso(c.retention.maxRetentionDays, c.consultedAt)
            : null,
        endpoint: c.endpoint ?? null,
        creditsConsumed: c.creditsConsumed ?? 0,
        queryCostCop: c.queryCostCop ?? 0,
        deduplicatedReason: c.deduplicatedReason ?? 'none',
        providerRequestId: c.providerRequestId ?? null,
        errorCode: c.errorCode ?? null,
        message: c.message,
      };
      traceByProvider.set(c.providerId, trace);
      return trace;
    });

    // 2. Collect multi-provider traceability observations
    const traceability: Record<string, ProviderFieldObservation[]> = {};
    const recordObservation = (
      field: string,
      c: ProviderContributionPayload,
      value: string | number | boolean | null | undefined
    ) => {
      if (value === null || value === undefined) return;
      if (typeof value === 'string' && !value.trim()) return;
      const trace = traceByProvider.get(c.providerId);
      if (!trace) return;
      if (!traceability[field]) traceability[field] = [];
      traceability[field].push({
        providerId: c.providerId,
        providerName: c.providerName,
        value,
        consultedAt: c.consultedAt,
        updatedAt: c.updatedAt ?? c.consultedAt,
        verificationStatus: trace.status,
      });
    };

    const placContribution = contributions.find((c) => c.providerId === 'placapi') ?? null;
    const verifikContribution = contributions.find((c) => c.providerId === 'verifik') ?? null;
    const placBundle = placContribution?.placApiBundle ?? null;
    const verifikBlock = verifikContribution?.verifikBlock ?? null;

    // Record observations from PlacAPI
    if (placContribution && placBundle) {
      const v = placBundle.vehicle;
      recordObservation('brand', placContribution, v.marca);
      recordObservation('line', placContribution, v.linea);
      recordObservation('modelYear', placContribution, v.modelo);
      recordObservation('color', placContribution, v.color);
      recordObservation('vehicleClass', placContribution, v.claseVehiculo);
      recordObservation('serviceType', placContribution, v.tipoServicio);
      recordObservation('bodywork', placContribution, v.carroceria);
      recordObservation('fuelType', placContribution, v.combustible);
      recordObservation('displacementCc', placContribution, v.cilindraje);
      recordObservation('vehicleStatus', placContribution, v.estadoVehiculo);
      recordObservation('initialRegistrationDate', placContribution, v.fechaMatricula);
      recordObservation('transitAuthority', placContribution, v.organismoTransito);
      recordObservation('maskedVin', placContribution, v.maskedVin);
      recordObservation('soatExpiryDate', placContribution, placBundle.soat.vigente?.fechaVencimiento);
      recordObservation('rtmExpiryDate', placContribution, placBundle.rtm.vigente?.fechaVencimiento);

      const placOwnersCount =
        placBundle.traspaso?.historicoPropietarios ?? placBundle.antecedentes.historicoPropietarios ?? null;
      recordObservation('ownersCount', placContribution, placOwnersCount);
      if (placBundle.traspaso && placBundle.traspaso.traspasosCount > 0) {
        recordObservation('ownershipChangesCount', placContribution, placBundle.traspaso.traspasosCount);
      }

      if (placBundle.traspaso?.tienePrendas !== null && placBundle.traspaso?.tienePrendas !== undefined) {
        recordObservation('hasActivePledge', placContribution, placBundle.traspaso.tienePrendas);
      } else if (placBundle.antecedentes.prendas.length > 0) {
        recordObservation('hasActivePledge', placContribution, true);
      }

      if (placBundle.antecedentes.resumen !== null || placBundle.antecedentes.embargos.length > 0) {
        recordObservation('hasEmbargoes', placContribution, placBundle.antecedentes.embargos.length > 0);
      }
      if (placBundle.antecedentes.reportesHurto !== null) {
        recordObservation('hasTheftReport', placContribution, Boolean(placBundle.antecedentes.reportesHurto));
      }
      recordObservation('commercialValueCop', placContribution, placBundle.fasecolda.valorComercial);
      recordObservation('taxesUpToDate', placContribution, placBundle.impuesto.alDia);
      if (placBundle.simit.status !== null || placBundle.simit.comparendos.length > 0) {
        recordObservation('finesCount', placContribution, placBundle.simit.comparendos.length);
      }
      if (placBundle.siniestros.available) {
        recordObservation('accidentsClaimsCount', placContribution, placBundle.siniestros.totalReclamaciones);
      }
    }

    // Record observations from Verifik
    if (verifikContribution && verifikBlock?.available) {
      recordObservation('ownersCount', verifikContribution, verifikBlock.ownersCount);
      recordObservation('ownershipChangesCount', verifikContribution, verifikBlock.ownershipChangesCount);
      if (verifikBlock.hasActivePledge !== null) {
        recordObservation('hasActivePledge', verifikContribution, verifikBlock.hasActivePledge);
      }
    }

    // Record observations from any dynamically registered future providers (genericPatch)
    for (const c of contributions) {
      if (!c.ok || !c.genericPatch) continue;
      const gp = c.genericPatch;
      if (gp.identity) {
        for (const [k, val] of Object.entries(gp.identity)) {
          recordObservation(k, c, val as string | number | null | undefined);
        }
      }
      if (gp.soat?.expiryDate) recordObservation('soatExpiryDate', c, gp.soat.expiryDate);
      if (gp.rtm?.expiryDate) recordObservation('rtmExpiryDate', c, gp.rtm.expiryDate);
      if (gp.ownersCount !== undefined && gp.ownersCount !== null) {
        recordObservation('ownersCount', c, gp.ownersCount);
      }
      if (gp.ownershipChangesCount !== undefined && gp.ownershipChangesCount !== null) {
        recordObservation('ownershipChangesCount', c, gp.ownershipChangesCount);
      }
      if (gp.pledges?.explicitlyConfirmed && gp.pledges.activePledge !== null) {
        recordObservation('hasActivePledge', c, gp.pledges.activePledge);
      }
      if (gp.liensAndEmbargoes?.explicitlyConfirmed) {
        recordObservation('hasEmbargoes', c, gp.liensAndEmbargoes.embargoesCount > 0);
      }
      if (gp.theftReport?.explicitlyConfirmed) {
        recordObservation('hasTheftReport', c, gp.theftReport.hasTheftReport);
      }
      if (gp.fines?.explicitlyConfirmed) {
        recordObservation('finesCount', c, gp.fines.comparendosCount);
      }
      if (gp.accidents?.explicitlyConfirmed) {
        recordObservation('accidentsClaimsCount', c, gp.accidents.claimsCount);
      }
      if (gp.commercialValuation?.commercialValueCop !== null && gp.commercialValuation?.commercialValueCop !== undefined) {
        recordObservation('commercialValueCop', c, gp.commercialValuation.commercialValueCop);
      }
      if (gp.taxes?.upToDate !== null && gp.taxes?.upToDate !== undefined) {
        recordObservation('taxesUpToDate', c, gp.taxes.upToDate);
      }
    }

    // 3. Detect cross-provider inconsistencies
    const inconsistencies = detectCrossProviderInconsistencies({
      traceability,
      fieldLabels: FIELD_LABELS,
      authoritativeOrderByField: AUTHORITATIVE_ORDER_BY_FIELD,
      riskFields: RISK_CONSERVATIVE_FIELDS,
      detectedAt: consultedAt,
    });

    // Helper: pick best scalar value for an identity field across PlacApi and future providers
    const pickBestContributionForCapability = (
      cap: VehicleIntelligenceCapability
    ): ProviderContributionPayload | null => {
      const candidates = contributions.filter((c) => c.capabilities.includes(cap));
      if (candidates.length === 0) return null;
      const okCandidates = candidates.filter((c) => c.ok);
      if (okCandidates.length > 0) return okCandidates[0];
      const errored = candidates.find((c) => traceByProvider.get(c.providerId)?.status === 'query_error');
      return errored ?? candidates[0];
    };

    const resolveScalarField = <T extends string | number>(
      field: string,
      capability: VehicleIntelligenceCapability,
      extractFromContribution: (c: ProviderContributionPayload) => T | null | undefined
    ): AttributedDatum<T> => {
      const preferredOrder = AUTHORITATIVE_ORDER_BY_FIELD[field] ?? [];
      const capable = contributions.filter((c) => c.capabilities.includes(capability));

      // Try preferred providers with non-empty values first
      const sortedCapable = [...capable].sort((a, b) => {
        const idxA = preferredOrder.indexOf(a.providerId);
        const idxB = preferredOrder.indexOf(b.providerId);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return 0;
      });

      for (const c of sortedCapable) {
        if (!c.ok) continue;
        const val = extractFromContribution(c);
        if (val !== null && val !== undefined && (typeof val !== 'string' || val.trim().length > 0)) {
          const trace = traceByProvider.get(c.providerId)!;
          return makeAttributedDatum<T>({
            value: val,
            source: c.providerId,
            sourceLabel: c.providerName,
            consultedAt: c.consultedAt,
            updatedAt: c.updatedAt,
            providerStatus: trace.status,
            providerConfigured: c.configured,
            retentionPolicyDays: c.retention.maxRetentionDays,
          });
        }
      }

      // No provider supplied a value — determine exact reason (query_error vs unavailable)
      const fallback = pickBestContributionForCapability(capability);
      if (!fallback) {
        return makeAttributedDatum<T>({
          value: null,
          source: null,
          sourceLabel: 'Sin proveedor registrado',
          consultedAt,
          updatedAt: null,
          providerStatus: 'unavailable',
          providerConfigured: false,
          retentionPolicyDays: null,
        });
      }
      const trace = traceByProvider.get(fallback.providerId)!;
      return makeAttributedDatum<T>({
        value: null,
        source: fallback.providerId,
        sourceLabel: fallback.providerName,
        consultedAt: fallback.consultedAt,
        updatedAt: fallback.updatedAt,
        providerStatus: trace.status,
        providerConfigured: fallback.configured,
        retentionPolicyDays: fallback.retention.maxRetentionDays,
        reason: trace.status === 'query_error' ? fallback.message : undefined,
      });
    };

    // 4. Build Unified Identity Section
    const identity = {
      plate: makeAttributedDatum<string>({
        value: plate,
        source: placBundle ? 'placapi' : verifikBlock?.available ? 'verifik' : contributions[0]?.providerId ?? null,
        sourceLabel: placBundle ? 'PlacAPI' : verifikBlock?.available ? 'Verifik' : 'Consulta Troppa',
        consultedAt,
        updatedAt: consultedAt,
        providerStatus: 'verified',
        providerConfigured: true,
        retentionPolicyDays: 30,
      }),
      brand: resolveScalarField('brand', 'technical_specs', (c) => c.genericPatch?.identity?.brand ?? c.placApiBundle?.vehicle.marca),
      line: resolveScalarField('line', 'technical_specs', (c) => c.genericPatch?.identity?.line ?? c.placApiBundle?.vehicle.linea),
      modelYear: resolveScalarField('modelYear', 'technical_specs', (c) => c.genericPatch?.identity?.modelYear ?? c.placApiBundle?.vehicle.modelo),
      color: resolveScalarField('color', 'technical_specs', (c) => c.genericPatch?.identity?.color ?? c.placApiBundle?.vehicle.color),
      vehicleClass: resolveScalarField('vehicleClass', 'technical_specs', (c) => c.genericPatch?.identity?.vehicleClass ?? c.placApiBundle?.vehicle.claseVehiculo),
      serviceType: resolveScalarField('serviceType', 'technical_specs', (c) => c.genericPatch?.identity?.serviceType ?? c.placApiBundle?.vehicle.tipoServicio),
      bodywork: resolveScalarField('bodywork', 'technical_specs', (c) => c.genericPatch?.identity?.bodywork ?? c.placApiBundle?.vehicle.carroceria),
      fuelType: resolveScalarField('fuelType', 'technical_specs', (c) => c.genericPatch?.identity?.fuelType ?? c.placApiBundle?.vehicle.combustible),
      displacementCc: resolveScalarField('displacementCc', 'technical_specs', (c) => c.genericPatch?.identity?.displacementCc ?? c.placApiBundle?.vehicle.cilindraje),
      vehicleStatus: resolveScalarField('vehicleStatus', 'runt', (c) => c.genericPatch?.identity?.vehicleStatus ?? c.placApiBundle?.vehicle.estadoVehiculo),
      initialRegistrationDate: resolveScalarField('initialRegistrationDate', 'runt', (c) => c.genericPatch?.identity?.initialRegistrationDate ?? c.placApiBundle?.vehicle.fechaMatricula),
      transitAuthority: resolveScalarField('transitAuthority', 'runt', (c) => c.genericPatch?.identity?.transitAuthority ?? c.placApiBundle?.vehicle.organismoTransito),
      maskedVin: resolveScalarField('maskedVin', 'runt', (c) => c.genericPatch?.identity?.maskedVin ?? c.placApiBundle?.vehicle.maskedVin),
    };

    // 5. Build Unified Documents Section (SOAT, RTM, Driver License)
    const soatContribution =
      contributions.find((c) => c.ok && c.genericPatch?.soat) ??
      (placContribution?.ok && placBundle && (placBundle.soat.vigente || placBundle.soat.historico.length > 0)
        ? placContribution
        : pickBestContributionForCapability('soat'));
    const soatTrace = soatContribution ? traceByProvider.get(soatContribution.providerId) : null;
    const soatValue = soatContribution?.ok
      ? soatContribution.genericPatch?.soat ??
        (placBundle && (placBundle.soat.vigente || placBundle.soat.historico.length > 0)
          ? {
              policyNumber: placBundle.soat.vigente?.numeroPoliza ?? null,
              insurer: placBundle.soat.vigente?.aseguradora ?? null,
              startDate: placBundle.soat.vigente?.fechaInicio ?? null,
              expiryDate: placBundle.soat.vigente?.fechaVencimiento ?? null,
              state: placBundle.soat.vigente?.estado ?? null,
              historyCount: placBundle.soat.historico.length,
            }
          : null)
      : null;

    const rtmContribution =
      contributions.find((c) => c.ok && c.genericPatch?.rtm) ??
      (placContribution?.ok && placBundle && (placBundle.rtm.vigente || placBundle.rtm.historico.length > 0 || placBundle.rtm.exento === true)
        ? placContribution
        : pickBestContributionForCapability('rtm'));
    const rtmTrace = rtmContribution ? traceByProvider.get(rtmContribution.providerId) : null;
    const rtmValue = rtmContribution?.ok
      ? rtmContribution.genericPatch?.rtm ??
        (placBundle && (placBundle.rtm.vigente || placBundle.rtm.historico.length > 0 || placBundle.rtm.exento === true)
          ? {
              certificateNumber: placBundle.rtm.vigente?.numeroCertificado ?? null,
              cdaName: placBundle.rtm.vigente?.cda ?? null,
              issueDate: placBundle.rtm.vigente?.fechaExpedicion ?? null,
              expiryDate: placBundle.rtm.vigente?.fechaVencimiento ?? null,
              state: placBundle.rtm.vigente?.estado ?? null,
              exempt: placBundle.rtm.exento ?? null,
              historyCount: placBundle.rtm.historico.length,
            }
          : null)
      : null;

    const licContribution = pickBestContributionForCapability('driver_license');
    const licTrace = licContribution ? traceByProvider.get(licContribution.providerId) : null;
    const licError = placBundle?.licencia.errorCode || placBundle?.licencia.errorMessage;
    const licValue =
      placContribution?.ok && placBundle?.licencia.encontrada
        ? {
            found: true,
            state: placBundle.licencia.estado,
            expiryDate: placBundle.licencia.fechaVencimiento,
            categoriesCount: placBundle.licencia.categorias.length,
          }
        : null;

    const documents = {
      soat: makeAttributedDatum({
        value: soatValue,
        source: soatContribution?.providerId ?? null,
        sourceLabel: soatContribution?.providerName ?? 'Sin proveedor SOAT',
        consultedAt: soatContribution?.consultedAt ?? consultedAt,
        updatedAt: soatContribution?.updatedAt ?? null,
        providerStatus: soatTrace?.status ?? 'unavailable',
        providerConfigured: soatContribution?.configured ?? false,
        retentionPolicyDays: soatContribution?.retention.maxRetentionDays ?? null,
        reason: soatTrace?.status === 'query_error' ? soatContribution?.message : undefined,
      }),
      rtm: makeAttributedDatum({
        value: rtmValue,
        source: rtmContribution?.providerId ?? null,
        sourceLabel: rtmContribution?.providerName ?? 'Sin proveedor RTM',
        consultedAt: rtmContribution?.consultedAt ?? consultedAt,
        updatedAt: rtmContribution?.updatedAt ?? null,
        providerStatus: rtmTrace?.status ?? 'unavailable',
        providerConfigured: rtmContribution?.configured ?? false,
        retentionPolicyDays: rtmContribution?.retention.maxRetentionDays ?? null,
        reason: rtmTrace?.status === 'query_error' ? rtmContribution?.message : undefined,
      }),
      driverLicense: makeAttributedDatum({
        value: licValue,
        source: licContribution?.providerId ?? null,
        sourceLabel: licContribution?.providerName ?? 'Sin proveedor de licencias',
        consultedAt: licContribution?.consultedAt ?? consultedAt,
        updatedAt: licContribution?.updatedAt ?? null,
        providerStatus: licError ? 'query_error' : licTrace?.status ?? 'unavailable',
        providerConfigured: licContribution?.configured ?? false,
        retentionPolicyDays: licContribution?.retention.maxRetentionDays ?? null,
        reason: licError ? placBundle?.licencia.errorMessage ?? 'Error consultando licencia' : undefined,
      }),
    };

    // 6. Build Obligations Section (Fines with STRICT non-empty-is-not-clear rule, Taxes, Valuation, Pico y Placa)
    const finesGeneric = contributions.find((c) => c.ok && c.genericPatch?.fines);
    const finesSource = finesGeneric ?? pickBestContributionForCapability('fines_simit');
    const finesTrace = finesSource ? traceByProvider.get(finesSource.providerId) : null;
    const simitNotice = placBundle?.sourceNotices?.find((n) => n.source.toLowerCase().includes('simit'));
    const placSimitConfirmed = Boolean(
      placContribution?.ok &&
        placBundle &&
        !simitNotice &&
        (placBundle.simit.status !== null ||
          placBundle.simit.comparendos.length > 0 ||
          placBundle.simit.totalDeuda > 0)
    );
    const finesStatus: IntelligenceVerificationStatus =
      finesGeneric
        ? traceByProvider.get(finesGeneric.providerId)!.status
        : simitNotice
          ? 'query_error'
          : finesTrace?.status ?? 'unavailable';

    const finesAssessment = evaluateRiskDomain({
      domainLabel: 'multas y comparendos SIMIT',
      source: finesSource?.providerId ?? null,
      sourceLabel: finesSource?.providerName ?? 'SIMIT',
      consultedAt: finesSource?.consultedAt ?? consultedAt,
      updatedAt: finesSource?.updatedAt ?? null,
      providerConfigured: finesSource?.configured ?? false,
      providerStatus: finesStatus,
      explicitlyConfirmed: finesGeneric ? finesGeneric.genericPatch!.fines!.explicitlyConfirmed : placSimitConfirmed,
      recordsCount: finesGeneric
        ? finesGeneric.genericPatch!.fines!.comparendosCount
        : placSimitConfirmed && placBundle
          ? placBundle.simit.comparendos.length
          : null,
      hasPositiveRiskSignal: finesGeneric
        ? finesGeneric.genericPatch!.fines!.comparendosCount > 0 || finesGeneric.genericPatch!.fines!.totalDebtCop > 0
        : Boolean(
            placBundle &&
              (placBundle.simit.comparendos.length > 0 ||
                placBundle.simit.totalDeuda > 0 ||
                placBundle.simit.status === 'danger')
          ),
      detail: finesGeneric
        ? {
            totalDebtCop: finesGeneric.genericPatch!.fines!.totalDebtCop,
            comparendosCount: finesGeneric.genericPatch!.fines!.comparendosCount,
            paymentAgreementsCount: finesGeneric.genericPatch!.fines!.paymentAgreementsCount,
            simitStatus: finesGeneric.genericPatch!.fines!.simitStatus,
          }
        : placSimitConfirmed && placBundle
          ? {
              totalDebtCop: placBundle.simit.totalDeuda,
              comparendosCount: placBundle.simit.comparendos.length,
              paymentAgreementsCount: placBundle.simit.acuerdosPago.length,
              simitStatus: placBundle.simit.status,
            }
          : null,
      retentionPolicyDays: finesSource?.retention.maxRetentionDays ?? null,
      errorMessage: simitNotice?.message ?? (finesStatus === 'query_error' ? finesSource?.message : null),
    });

    const taxesGeneric = contributions.find((c) => c.ok && c.genericPatch?.taxes);
    const taxesSource = taxesGeneric ?? pickBestContributionForCapability('taxes');
    const taxesTrace = taxesSource ? traceByProvider.get(taxesSource.providerId) : null;
    const taxesNotice = placBundle?.sourceNotices?.find((n) => n.source.toLowerCase().includes('impuesto'));
    const taxesValue = taxesGeneric
      ? taxesGeneric.genericPatch!.taxes!
      : placContribution?.ok &&
          placBundle &&
          (placBundle.impuesto.alDia !== null ||
            placBundle.impuesto.vigenciasPendientes.length > 0 ||
            (placBundle.impuesto.anios?.length ?? 0) > 0)
        ? {
            upToDate: placBundle.impuesto.alDia,
            department: placBundle.impuesto.departamento,
            pendingYears: placBundle.impuesto.vigenciasPendientes,
            pendingAmountCop: placBundle.impuesto.valorPendiente,
            dueDate: placBundle.impuesto.fechaLimite,
            discountDate: placBundle.impuesto.fechaDescuento,
          }
        : null;

    const valGeneric = contributions.find((c) => c.ok && c.genericPatch?.commercialValuation);
    const valSource = valGeneric ?? pickBestContributionForCapability('commercial_valuation');
    const valTrace = valSource ? traceByProvider.get(valSource.providerId) : null;
    const valValue = valGeneric
      ? valGeneric.genericPatch!.commercialValuation!
      : placContribution?.ok &&
          placBundle &&
          (placBundle.fasecolda.valorComercial !== null || placBundle.fasecolda.codigo !== null)
        ? {
            fasecoldaCode: placBundle.fasecolda.codigo,
            commercialValueCop: placBundle.fasecolda.valorComercial,
            reference: placBundle.fasecolda.referencia,
            validityYear: placBundle.fasecolda.vigencia,
          }
        : null;

    const picoSource = pickBestContributionForCapability('pico_y_placa');
    const picoTrace = picoSource ? traceByProvider.get(picoSource.providerId) : null;
    const picoValue =
      placContribution?.ok &&
      placBundle &&
      (placBundle.picoYPlaca.aplicaHoy !== null || placBundle.picoYPlaca.ciudades.length > 0)
        ? {
            city: placBundle.picoYPlaca.ubicacion?.ciudad ?? placBundle.picoYPlaca.ciudades[0]?.ciudad ?? null,
            appliesToday: placBundle.picoYPlaca.aplicaHoy,
            canCirculateToday: placBundle.picoYPlaca.puedeCircularHoy,
            schedule: placBundle.picoYPlaca.horario,
            detail: placBundle.picoYPlaca.detalle,
          }
        : null;

    const obligations = {
      fines: finesAssessment,
      taxes: makeAttributedDatum({
        value: taxesValue,
        source: taxesSource?.providerId ?? null,
        sourceLabel: taxesSource?.providerName ?? 'Hacienda Departamental',
        consultedAt: taxesSource?.consultedAt ?? consultedAt,
        updatedAt: taxesSource?.updatedAt ?? null,
        providerStatus: taxesNotice ? 'query_error' : taxesTrace?.status ?? 'unavailable',
        providerConfigured: taxesSource?.configured ?? false,
        retentionPolicyDays: taxesSource?.retention.maxRetentionDays ?? null,
        reason: taxesNotice?.message ?? (taxesTrace?.status === 'query_error' ? taxesSource?.message : undefined),
      }),
      commercialValuation: makeAttributedDatum({
        value: valValue,
        source: valSource?.providerId ?? null,
        sourceLabel: valSource?.providerName ?? 'Fasecolda',
        consultedAt: valSource?.consultedAt ?? consultedAt,
        updatedAt: valSource?.updatedAt ?? null,
        providerStatus: valTrace?.status ?? 'unavailable',
        providerConfigured: valSource?.configured ?? false,
        retentionPolicyDays: valSource?.retention.maxRetentionDays ?? null,
        reason: valTrace?.status === 'query_error' ? valSource?.message : undefined,
      }),
      picoYPlaca: makeAttributedDatum({
        value: picoValue,
        source: picoSource?.providerId ?? null,
        sourceLabel: picoSource?.providerName ?? 'Pico y Placa',
        consultedAt: picoSource?.consultedAt ?? consultedAt,
        updatedAt: picoSource?.updatedAt ?? null,
        providerStatus: picoTrace?.status ?? 'unavailable',
        providerConfigured: picoSource?.configured ?? false,
        retentionPolicyDays: picoSource?.retention.maxRetentionDays ?? null,
      }),
    };

    // 7. Build History & Risks Section (Accidents, Embargoes, Pledges, Theft, Transfer, Ownership)
    const accGeneric = contributions.find((c) => c.ok && c.genericPatch?.accidents);
    const accSource = accGeneric ?? pickBestContributionForCapability('accidents_claims');
    const accTrace = accSource ? traceByProvider.get(accSource.providerId) : null;
    const placSiniestrosFailed = Boolean(
      placBundle && !placBundle.siniestros.available && (placBundle.siniestros.errorCode || placBundle.siniestros.errorMessage)
    );
    const accStatus: IntelligenceVerificationStatus =
      accGeneric
        ? traceByProvider.get(accGeneric.providerId)!.status
        : placSiniestrosFailed
          ? 'query_error'
          : accTrace?.status ?? 'unavailable';

    const accidentsAndClaims = evaluateRiskDomain({
      domainLabel: 'siniestros y pérdidas totales',
      source: accSource?.providerId ?? null,
      sourceLabel: accSource?.providerName ?? 'Aseguradoras / Siniestros',
      consultedAt: accSource?.consultedAt ?? consultedAt,
      updatedAt: accSource?.updatedAt ?? null,
      providerConfigured: accSource?.configured ?? false,
      providerStatus: accStatus,
      explicitlyConfirmed: accGeneric
        ? accGeneric.genericPatch!.accidents!.explicitlyConfirmed
        : Boolean(placContribution?.ok && placBundle?.siniestros.available),
      recordsCount: accGeneric
        ? accGeneric.genericPatch!.accidents!.claimsCount
        : placBundle?.siniestros.available
          ? placBundle.siniestros.totalReclamaciones
          : null,
      hasPositiveRiskSignal: accGeneric
        ? accGeneric.genericPatch!.accidents!.claimsCount > 0 || accGeneric.genericPatch!.accidents!.totalLoss === true
        : Boolean(
            placBundle?.siniestros.available &&
              (placBundle.siniestros.totalReclamaciones > 0 || placBundle.siniestros.perdidaTotal === true)
          ),
      detail: accGeneric
        ? {
            totalLoss: accGeneric.genericPatch!.accidents!.totalLoss,
            claimsCount: accGeneric.genericPatch!.accidents!.claimsCount,
          }
        : placBundle?.siniestros.available
          ? {
              totalLoss: placBundle.siniestros.perdidaTotal,
              claimsCount: placBundle.siniestros.totalReclamaciones,
            }
          : null,
      retentionPolicyDays: accSource?.retention.maxRetentionDays ?? null,
      errorMessage:
        placSiniestrosFailed
          ? placBundle?.siniestros.errorMessage ?? 'Fuente de siniestros sin respuesta.'
          : accStatus === 'query_error'
            ? accSource?.message
            : null,
    });

    const liensGeneric = contributions.find((c) => c.ok && c.genericPatch?.liensAndEmbargoes);
    const liensSource = liensGeneric ?? pickBestContributionForCapability('liens_embargoes');
    const liensTrace = liensSource ? traceByProvider.get(liensSource.providerId) : null;
    const placLiensConfirmed = Boolean(
      placContribution?.ok &&
        placBundle &&
        (placBundle.antecedentes.embargos.length > 0 ||
          Boolean(placBundle.antecedentes.resumen && placBundle.antecedentes.resumen.trim().length > 0) ||
          placBundle.traspaso?.tieneGravamenes !== undefined)
    );

    const liensAndEmbargoes = evaluateRiskDomain({
      domainLabel: 'embargos y limitaciones judiciales',
      source: liensSource?.providerId ?? null,
      sourceLabel: liensSource?.providerName ?? 'RUNT Antecedentes',
      consultedAt: liensSource?.consultedAt ?? consultedAt,
      updatedAt: liensSource?.updatedAt ?? null,
      providerConfigured: liensSource?.configured ?? false,
      providerStatus: liensTrace?.status ?? 'unavailable',
      explicitlyConfirmed: liensGeneric
        ? liensGeneric.genericPatch!.liensAndEmbargoes!.explicitlyConfirmed
        : placLiensConfirmed,
      recordsCount: liensGeneric
        ? liensGeneric.genericPatch!.liensAndEmbargoes!.embargoesCount
        : placLiensConfirmed && placBundle
          ? placBundle.antecedentes.embargos.length
          : null,
      hasPositiveRiskSignal: liensGeneric
        ? liensGeneric.genericPatch!.liensAndEmbargoes!.embargoesCount > 0
        : Boolean(
            placBundle &&
              (placBundle.antecedentes.embargos.length > 0 ||
                placBundle.traspaso?.tieneGravamenes === true)
          ),
      detail: liensGeneric
        ? {
            embargoesCount: liensGeneric.genericPatch!.liensAndEmbargoes!.embargoesCount,
            summary: liensGeneric.genericPatch!.liensAndEmbargoes!.summary,
          }
        : placLiensConfirmed && placBundle
          ? {
              embargoesCount: placBundle.antecedentes.embargos.length,
              summary: placBundle.antecedentes.resumen || null,
            }
          : null,
      retentionPolicyDays: liensSource?.retention.maxRetentionDays ?? null,
      errorMessage: liensTrace?.status === 'query_error' ? liensSource?.message : null,
    });

    // Pledges: combine conservatively across Verifik, PlacAPI, and any future RGM adapter
    const pledgeGeneric = contributions.find((c) => c.ok && c.genericPatch?.pledges);
    const activePledgeDescriptions: string[] = [];
    if (placBundle) {
      for (const p of placBundle.antecedentes.prendas) {
        if (p.trim()) activePledgeDescriptions.push(p.trim());
      }
    }
    if (verifikBlock?.available) {
      for (const p of verifikBlock.pledgesHistory) {
        if (p.active === true) {
          const desc = [p.financialEntity, p.status].filter(Boolean).join(' · ');
          if (desc && !activePledgeDescriptions.some((d) => d.toLowerCase() === desc.toLowerCase())) {
            activePledgeDescriptions.push(desc);
          }
        }
      }
    }
    if (pledgeGeneric?.genericPatch?.pledges?.activeDescriptions) {
      for (const d of pledgeGeneric.genericPatch.pledges.activeDescriptions) {
        if (d.trim() && !activePledgeDescriptions.some((x) => x.toLowerCase() === d.trim().toLowerCase())) {
          activePledgeDescriptions.push(d.trim());
        }
      }
    }

    const pledgeConfirmedSources = [
      verifikBlock?.available && verifikBlock.hasActivePledge !== null ? verifikContribution : null,
      placContribution?.ok &&
      placBundle &&
      (placBundle.antecedentes.prendas.length > 0 ||
        placBundle.traspaso?.tienePrendas !== null && placBundle.traspaso?.tienePrendas !== undefined)
        ? placContribution
        : null,
      pledgeGeneric?.genericPatch?.pledges?.explicitlyConfirmed ? pledgeGeneric : null,
    ].filter((x): x is ProviderContributionPayload => x !== null);

    const primaryPledgeSource =
      pledgeConfirmedSources[0] ?? pickBestContributionForCapability('pledges');
    const primaryPledgeTrace = primaryPledgeSource
      ? traceByProvider.get(primaryPledgeSource.providerId)
      : null;

    const anyActivePledge =
      verifikBlock?.hasActivePledge === true ||
      placBundle?.traspaso?.tienePrendas === true ||
      (placBundle?.antecedentes.prendas.length ?? 0) > 0 ||
      pledgeGeneric?.genericPatch?.pledges?.activePledge === true;

    const totalPledgesCount = Math.max(
      activePledgeDescriptions.length,
      verifikBlock?.pledgesHistory.length ?? 0,
      pledgeGeneric?.genericPatch?.pledges?.pledgesCount ?? 0
    );

    const pledges = evaluateRiskDomain({
      domainLabel: 'prendas y garantías mobiliarias',
      source: primaryPledgeSource?.providerId ?? null,
      sourceLabel:
        pledgeConfirmedSources.length > 1
          ? pledgeConfirmedSources.map((s) => s.providerId).join(' + ')
          : primaryPledgeSource?.providerName ?? 'Prendas / RGM',
      consultedAt: primaryPledgeSource?.consultedAt ?? consultedAt,
      updatedAt: primaryPledgeSource?.updatedAt ?? null,
      providerConfigured: primaryPledgeSource?.configured ?? false,
      providerStatus: primaryPledgeTrace?.status ?? 'unavailable',
      explicitlyConfirmed: pledgeConfirmedSources.length > 0,
      recordsCount: pledgeConfirmedSources.length > 0 ? totalPledgesCount : null,
      hasPositiveRiskSignal: anyActivePledge,
      detail:
        pledgeConfirmedSources.length > 0
          ? {
              activePledge: anyActivePledge,
              pledgesCount: totalPledgesCount,
              activeDescriptions: activePledgeDescriptions,
            }
          : null,
      retentionPolicyDays: primaryPledgeSource?.retention.maxRetentionDays ?? null,
      errorMessage: primaryPledgeTrace?.status === 'query_error' ? primaryPledgeSource?.message : null,
    });

    // Theft Report: NEVER assume no theft unless explicitly verified
    const theftGeneric = contributions.find((c) => c.ok && c.genericPatch?.theftReport);
    const theftSource = theftGeneric ?? pickBestContributionForCapability('theft_report');
    const theftTrace = theftSource ? traceByProvider.get(theftSource.providerId) : null;
    const placTheftConfirmed = Boolean(
      placContribution?.ok &&
        placBundle &&
        placBundle.antecedentes.reportesHurto !== null &&
        placBundle.antecedentes.reportesHurto.trim().length > 0
    );
    const placTheftPositive = Boolean(
      placTheftConfirmed &&
        placBundle?.antecedentes.reportesHurto &&
        !/^(no|ninguno|sin reporte|sin novedad)/i.test(placBundle.antecedentes.reportesHurto.trim())
    );

    const theftReport = evaluateRiskDomain({
      domainLabel: 'reportes de hurto',
      source: theftSource?.providerId ?? null,
      sourceLabel: theftSource?.providerName ?? 'RUNT / Policía',
      consultedAt: theftSource?.consultedAt ?? consultedAt,
      updatedAt: theftSource?.updatedAt ?? null,
      providerConfigured: theftSource?.configured ?? false,
      providerStatus: theftTrace?.status ?? 'unavailable',
      explicitlyConfirmed: theftGeneric
        ? theftGeneric.genericPatch!.theftReport!.explicitlyConfirmed
        : placTheftConfirmed,
      recordsCount: theftGeneric
        ? theftGeneric.genericPatch!.theftReport!.hasTheftReport
          ? 1
          : 0
        : placTheftConfirmed
          ? placTheftPositive
            ? 1
            : 0
          : null,
      hasPositiveRiskSignal: theftGeneric
        ? theftGeneric.genericPatch!.theftReport!.hasTheftReport
        : placTheftPositive,
      detail: theftGeneric
        ? { reportText: theftGeneric.genericPatch!.theftReport!.reportText }
        : placTheftConfirmed && placBundle
          ? { reportText: placBundle.antecedentes.reportesHurto }
          : null,
      retentionPolicyDays: theftSource?.retention.maxRetentionDays ?? null,
      errorMessage: theftTrace?.status === 'query_error' ? theftSource?.message : null,
    });

    // Combined backward-compatible PlacAPI bundle (when PlacAPI succeeded)
    const combinedBundle: PlacApiFullBundle | null = placBundle
      ? verifikBlock
        ? mergeVerifikIntoPlacApiBundle({ ...placBundle, reportId }, verifikBlock)
        : { ...placBundle, reportId }
      : null;

    // Transfer eligibility
    const transferSource = pickBestContributionForCapability('transfer_eligibility');
    const transferTrace = transferSource ? traceByProvider.get(transferSource.providerId) : null;
    const transferObj = combinedBundle?.traspaso ?? placBundle?.traspaso ?? null;
    const transferEligibility = makeAttributedDatum({
      value: transferObj
        ? {
            eligible: transferObj.aptoTraspaso,
            blockers: transferObj.bloqueos,
            transfersCount: transferObj.traspasosCount,
          }
        : null,
      source: transferSource?.providerId ?? null,
      sourceLabel: transferSource?.providerName ?? 'RUNT Traspasos',
      consultedAt: transferSource?.consultedAt ?? consultedAt,
      updatedAt: transferSource?.updatedAt ?? null,
      providerStatus: transferTrace?.status ?? 'unavailable',
      providerConfigured: transferSource?.configured ?? false,
      retentionPolicyDays: transferSource?.retention.maxRetentionDays ?? null,
    });

    // Ownership History (prefer Verifik anonymized timeline; fall back gracefully to PlacAPI count if Verifik unavailable)
    const ownershipSource =
      verifikBlock?.available && verifikContribution
        ? verifikContribution
        : contributions.find((c) => c.ok && c.genericPatch?.ownersCount !== undefined && c.genericPatch.ownersCount !== null) ??
          (placContribution?.ok &&
          placBundle &&
          (placBundle.traspaso?.historicoPropietarios !== null ||
            placBundle.antecedentes.historicoPropietarios !== undefined)
            ? placContribution
            : pickBestContributionForCapability('ownership_history'));
    const ownershipTrace = ownershipSource ? traceByProvider.get(ownershipSource.providerId) : null;

    const ownershipValue =
      verifikBlock?.available
        ? {
            ownersCount: verifikBlock.ownersCount,
            ownershipChangesCount: verifikBlock.ownershipChangesCount,
            financingCount: verifikBlock.financingHistory.length,
            pledgesCount: verifikBlock.pledgesHistory.length,
            hasActivePledge: verifikBlock.hasActivePledge,
            privacyProtected: true as const,
            ownersTimeline: verifikBlock.ownersHistory.map((o) => ({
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
            })),
          }
        : ownershipSource?.ok && ownershipSource.genericPatch?.ownersCount !== undefined && ownershipSource.genericPatch.ownersCount !== null
          ? {
              ownersCount: ownershipSource.genericPatch.ownersCount,
              ownershipChangesCount:
                ownershipSource.genericPatch.ownershipChangesCount ??
                Math.max(0, ownershipSource.genericPatch.ownersCount - 1),
              financingCount: 0,
              pledgesCount: 0,
              hasActivePledge: ownershipSource.genericPatch.pledges?.activePledge ?? null,
              privacyProtected: true as const,
              ownersTimeline: [],
            }
          : placContribution?.ok &&
              placBundle &&
              (placBundle.traspaso?.historicoPropietarios !== null && placBundle.traspaso?.historicoPropietarios !== undefined ||
                placBundle.antecedentes.historicoPropietarios !== null && placBundle.antecedentes.historicoPropietarios !== undefined)
            ? {
                ownersCount:
                  placBundle.traspaso?.historicoPropietarios ??
                  placBundle.antecedentes.historicoPropietarios ??
                  null,
                ownershipChangesCount: placBundle.traspaso?.traspasosCount ?? null,
                financingCount: 0,
                pledgesCount: placBundle.antecedentes.prendas.length,
                hasActivePledge: placBundle.traspaso?.tienePrendas ?? (placBundle.antecedentes.prendas.length > 0 ? true : null),
                privacyProtected: true as const,
                ownersTimeline: [],
              }
            : null;

    const ownershipHistory = makeAttributedDatum({
      value: ownershipValue,
      source: ownershipSource?.providerId ?? null,
      sourceLabel: ownershipSource?.providerName ?? 'Historial de propietarios',
      consultedAt: ownershipSource?.consultedAt ?? consultedAt,
      updatedAt: ownershipSource?.updatedAt ?? null,
      providerStatus: ownershipTrace?.status ?? 'unavailable',
      providerConfigured: ownershipSource?.configured ?? false,
      retentionPolicyDays: ownershipSource?.retention.maxRetentionDays ?? null,
      reason: ownershipTrace?.status === 'query_error' ? ownershipSource?.message : undefined,
    });

    const historyAndRisks = {
      accidentsAndClaims,
      liensAndEmbargoes,
      pledges,
      theftReport,
      transferEligibility,
      ownershipHistory,
    };

    // 8. Compute Status Breakdown & Completeness (Partial Result Classification)
    const allStatuses: IntelligenceVerificationStatus[] = [
      identity.brand.verificationStatus,
      identity.line.verificationStatus,
      identity.modelYear.verificationStatus,
      identity.color.verificationStatus,
      identity.vehicleClass.verificationStatus,
      identity.serviceType.verificationStatus,
      identity.bodywork.verificationStatus,
      identity.fuelType.verificationStatus,
      identity.displacementCc.verificationStatus,
      identity.vehicleStatus.verificationStatus,
      documents.soat.verificationStatus,
      documents.rtm.verificationStatus,
      documents.driverLicense.verificationStatus,
      obligations.fines.verificationStatus,
      obligations.taxes.verificationStatus,
      obligations.commercialValuation.verificationStatus,
      obligations.picoYPlaca.verificationStatus,
      historyAndRisks.accidentsAndClaims.verificationStatus,
      historyAndRisks.liensAndEmbargoes.verificationStatus,
      historyAndRisks.pledges.verificationStatus,
      historyAndRisks.theftReport.verificationStatus,
      historyAndRisks.transferEligibility.verificationStatus,
      historyAndRisks.ownershipHistory.verificationStatus,
    ];

    const statusBreakdown: IntelligenceStatusBreakdown = {
      verified: 0,
      stale: 0,
      unavailable: 0,
      query_error: 0,
    };
    for (const s of allStatuses) {
      statusBreakdown[s] += 1;
    }

    const succeededProviders = providerTraces.filter(
      (p) => p.status === 'verified' || p.status === 'stale'
    );
    const failedOrUnavailableProviders = providerTraces.filter(
      (p) => p.status === 'query_error' || p.status === 'unavailable'
    );
    const hasSubSourceDegradation =
      statusBreakdown.query_error > 0 ||
      (placBundle?.sourceNotices?.length ?? 0) > 0;

    let completeness: IntelligenceCompleteness;
    if (succeededProviders.length === 0) {
      completeness = 'unavailable';
    } else if (failedOrUnavailableProviders.length > 0 || hasSubSourceDegradation) {
      completeness = 'partial';
    } else {
      completeness = 'complete';
    }

    const overallStatus: IntelligenceVerificationStatus =
      completeness === 'unavailable'
        ? providerTraces.some((p) => p.status === 'query_error')
          ? 'query_error'
          : 'unavailable'
        : succeededProviders.every((p) => p.status === 'stale')
          ? 'stale'
          : 'verified';

    // 9. Compute effective retention obeying the strictest contributing provider's terms
    const contributingRetentions = (succeededProviders.length > 0 ? contributions.filter((c) => c.ok) : contributions)
      .map((c) => ({
        providerId: c.providerId,
        retentionPolicyDays: c.retention.maxRetentionDays,
        expiresAt: computeProviderExpiryIso(c.retention.maxRetentionDays, c.consultedAt),
        policyNote: c.retention.policyNote,
      }));
    const effectiveRetentionDays =
      contributingRetentions.length > 0
        ? Math.min(...contributingRetentions.map((r) => r.retentionPolicyDays))
        : 30;
    const effectiveExpiresAt = computeProviderExpiryIso(effectiveRetentionDays, consultedAt);

    const latestUpdatedAt =
      providerTraces
        .map((p) => p.updatedAt)
        .filter((d): d is string => Boolean(d))
        .sort()
        .reverse()[0] ?? consultedAt;

    const intelligence: UnifiedVehicleIntelligence = {
      schemaVersion: '1.0',
      reportId,
      plate,
      consultedAt,
      updatedAt: latestUpdatedAt,
      completeness,
      isPartial: completeness === 'partial',
      overallStatus,
      statusBreakdown,
      providers: providerTraces,
      inconsistencies,
      traceability,
      retention: {
        effectiveRetentionDays,
        expiresAt: effectiveExpiresAt,
        byProvider: contributingRetentions,
      },
      identity,
      documents,
      obligations,
      historyAndRisks,
      thirdPartyPiiProtected: true,
    };

    if (combinedBundle) {
      combinedBundle.intelligence = intelligence;
    }

    return { intelligence, combinedBundle };
  }
}

export function createDefaultVehicleIntelligenceService(): VehicleIntelligenceService {
  return new VehicleIntelligenceService(
    [
      new PlacApiIntelligenceAdapter(),
      new VerifikIntelligenceAdapter(),
    ],
    vehicleQueryCacheService
  );
}

export const vehicleIntelligenceService = createDefaultVehicleIntelligenceService();
