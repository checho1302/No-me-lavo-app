import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeStrictCacheExpiry,
  evaluateCacheEntryFreshness,
  getDomainRefreshPolicy,
  isCacheRecordExpired,
  resolveProviderEndpointCost,
  sanitizeProviderEndpointPath,
  type AuthorizedQueryResultSummary,
  type ProviderQueryCacheRecord,
  type RefreshTriggerMode,
  type VehicleDataDomain,
} from '../src/utils/providerQueryCacheLogic.ts';
import type {
  IntelligenceVerificationStatus,
  VehicleProviderId,
} from '../src/utils/vehicleIntelligenceTypes.ts';
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
} from './vehicleSecurity.ts';

// ============================================================================
// SERVER-SIDE INTELLIGENT QUERY CACHE & LEDGER SERVICE
// Supports PlacAPI, Verifik, and any future authorized provider without rebuild
// ============================================================================

const DEFAULT_CACHE_DIR = path.resolve(process.cwd(), '.nomelavo-data', 'query-cache');
const MAX_IN_MEMORY_ENTRIES = 600;
const MAX_LEDGER_RECORDS_PER_OWNER = 120;

interface StoredCacheEnvelope<TPayload = unknown> {
  cacheKey: string;
  record: ProviderQueryCacheRecord;
  payload: TPayload;
}

export interface IntelligentCacheExecutionParams<TPayload> {
  /** Authenticated user UID or verified caller ID (strictly isolates cache per user) */
  uid: string;
  /** Vehicle identifier in Troppa garage */
  vehicleId: string;
  /** Normalized Colombian plate */
  plate: string;
  /** Provider ID (placapi, verifik, or any future registered provider) */
  providerId: VehicleProviderId;
  providerName: string;
  /** Clean endpoint path (never includes credentials or raw PII) */
  endpoint: string;
  /** Independent vehicle data domain governing freshness, cooldown, and retention */
  domain: VehicleDataDomain;
  /** Contractual max retention days declared by the provider */
  providerMaxRetentionDays: number;
  /** Whether the provider contract allows scheduled background refresh */
  providerAllowsScheduled?: boolean;
  /** Optional linked expiry date (e.g., SOAT/RTM expiry ISO) for accelerated near-expiry refresh */
  linkedExpiryDateIso?: string | null;
  /** Trigger mode: initial (zero-credit open), manual, or scheduled */
  triggerMode?: RefreshTriggerMode;
  /** Explicit user refresh request (still protected by domain cooldown against repetitive spam) */
  refresh?: boolean;
  /** Optional unit cost override in COP per credit */
  unitCreditCostCop?: number;
  /** Ley 1581 consent version */
  consentVersion?: string;
  /** Optional deterministic timestamp override for testing */
  nowMs?: number;
  /** Upstream fetcher executed ONLY on cache miss / authorized refresh */
  fetcher: () => Promise<{
    ok: boolean;
    payload: TPayload;
    verificationStatus: IntelligenceVerificationStatus;
    authorizedResult: AuthorizedQueryResultSummary;
    sourceUpdatedAt?: string | null;
    creditsConsumed?: number | null;
    providerRequestId?: string | null;
    /** Set false if upstream had transient error that should not overwrite valid cache */
    cacheable?: boolean;
  }>;
}

export interface IntelligentCacheExecutionResult<TPayload> {
  payload: TPayload | null;
  record: ProviderQueryCacheRecord;
  servedFromCache: boolean;
  deduplicatedReason: 'none' | 'cache_hit' | 'in_flight_coalesced' | 'cooldown_guard';
  cooldownRemainingSeconds: number;
  skippedBySchedulePolicy?: boolean;
}

function normalizeOwnerScope(rawUid: string): string {
  const clean = String(rawUid ?? '')
    .trim()
    .replace(/^fb_/, '')
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return clean.slice(0, 128) || 'anonymous_caller';
}

function normalizePlate(rawPlate: string): string {
  return String(rawPlate ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 10);
}

function normalizeVehicleId(rawVehicleId: string): string {
  return String(rawVehicleId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
}

/**
 * Privacy-safe SHA-256 cache key scoped strictly to (ownerUid, vehicleId/plate, providerId, endpoint, domain).
 * Raw owner document numbers (cédulas) are NEVER included in cache keys, filenames, or stored records.
 */
export function buildProviderQueryCacheKey(parts: {
  uid: string;
  vehicleId?: string;
  plate: string;
  providerId: VehicleProviderId;
  endpoint: string;
  domain: VehicleDataDomain;
}): string {
  const scope = normalizeOwnerScope(parts.uid);
  const plate = normalizePlate(parts.plate);
  const vehId = normalizeVehicleId(parts.vehicleId ?? '');
  const endpoint = sanitizeProviderEndpointPath(parts.endpoint);
  const input = [scope, vehId || plate, plate, String(parts.providerId).trim().toLowerCase(), endpoint, parts.domain].join('|');
  return crypto.createHash('sha256').update(input).digest('hex');
}

export class VehicleQueryCacheService {
  private readonly cacheDir: string;
  private readonly persistToDisk: boolean;
  private readonly memoryCache = new Map<string, StoredCacheEnvelope>();
  private readonly inFlight = new Map<string, Promise<IntelligentCacheExecutionResult<unknown>>>();

  constructor(options?: { cacheDir?: string; persistToDisk?: boolean }) {
    this.cacheDir = path.resolve(options?.cacheDir ?? DEFAULT_CACHE_DIR);
    this.persistToDisk = options?.persistToDisk ?? true;
  }

  private resolveSafeDiskPath(cacheKey: string): string | null {
    if (!/^[a-f0-9]{64}$/.test(cacheKey)) return null;
    const candidate = path.resolve(this.cacheDir, `${cacheKey}.json`);
    if (!candidate.startsWith(this.cacheDir + path.sep)) {
      return null;
    }
    return candidate;
  }

  private readEnvelope<TPayload>(cacheKey: string, nowMs: number): StoredCacheEnvelope<TPayload> | null {
    const inMem = this.memoryCache.get(cacheKey);
    if (inMem) {
      if (isCacheRecordExpired(inMem.record.expiresAt, nowMs)) {
        this.deleteEnvelope(cacheKey);
        return null;
      }
      return inMem as StoredCacheEnvelope<TPayload>;
    }

    if (!this.persistToDisk) return null;
    const diskPath = this.resolveSafeDiskPath(cacheKey);
    if (!diskPath || !fs.existsSync(diskPath)) return null;

    try {
      const diskObj = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as
        | { version?: number; encrypted?: string }
        | StoredCacheEnvelope<TPayload>;
      let raw: StoredCacheEnvelope<TPayload> | null = null;
      if (
        diskObj &&
        typeof diskObj === 'object' &&
        'version' in diskObj &&
        diskObj.version === 2 &&
        typeof diskObj.encrypted === 'string'
      ) {
        const decrypted = decryptSensitiveValue(diskObj.encrypted);
        raw = decrypted ? (JSON.parse(decrypted) as StoredCacheEnvelope<TPayload>) : null;
      } else {
        raw = diskObj as StoredCacheEnvelope<TPayload>;
      }
      if (!raw || typeof raw !== 'object' || !raw.record) {
        this.deleteEnvelope(cacheKey);
        return null;
      }
      if (isCacheRecordExpired(raw.record.expiresAt, nowMs)) {
        this.deleteEnvelope(cacheKey);
        return null;
      }
      this.setInMemory(cacheKey, raw);
      return raw;
    } catch {
      this.deleteEnvelope(cacheKey);
      return null;
    }
  }

  private setInMemory(cacheKey: string, envelope: StoredCacheEnvelope): void {
    if (this.memoryCache.size >= MAX_IN_MEMORY_ENTRIES) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey) this.memoryCache.delete(oldestKey);
    }
    this.memoryCache.set(cacheKey, envelope);
  }

  private writeEnvelope<TPayload>(envelope: StoredCacheEnvelope<TPayload>): void {
    this.setInMemory(envelope.cacheKey, envelope);
    if (!this.persistToDisk) return;
    const diskPath = this.resolveSafeDiskPath(envelope.cacheKey);
    if (!diskPath) return;
    try {
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
      // AES-256-GCM encryption at rest (Ley 1581 protection for cached provider intelligence)
      const sealed = {
        version: 2,
        encrypted: encryptSensitiveValue(JSON.stringify(envelope)),
      };
      const tmpPath = `${diskPath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(sealed), 'utf8');
      fs.renameSync(tmpPath, diskPath);
    } catch {
      // Non-fatal in read-only or ephemeral containers
    }
  }

  private deleteEnvelope(cacheKey: string): void {
    this.memoryCache.delete(cacheKey);
    if (!this.persistToDisk) return;
    const diskPath = this.resolveSafeDiskPath(cacheKey);
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        fs.rmSync(diskPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  /**
   * Executes a provider query through the intelligent cache, enforcing:
   * - Immediate zero-credit serving from valid cache
   * - Per-domain independent refresh & retention policies
   * - Anti-repetition manual refresh cooldown guard
   * - Contractual scheduled-refresh eligibility gate
   * - Concurrent in-flight request deduplication (zero duplicate charges)
   * - Strict contractual & legal expiration pruning
   */
  async executeWithIntelligentCache<TPayload>(
    params: IntelligentCacheExecutionParams<TPayload>
  ): Promise<IntelligentCacheExecutionResult<TPayload>> {
    const nowMs = params.nowMs ?? Date.now();
    const uid = normalizeOwnerScope(params.uid);
    const vehicleId = normalizeVehicleId(params.vehicleId);
    const plate = normalizePlate(params.plate);
    const cleanEndpoint = sanitizeProviderEndpointPath(params.endpoint);
    const triggerMode: RefreshTriggerMode = params.triggerMode ?? (params.refresh ? 'manual' : 'initial');
    const policy = getDomainRefreshPolicy(params.domain);
    const providerAllowsScheduled = params.providerAllowsScheduled ?? policy.allowScheduledRefresh;

    const cacheKey = buildProviderQueryCacheKey({
      uid,
      vehicleId,
      plate,
      providerId: params.providerId,
      endpoint: cleanEndpoint,
      domain: params.domain,
    });

    const existing = this.readEnvelope<TPayload>(cacheKey, nowMs);

    // 1. Evaluate existing unexpired cache entry
    if (existing) {
      const freshness = evaluateCacheEntryFreshness(existing.record, {
        nowMs,
        linkedExpiryDateIso: params.linkedExpiryDateIso,
        providerAllowsScheduled,
      });

      // 1A. Normal / initial read (non-refresh): serve immediately with ZERO credits consumed!
      if (!params.refresh && triggerMode !== 'scheduled' && freshness.canServeWithoutCredits) {
        const cachedRecord: ProviderQueryCacheRecord = {
          ...existing.record,
          creditsConsumed: 0,
          queryCostCop: 0,
          servedFromCache: true,
          deduplicatedReason: 'cache_hit',
          triggerMode,
        };
        return {
          payload: existing.payload,
          record: cachedRecord,
          servedFromCache: true,
          deduplicatedReason: 'cache_hit',
          cooldownRemainingSeconds: freshness.cooldownRemainingSeconds,
        };
      }

      // 1B. Scheduled refresh: obey provider contract & schedule window strictly
      if (triggerMode === 'scheduled') {
        const canRunScheduled =
          policy.allowScheduledRefresh && providerAllowsScheduled && freshness.scheduledRefreshDue;
        if (!canRunScheduled) {
          const cachedRecord: ProviderQueryCacheRecord = {
            ...existing.record,
            creditsConsumed: 0,
            queryCostCop: 0,
            servedFromCache: true,
            deduplicatedReason: 'cache_hit',
            triggerMode: 'scheduled',
          };
          return {
            payload: existing.payload,
            record: cachedRecord,
            servedFromCache: true,
            deduplicatedReason: 'cache_hit',
            cooldownRemainingSeconds: freshness.cooldownRemainingSeconds,
            skippedBySchedulePolicy: !policy.allowScheduledRefresh || !providerAllowsScheduled,
          };
        }
      }

      // 1C. Manual refresh inside cooldown window while verified fresh data already exists:
      // prevent repetitive queries & accidental credit burn!
      if (params.refresh && triggerMode === 'manual' && freshness.withinManualCooldown) {
        const guardedRecord: ProviderQueryCacheRecord = {
          ...existing.record,
          creditsConsumed: 0,
          queryCostCop: 0,
          servedFromCache: true,
          deduplicatedReason: 'cooldown_guard',
          triggerMode: 'manual',
        };
        return {
          payload: existing.payload,
          record: guardedRecord,
          servedFromCache: true,
          deduplicatedReason: 'cooldown_guard',
          cooldownRemainingSeconds: freshness.cooldownRemainingSeconds,
        };
      }
    } else if (triggerMode === 'scheduled' && (!policy.allowScheduledRefresh || !providerAllowsScheduled)) {
      // Scheduled trigger on a manual-only provider/domain without cache: NEVER hit upstream automatically
      const nowIso = new Date(nowMs).toISOString();
      const expiry = computeStrictCacheExpiry({
        domain: params.domain,
        providerMaxRetentionDays: params.providerMaxRetentionDays,
        queriedAtIso: nowIso,
      });
      return {
        payload: null,
        record: {
          id: `qcache_${cacheKey.slice(0, 24)}`,
          uid,
          ownerId: uid,
          vehicleId,
          plate,
          providerId: params.providerId,
          providerName: params.providerName,
          endpoint: cleanEndpoint,
          domain: params.domain,
          authorizedResult: {
            reportId: 'scheduled_skipped',
            completeness: 'unavailable',
            summaryHeadline: 'Actualización programada no permitida por condiciones del proveedor.',
            recordsCount: 0,
            fieldsUpdated: [],
            hasAlerts: false,
            highlights: {},
          },
          queriedAt: nowIso,
          sourceUpdatedAt: null,
          verificationStatus: 'unavailable',
          creditsConsumed: 0,
          queryCostCop: 0,
          costCurrency: 'COP',
          expiresAt: expiry.expiresAt,
          retentionPolicyDays: expiry.retentionPolicyDays,
          staleAfterAt: expiry.staleAfterAt,
          triggerMode: 'scheduled',
          servedFromCache: false,
          deduplicatedReason: 'none',
          consentVersion: params.consentVersion ?? 'ley1581-v1',
        },
        servedFromCache: false,
        deduplicatedReason: 'none',
        cooldownRemainingSeconds: 0,
        skippedBySchedulePolicy: true,
      };
    }

    // 2. Concurrent in-flight request deduplication (coalesce simultaneous calls to zero extra charges)
    const activePromise = this.inFlight.get(cacheKey);
    if (activePromise) {
      const shared = (await activePromise) as IntelligentCacheExecutionResult<TPayload>;
      return {
        ...shared,
        servedFromCache: true,
        deduplicatedReason: 'in_flight_coalesced',
        record: {
          ...shared.record,
          creditsConsumed: 0,
          queryCostCop: 0,
          servedFromCache: true,
          deduplicatedReason: 'in_flight_coalesced',
        },
      };
    }

    // 3. Execute upstream provider fetch once and record all 10 mandatory audit/cache fields
    const executionPromise = (async (): Promise<IntelligentCacheExecutionResult<TPayload>> => {
      const fetched = await params.fetcher();
      const queriedAt = new Date(nowMs).toISOString();
      const expiry = computeStrictCacheExpiry({
        domain: params.domain,
        providerMaxRetentionDays: params.providerMaxRetentionDays,
        queriedAtIso: queriedAt,
      });

      const costInfo = resolveProviderEndpointCost(
        params.providerId,
        cleanEndpoint,
        fetched.creditsConsumed ?? (fetched.ok ? undefined : 0)
      );
      const effectiveCostCop =
        typeof params.unitCreditCostCop === 'number' && Number.isFinite(params.unitCreditCostCop)
          ? Math.max(0, Math.round(costInfo.creditsConsumed * params.unitCreditCostCop))
          : costInfo.queryCostCop;

      const record: ProviderQueryCacheRecord = {
        id: `qcache_${cacheKey.slice(0, 24)}`,
        uid,
        ownerId: uid,
        vehicleId,
        plate,
        providerId: params.providerId,
        providerName: params.providerName,
        endpoint: cleanEndpoint,
        domain: params.domain,
        authorizedResult: fetched.authorizedResult,
        queriedAt,
        sourceUpdatedAt: fetched.sourceUpdatedAt ?? queriedAt,
        verificationStatus: fetched.verificationStatus,
        creditsConsumed: costInfo.creditsConsumed,
        queryCostCop: effectiveCostCop,
        costCurrency: 'COP',
        expiresAt: expiry.expiresAt,
        retentionPolicyDays: expiry.retentionPolicyDays,
        staleAfterAt: expiry.staleAfterAt,
        triggerMode,
        servedFromCache: false,
        deduplicatedReason: 'none',
        providerRequestId: fetched.providerRequestId ?? null,
        consentVersion: params.consentVersion ?? 'ley1581-v1',
      };

      const shouldPersist = fetched.cacheable !== false && fetched.ok;
      if (shouldPersist) {
        this.writeEnvelope({
          cacheKey,
          record,
          payload: fetched.payload,
        });
      } else if (!fetched.ok && existing) {
        // Fault tolerance: keep valid unexpired cached data when upstream fails transiently
        return {
          payload: existing.payload,
          record: {
            ...existing.record,
            verificationStatus: 'stale',
            creditsConsumed: 0,
            queryCostCop: 0,
            servedFromCache: true,
            deduplicatedReason: 'cache_hit',
            triggerMode,
          },
          servedFromCache: true,
          deduplicatedReason: 'cache_hit',
          cooldownRemainingSeconds: 0,
        };
      }

      return {
        payload: fetched.payload,
        record,
        servedFromCache: false,
        deduplicatedReason: 'none',
        cooldownRemainingSeconds: 0,
      };
    })().finally(() => {
      this.inFlight.delete(cacheKey);
    });

    this.inFlight.set(cacheKey, executionPromise as Promise<IntelligentCacheExecutionResult<unknown>>);
    return executionPromise;
  }

  /**
   * Lists all unexpired cached query records belonging strictly to the authenticated UID,
   * automatically purging any expired entries on disk or in memory.
   */
  listOwnerRecords(params: {
    uid: string;
    vehicleId?: string;
    plate?: string;
    nowMs?: number;
  }): ProviderQueryCacheRecord[] {
    const nowMs = params.nowMs ?? Date.now();
    const uid = normalizeOwnerScope(params.uid);
    const filterVeh = params.vehicleId ? normalizeVehicleId(params.vehicleId) : '';
    const filterPlate = params.plate ? normalizePlate(params.plate) : '';

    // Hydrate any disk entries not yet in memory and purge expired ones
    if (this.persistToDisk && fs.existsSync(this.cacheDir)) {
      try {
        const files = fs.readdirSync(this.cacheDir);
        for (const file of files) {
          if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
          const key = file.slice(0, 64);
          this.readEnvelope(key, nowMs);
        }
      } catch {
        // Ignore directory scan errors
      }
    }

    const results: ProviderQueryCacheRecord[] = [];
    for (const [key, env] of this.memoryCache.entries()) {
      if (isCacheRecordExpired(env.record.expiresAt, nowMs)) {
        this.deleteEnvelope(key);
        continue;
      }
      if (env.record.uid !== uid) continue;
      if (filterVeh && env.record.vehicleId && env.record.vehicleId !== filterVeh && !filterPlate) {
        continue;
      }
      if (filterPlate && env.record.plate !== filterPlate) {
        continue;
      }
      results.push(env.record);
    }

    return results
      .sort((a, b) => Date.parse(b.queriedAt) - Date.parse(a.queriedAt))
      .slice(0, MAX_LEDGER_RECORDS_PER_OWNER);
  }

  /**
   * Retrieves a specific cached payload for instant zero-credit startup without touching upstream APIs.
   */
  getCachedPayload<TPayload>(params: {
    uid: string;
    vehicleId?: string;
    plate: string;
    providerId: VehicleProviderId;
    endpoint: string;
    domain: VehicleDataDomain;
    nowMs?: number;
  }): { record: ProviderQueryCacheRecord; payload: TPayload } | null {
    const nowMs = params.nowMs ?? Date.now();
    const key = buildProviderQueryCacheKey(params);
    const env = this.readEnvelope<TPayload>(key, nowMs);
    if (!env) return null;
    return {
      record: {
        ...env.record,
        creditsConsumed: 0,
        queryCostCop: 0,
        servedFromCache: true,
        deduplicatedReason: 'cache_hit',
      },
      payload: env.payload,
    };
  }

  /**
   * Actively purges all expired cache files across memory and disk.
   */
  purgeExpiredEntries(nowMs = Date.now()): number {
    let purged = 0;
    for (const [key, env] of this.memoryCache.entries()) {
      if (isCacheRecordExpired(env.record.expiresAt, nowMs)) {
        this.deleteEnvelope(key);
        purged += 1;
      }
    }
    if (this.persistToDisk && fs.existsSync(this.cacheDir)) {
      try {
        const files = fs.readdirSync(this.cacheDir);
        for (const file of files) {
          if (!/^[a-f0-9]{64}\.json$/.test(file)) continue;
          const key = file.slice(0, 64);
          const diskPath = this.resolveSafeDiskPath(key);
          if (!diskPath) continue;
          try {
            const diskObj = JSON.parse(fs.readFileSync(diskPath, 'utf8')) as
              | { version?: number; encrypted?: string }
              | StoredCacheEnvelope;
            let raw: StoredCacheEnvelope | null = null;
            if (
              diskObj &&
              typeof diskObj === 'object' &&
              'version' in diskObj &&
              diskObj.version === 2 &&
              typeof diskObj.encrypted === 'string'
            ) {
              const decrypted = decryptSensitiveValue(diskObj.encrypted);
              raw = decrypted ? (JSON.parse(decrypted) as StoredCacheEnvelope) : null;
            } else {
              raw = diskObj as StoredCacheEnvelope;
            }
            if (!raw?.record || isCacheRecordExpired(raw.record.expiresAt, nowMs)) {
              this.deleteEnvelope(key);
              purged += 1;
            }
          } catch {
            this.deleteEnvelope(key);
            purged += 1;
          }
        }
      } catch {
        // Non-fatal
      }
    }
    return purged;
  }

  /**
   * Ley 1581 right-to-erasure: removes all cached query payloads belonging strictly to `uid`.
   */
  purgeOwnerCache(uid: string): number {
    const scope = normalizeOwnerScope(uid);
    let removed = 0;

    // Hydrate disk keys first so both memory and disk are purged cleanly
    this.listOwnerRecords({ uid: scope });
    for (const [key, env] of Array.from(this.memoryCache.entries())) {
      if (env.record.uid === scope) {
        this.deleteEnvelope(key);
        removed += 1;
      }
    }
    return removed;
  }

  resetForTests(): void {
    this.memoryCache.clear();
    this.inFlight.clear();
    if (this.persistToDisk && fs.existsSync(this.cacheDir)) {
      try {
        fs.rmSync(this.cacheDir, { recursive: true, force: true });
      } catch {
        // Ignore
      }
    }
  }
}

export const vehicleQueryCacheService = new VehicleQueryCacheService();
