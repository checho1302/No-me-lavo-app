import { auth } from '../firebase';
import type { PlacApiFullBundle } from '../utils/placapiFullTypes';
import type { PremiumVehicleHistoryReport } from '../utils/premiumVehicleHistoryLogic';
import type {
  DomainRefreshPolicy,
  ProviderQueryCacheRecord,
  RefreshTriggerMode,
  VehicleDataDomain,
  VehicleRefreshScheduleReport,
} from '../utils/providerQueryCacheLogic';
import type {
  ProviderRetentionTerms,
  UnifiedVehicleIntelligence,
  VehicleIntelligenceCapability,
  VehicleProviderId,
} from '../utils/vehicleIntelligenceTypes';
import type { ColombianDocumentType } from '../utils/vehicleLookupLogic';

export interface IntelligenceProviderCatalogEntry {
  id: VehicleProviderId;
  name: string;
  priority: number;
  capabilities: VehicleIntelligenceCapability[];
  configured: boolean;
  retention: ProviderRetentionTerms;
}

export interface IntelligenceProvidersCatalogResponse {
  service: 'VehicleIntelligenceService';
  schemaVersion: '1.0';
  generatedAt: string;
  providers: IntelligenceProviderCatalogEntry[];
}

export interface CachePoliciesCatalogResponse {
  service: 'VehicleQueryCacheService';
  schemaVersion: '1.0';
  generatedAt: string;
  policies: DomainRefreshPolicy[];
}

export interface VehicleCacheStatusResponse {
  ok: boolean;
  creditsConsumed: number;
  records: ProviderQueryCacheRecord[];
  schedule: VehicleRefreshScheduleReport | null;
}

export interface PremiumPdfReportClientMeta {
  reportNumber: string;
  fileName: string;
  plate: string;
  vehicleId: string;
  consultedAt?: string;
  generatedAt?: string;
  expiresAt: string;
  sizeBytes: number;
  sha256Hex: string;
  pageCount: number;
  status: 'pending' | 'processing' | 'completed' | 'partial' | 'failed';
  fileExists: boolean;
  verificationCode: string;
  verificationUrl: string;
  storagePath: string | null;
  storageBackend: 'firebase_storage' | 'server_private_vault' | 'ephemeral_session' | null;
  temporaryUrl: string | null;
  temporaryUrlExpiresAtMs?: number | null;
  isOfficialRuntCertificate: false;
  disclaimer: string;
}

export interface VerifyPremiumPdfAccessResponse {
  ok: boolean;
  exists: boolean;
  storagePath?: string | null;
  sizeBytes?: number;
  sha256Hex?: string | null;
  fileName?: string | null;
  temporaryUrl?: string | null;
  expiresAtMs?: number | null;
  error?: string;
}

export interface IntelligenceQueryResponse {
  ok: boolean;
  status: 'complete' | 'partial' | 'invalid_request' | 'unavailable' | 'rate_limited' | 'credits_exhausted';
  plate: string;
  maskedDocument: string;
  completeness: 'complete' | 'partial' | 'unavailable';
  isPartial: boolean;
  latencyMs: number;
  message: string;
  intelligence: UnifiedVehicleIntelligence | null;
  bundle: PlacApiFullBundle | null;
  pdfReport?: PremiumPdfReportClientMeta | null;
  queryCacheRecords?: ProviderQueryCacheRecord[];
  servedFromCache?: boolean;
  deduplicatedReason?: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  cooldownRemainingSeconds?: number;
}

export interface GeneratePremiumPdfResponse {
  ok: boolean;
  pdfReport?: PremiumPdfReportClientMeta;
  pdfBase64?: string;
  error?: string;
}

/**
 * Client-side in-flight coalescing map preventing duplicate concurrent HTTP requests
 * (e.g. rapid double-clicks or parallel mount calls) from burning duplicate provider credits.
 */
const inFlightIntelligenceQueries = new Map<string, Promise<IntelligenceQueryResponse>>();

function buildClientDedupeKey(params: {
  plate: string;
  vehicleId?: string;
  domain?: VehicleDataDomain;
  providerIds?: VehicleProviderId[];
  refresh?: boolean;
  triggerMode?: RefreshTriggerMode;
}): string {
  const normPlate = String(params.plate ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const providers = Array.isArray(params.providerIds)
    ? [...params.providerIds].sort().join(',')
    : 'all';
  return [
    normPlate,
    params.vehicleId ?? '',
    params.domain ?? 'full_intelligence',
    providers,
    params.refresh ? '1' : '0',
    params.triggerMode ?? 'default',
  ].join('|');
}

async function buildAuthHeaders(
  extraHeaders?: Record<string, string>
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(extraHeaders ?? {}),
  };
  if (!headers.Authorization) {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Allow unauthenticated status reads where permitted
    }
  }
  return headers;
}

export async function fetchIntelligenceProvidersCatalog(): Promise<IntelligenceProvidersCatalogResponse> {
  const res = await fetch('/api/v1/intelligence/providers', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`No se pudo consultar el catálogo de proveedores (${res.status}).`);
  }
  return (await res.json()) as IntelligenceProvidersCatalogResponse;
}

export async function fetchCachePoliciesCatalog(): Promise<CachePoliciesCatalogResponse> {
  const res = await fetch('/api/v1/intelligence/cache/policies', {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`No se pudo consultar las políticas de caché (${res.status}).`);
  }
  return (await res.json()) as CachePoliciesCatalogResponse;
}

/**
 * Inspects cached query records and scheduled refresh status on the server with ZERO credits consumed.
 */
export async function fetchVehicleCacheStatus(params: {
  vehicleId?: string;
  plate?: string;
  soatExpiryDate?: string | null;
  rtmExpiryDate?: string | null;
  authHeaders?: Record<string, string>;
}): Promise<VehicleCacheStatusResponse> {
  const headers = await buildAuthHeaders(params.authHeaders);
  const res = await fetch('/api/v1/intelligence/cache/status', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      vehicleId: params.vehicleId ?? '',
      plate: params.plate ?? '',
      soatExpiryDate: params.soatExpiryDate ?? null,
      rtmExpiryDate: params.rtmExpiryDate ?? null,
    }),
  });
  if (!res.ok) {
    return { ok: false, creditsConsumed: 0, records: [], schedule: null };
  }
  return (await res.json()) as VehicleCacheStatusResponse;
}

export async function queryVehicleIntelligence(params: {
  plate: string;
  docType?: ColombianDocumentType;
  docNumber?: string;
  primerApellido?: string;
  ciudad?: string;
  lat?: number | null;
  lng?: number | null;
  refresh?: boolean;
  providerIds?: VehicleProviderId[];
  vehicleId?: string;
  sideImageStoragePath?: string | null;
  domain?: VehicleDataDomain;
  triggerMode?: RefreshTriggerMode;
  linkedExpiryDateIso?: string | null;
  authHeaders?: Record<string, string>;
}): Promise<IntelligenceQueryResponse> {
  const dedupeKey = buildClientDedupeKey(params);
  const existingInFlight = inFlightIntelligenceQueries.get(dedupeKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const requestPromise = (async (): Promise<IntelligenceQueryResponse> => {
    const { authHeaders, ...bodyPayload } = params;
    const headers = await buildAuthHeaders(authHeaders);
    const res = await fetch('/api/v1/intelligence/query', {
      method: 'POST',
      headers,
      body: JSON.stringify(bodyPayload),
    });
    const data = (await res.json()) as IntelligenceQueryResponse;
    return data;
  })().finally(() => {
    inFlightIntelligenceQueries.delete(dedupeKey);
  });

  inFlightIntelligenceQueries.set(dedupeKey, requestPromise);
  return requestPromise;
}

export async function generatePremiumVehiclePdfOnServer(params: {
  report: PremiumVehicleHistoryReport;
  vehicleId?: string;
  sideImageStoragePath?: string | null;
  authHeaders?: Record<string, string>;
}): Promise<GeneratePremiumPdfResponse> {
  const headers = await buildAuthHeaders(params.authHeaders);
  const res = await fetch('/api/v1/reports/premium-pdf/generate', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      report: params.report,
      vehicleId: params.vehicleId || params.report.vehicleId || '',
      sideImageStoragePath: params.sideImageStoragePath ?? params.report.sideImageStoragePath ?? null,
    }),
  });
  const data = (await res.json()) as GeneratePremiumPdfResponse;
  if (!res.ok) {
    return {
      ok: false,
      error: data.error || `No fue posible generar el informe PDF (${res.status}).`,
    };
  }
  return data;
}

export async function verifyPremiumPdfAccess(params: {
  storagePath: string;
  authHeaders?: Record<string, string>;
}): Promise<VerifyPremiumPdfAccessResponse> {
  const headers = await buildAuthHeaders(params.authHeaders);
  const res = await fetch('/api/v1/reports/premium-pdf/access', {
    method: 'POST',
    headers,
    body: JSON.stringify({ storagePath: params.storagePath }),
  });
  try {
    const data = (await res.json()) as VerifyPremiumPdfAccessResponse;
    return data;
  } catch {
    return { ok: false, exists: false, error: 'No se pudo verificar la existencia del archivo PDF.' };
  }
}
