import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildProviderQueryCacheKey,
  VehicleQueryCacheService,
} from './vehicleQueryCacheService.ts';
import {
  VehicleIntelligenceService,
  type VehicleIntelligenceProviderAdapter,
} from './vehicleIntelligenceService.ts';
import {
  computeStrictCacheExpiry,
  evaluateCacheEntryFreshness,
  evaluateVehicleRefreshSchedule,
  LEGAL_MAX_PROVIDER_CACHE_DAYS,
  sanitizeProviderQueryCacheRecordForCloud,
  VEHICLE_DOMAIN_REFRESH_POLICIES,
  type ProviderQueryCacheRecord,
} from '../src/utils/providerQueryCacheLogic.ts';

function makeTempCacheDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'troppa-qcache-'));
}

test('VehicleQueryCacheService records all 10 mandatory fields and serves subsequent opens at 0 credits', async () => {
  const tmpDir = makeTempCacheDir();
  try {
    const cache = new VehicleQueryCacheService({ cacheDir: tmpDir, persistToDisk: true });
    let upstreamCalls = 0;
    const baseMs = Date.parse('2026-12-01T10:00:00.000Z');

    const first = await cache.executeWithIntelligentCache({
      uid: 'uid_carlos_01',
      vehicleId: 'veh_mazda_cx5',
      plate: 'ABC123',
      providerId: 'placapi',
      providerName: 'PlacAPI',
      endpoint: '/api/consulta-full?token=secret_should_strip',
      domain: 'full_intelligence',
      triggerMode: 'initial',
      refresh: false,
      providerMaxRetentionDays: 30,
      nowMs: baseMs,
      fetcher: async () => {
        upstreamCalls += 1;
        return {
          ok: true,
          payload: { brand: 'MAZDA', model: 'CX-5', year: 2022 },
          verificationStatus: 'verified',
          authorizedResult: {
            reportId: 'rep_abc123_1',
            completeness: 'complete',
            summaryHeadline: 'Datos consolidados RUNT, SOAT, RTM y SIMIT.',
            recordsCount: 4,
            fieldsUpdated: ['soat', 'rtm', 'fines_simit', 'technical_specs'],
            hasAlerts: false,
            highlights: { soat: 'vigente', finesCount: 0 },
          },
          sourceUpdatedAt: '2026-12-01T09:55:00.000Z',
          creditsConsumed: 3,
          cacheable: true,
        };
      },
    });

    assert.equal(upstreamCalls, 1);
    assert.equal(first.servedFromCache, false);
    assert.equal(first.deduplicatedReason, 'none');

    // Verify all 10 mandatory fields
    const rec = first.record;
    assert.equal(rec.uid, 'uid_carlos_01');
    assert.equal(rec.vehicleId, 'veh_mazda_cx5');
    assert.equal(rec.providerId, 'placapi');
    assert.equal(rec.endpoint, '/api/consulta-full'); // query secrets stripped
    assert.equal(rec.authorizedResult.completeness, 'complete');
    assert.equal(rec.authorizedResult.recordsCount, 4);
    assert.equal(rec.queriedAt, '2026-12-01T10:00:00.000Z');
    assert.equal(rec.verificationStatus, 'verified');
    assert.equal(rec.creditsConsumed, 3);
    assert.ok(rec.queryCostCop > 0);
    assert.ok(Date.parse(rec.expiresAt) > baseMs);

    // Re-open Troppa 3 hours later (still within freshness TTL) — ZERO credits, ZERO upstream calls
    const second = await cache.executeWithIntelligentCache({
      uid: 'uid_carlos_01',
      vehicleId: 'veh_mazda_cx5',
      plate: 'ABC123',
      providerId: 'placapi',
      providerName: 'PlacAPI',
      endpoint: '/api/consulta-full',
      domain: 'full_intelligence',
      triggerMode: 'initial',
      refresh: false,
      providerMaxRetentionDays: 30,
      nowMs: baseMs + 3 * 3600 * 1000,
      fetcher: async () => {
        upstreamCalls += 1;
        throw new Error('Upstream must NOT be called on valid cache hit');
      },
    });

    assert.equal(upstreamCalls, 1);
    assert.equal(second.servedFromCache, true);
    assert.equal(second.deduplicatedReason, 'cache_hit');
    assert.equal(second.record.creditsConsumed, 0);
    assert.equal(second.record.queryCostCop, 0);
    assert.deepEqual(second.payload, { brand: 'MAZDA', model: 'CX-5', year: 2022 });

    // Simulate server restart: new instance reading from the same disk cache still serves 0 credits
    const restartedCache = new VehicleQueryCacheService({ cacheDir: tmpDir, persistToDisk: true });
    const third = await restartedCache.executeWithIntelligentCache({
      uid: 'uid_carlos_01',
      vehicleId: 'veh_mazda_cx5',
      plate: 'ABC123',
      providerId: 'placapi',
      providerName: 'PlacAPI',
      endpoint: '/api/consulta-full',
      domain: 'full_intelligence',
      triggerMode: 'initial',
      refresh: false,
      providerMaxRetentionDays: 30,
      nowMs: baseMs + 4 * 3600 * 1000,
      fetcher: async () => {
        upstreamCalls += 1;
        throw new Error('Disk cache must serve after restart without upstream call');
      },
    });

    assert.equal(upstreamCalls, 1);
    assert.equal(third.servedFromCache, true);
    assert.equal(third.record.creditsConsumed, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Concurrent simultaneous requests coalesce into ONE upstream call with 0 duplicate credits', async () => {
  const cache = new VehicleQueryCacheService({ persistToDisk: false });
  let upstreamCalls = 0;
  const nowMs = Date.parse('2026-12-02T12:00:00.000Z');

  const slowFetcher = async () => {
    upstreamCalls += 1;
    await new Promise((r) => setTimeout(r, 40));
    return {
      ok: true,
      payload: { finesCount: 0 },
      verificationStatus: 'verified' as const,
      authorizedResult: {
        reportId: 'rep_simit_1',
        completeness: 'complete' as const,
        summaryHeadline: 'Sin multas SIMIT.',
        recordsCount: 0,
        fieldsUpdated: ['fines_simit'],
        hasAlerts: false,
        highlights: { finesCount: 0 },
      },
      creditsConsumed: 1,
      cacheable: true,
    };
  };

  const common = {
    uid: 'uid_ana_02',
    vehicleId: 'veh_moto_mt07',
    plate: 'XYZ99D',
    providerId: 'placapi' as const,
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit' as const,
    providerMaxRetentionDays: 15,
    triggerMode: 'initial' as const,
    refresh: false,
    nowMs,
    fetcher: slowFetcher,
  };

  const [r1, r2, r3] = await Promise.all([
    cache.executeWithIntelligentCache(common),
    cache.executeWithIntelligentCache(common),
    cache.executeWithIntelligentCache(common),
  ]);

  assert.equal(upstreamCalls, 1, 'Only ONE upstream provider call may execute for concurrent requests');
  const coalescedCount = [r1, r2, r3].filter((r) => r.deduplicatedReason === 'in_flight_coalesced').length;
  assert.equal(coalescedCount, 2, 'Two followers must be coalesced with 0 extra credits');
  const totalCredits = r1.record.creditsConsumed + r2.record.creditsConsumed + r3.record.creditsConsumed;
  assert.equal(totalCredits, 1, 'Total billed credits across 3 simultaneous calls must be 1');
});

test('Manual refresh cooldown prevents repetitive credit-burning refreshes while fresh data exists', async () => {
  const cache = new VehicleQueryCacheService({ persistToDisk: false });
  let upstreamCalls = 0;
  const baseMs = Date.parse('2026-12-03T08:00:00.000Z');

  await cache.executeWithIntelligentCache({
    uid: 'uid_luisa_03',
    vehicleId: 'veh_1',
    plate: 'KLM456',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit', // minManualCooldownMinutes = 30
    providerMaxRetentionDays: 15,
    triggerMode: 'manual',
    refresh: true,
    nowMs: baseMs,
    fetcher: async () => {
      upstreamCalls += 1;
      return {
        ok: true,
        payload: { fines: [] },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_klm_1',
          completeness: 'complete',
          summaryHeadline: 'Sin multas',
          recordsCount: 0,
          fieldsUpdated: ['fines_simit'],
          hasAlerts: false,
          highlights: { finesCount: 0 },
        },
        creditsConsumed: 1,
        cacheable: true,
      };
    },
  });
  assert.equal(upstreamCalls, 1);

  // 5 minutes later, user clicks refresh again -> blocked by cooldown_guard (0 credits)
  const blocked = await cache.executeWithIntelligentCache({
    uid: 'uid_luisa_03',
    vehicleId: 'veh_1',
    plate: 'KLM456',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit',
    providerMaxRetentionDays: 15,
    triggerMode: 'manual',
    refresh: true,
    nowMs: baseMs + 5 * 60 * 1000,
    fetcher: async () => {
      upstreamCalls += 1;
      throw new Error('Should be blocked by cooldown_guard');
    },
  });

  assert.equal(upstreamCalls, 1);
  assert.equal(blocked.servedFromCache, true);
  assert.equal(blocked.deduplicatedReason, 'cooldown_guard');
  assert.equal(blocked.record.creditsConsumed, 0);
  assert.ok(blocked.cooldownRemainingSeconds >= 24 * 60);

  // 35 minutes later (past cooldown), manual refresh IS allowed
  const allowed = await cache.executeWithIntelligentCache({
    uid: 'uid_luisa_03',
    vehicleId: 'veh_1',
    plate: 'KLM456',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit',
    providerMaxRetentionDays: 15,
    triggerMode: 'manual',
    refresh: true,
    nowMs: baseMs + 35 * 60 * 1000,
    fetcher: async () => {
      upstreamCalls += 1;
      return {
        ok: true,
        payload: { fines: [{ id: 'F1' }] },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_klm_2',
          completeness: 'complete',
          summaryHeadline: '1 multa detectada',
          recordsCount: 1,
          fieldsUpdated: ['fines_simit'],
          hasAlerts: true,
          highlights: { finesCount: 1 },
        },
        creditsConsumed: 1,
        cacheable: true,
      };
    },
  });

  assert.equal(upstreamCalls, 2);
  assert.equal(allowed.servedFromCache, false);
  assert.equal(allowed.record.creditsConsumed, 1);
});

test('Independent per-domain refresh policies gate scheduled updates and accelerate near-expiry SOAT/RTM', async () => {
  const cache = new VehicleQueryCacheService({ persistToDisk: false });
  let verifikCalls = 0;
  let simitCalls = 0;
  const t0 = Date.parse('2026-12-04T09:00:00.000Z');

  // 1. Verifik ownership_history is manual-only (allowScheduledRefresh: false)
  const skippedScheduled = await cache.executeWithIntelligentCache({
    uid: 'uid_mateo_04',
    vehicleId: 'veh_2',
    plate: 'DEF789',
    providerId: 'verifik',
    providerName: 'Verifik',
    endpoint: '/v2/co/runt/vehiculo/propietarios',
    domain: 'ownership_history',
    providerMaxRetentionDays: 30,
    triggerMode: 'scheduled',
    refresh: false,
    providerAllowsScheduled: false,
    nowMs: t0,
    fetcher: async () => {
      verifikCalls += 1;
      return {
        ok: true,
        payload: { ownersCount: 2 },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_verifik_1',
          completeness: 'complete',
          summaryHeadline: '2 propietarios',
          recordsCount: 2,
          fieldsUpdated: ['ownership_history'],
          hasAlerts: false,
          highlights: { ownersCount: 2 },
        },
        creditsConsumed: 1,
      };
    },
  });
  assert.equal(verifikCalls, 0, 'Manual-only Verifik must NEVER fire on scheduled refresh');
  assert.equal(skippedScheduled.skippedBySchedulePolicy, true);
  assert.equal(skippedScheduled.record.creditsConsumed, 0);

  // 2. SIMIT fines allow scheduled refresh every 24h (not before!)
  await cache.executeWithIntelligentCache({
    uid: 'uid_mateo_04',
    vehicleId: 'veh_2',
    plate: 'DEF789',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit',
    providerMaxRetentionDays: 15,
    triggerMode: 'initial',
    refresh: false,
    nowMs: t0,
    fetcher: async () => {
      simitCalls += 1;
      return {
        ok: true,
        payload: { count: 0 },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_simit_def_1',
          completeness: 'complete',
          summaryHeadline: '0 multas',
          recordsCount: 0,
          fieldsUpdated: ['fines_simit'],
          hasAlerts: false,
          highlights: { count: 0 },
        },
        creditsConsumed: 1,
      };
    },
  });
  assert.equal(simitCalls, 1);

  // 10 hours later -> scheduled refresh NOT due yet (24h cadence) -> 0 credits
  const tooEarlyScheduled = await cache.executeWithIntelligentCache({
    uid: 'uid_mateo_04',
    vehicleId: 'veh_2',
    plate: 'DEF789',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit',
    providerMaxRetentionDays: 15,
    triggerMode: 'scheduled',
    refresh: false,
    nowMs: t0 + 10 * 3600 * 1000,
    fetcher: async () => {
      simitCalls += 1;
      throw new Error('Must not refresh scheduled SIMIT before 24h');
    },
  });
  assert.equal(simitCalls, 1);
  assert.equal(tooEarlyScheduled.servedFromCache, true);
  assert.equal(tooEarlyScheduled.record.creditsConsumed, 0);

  // 25 hours later -> scheduled refresh IS due -> executes cleanly
  const dueScheduled = await cache.executeWithIntelligentCache({
    uid: 'uid_mateo_04',
    vehicleId: 'veh_2',
    plate: 'DEF789',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/v1/placapi/service/multas',
    domain: 'fines_simit',
    providerMaxRetentionDays: 15,
    triggerMode: 'scheduled',
    refresh: false,
    nowMs: t0 + 25 * 3600 * 1000,
    fetcher: async () => {
      simitCalls += 1;
      return {
        ok: true,
        payload: { count: 0 },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_simit_def_2',
          completeness: 'complete',
          summaryHeadline: '0 multas actualizadas',
          recordsCount: 0,
          fieldsUpdated: ['fines_simit'],
          hasAlerts: false,
          highlights: { count: 0 },
        },
        creditsConsumed: 1,
      };
    },
  });
  assert.equal(simitCalls, 2);
  assert.equal(dueScheduled.servedFromCache, false);

  // 3. SOAT near-expiry acceleration: 7 days normally, 24h when expiring within 15 days
  const soatRecord: ProviderQueryCacheRecord = {
    id: 'soat_1',
    uid: 'uid_mateo_04',
    ownerId: 'uid_mateo_04',
    vehicleId: 'veh_2',
    plate: 'DEF789',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/consulta-full',
    domain: 'soat',
    authorizedResult: {
      reportId: 'rep_soat_1',
      completeness: 'complete',
      summaryHeadline: 'SOAT vigente',
      recordsCount: 1,
      fieldsUpdated: ['soat'],
      hasAlerts: false,
      highlights: { soat: 'vigente' },
    },
    queriedAt: '2026-12-01T10:00:00.000Z',
    sourceUpdatedAt: '2026-12-01T10:00:00.000Z',
    verificationStatus: 'verified',
    creditsConsumed: 1,
    queryCostCop: 1200,
    costCurrency: 'COP',
    expiresAt: '2026-12-31T10:00:00.000Z',
    retentionPolicyDays: 30,
    staleAfterAt: '2026-12-08T10:00:00.000Z',
    servedFromCache: false,
    deduplicatedReason: 'none',
    triggerMode: 'initial',
    consentVersion: 'ley1581-v1',
  };
  const evalAt36hNormal = evaluateCacheEntryFreshness(soatRecord, {
    nowMs: Date.parse('2026-12-02T22:00:00.000Z'), // +36h
    linkedExpiryDateIso: '2027-06-01', // far away -> 168h TTL
  });
  assert.equal(evalAt36hNormal.state, 'fresh');

  const evalAt36hNearExpiry = evaluateCacheEntryFreshness(soatRecord, {
    nowMs: Date.parse('2026-12-02T22:00:00.000Z'), // +36h
    linkedExpiryDateIso: '2026-12-10', // expiring in 8 days -> 24h TTL!
  });
  assert.equal(evalAt36hNearExpiry.state, 'stale');
  assert.equal(evalAt36hNearExpiry.scheduledRefreshDue, true);
});

test('Strict contractual and legal expiration caps data retention and purges expired files', async () => {
  const tmpDir = makeTempCacheDir();
  try {
    // Attempt to request 365 days retention -> MUST be strictly capped to domain & legal max (30 days)
    const queriedAtIso = '2026-12-01T00:00:00.000Z';
    const nowMs = Date.parse(queriedAtIso);
    const picoExpiry = computeStrictCacheExpiry({
      domain: 'pico_y_placa', // max 1 day
      providerMaxRetentionDays: 365,
      queriedAtIso,
    });
    assert.equal(picoExpiry.retentionPolicyDays, 1);

    const fullExpiry = computeStrictCacheExpiry({
      domain: 'full_intelligence',
      providerMaxRetentionDays: 365,
      queriedAtIso,
    });
    assert.equal(fullExpiry.retentionPolicyDays, LEGAL_MAX_PROVIDER_CACHE_DAYS);

    const cache = new VehicleQueryCacheService({ cacheDir: tmpDir, persistToDisk: true });
    await cache.executeWithIntelligentCache({
      uid: 'uid_sofia_05',
      vehicleId: 'veh_pico',
      plate: 'PQR321',
      providerId: 'placapi',
      providerName: 'PlacAPI',
      endpoint: '/api/v1/placapi/service/pico_y_placa',
      domain: 'pico_y_placa', // maxRetentionDays = 1
      providerMaxRetentionDays: 30,
      triggerMode: 'initial',
      refresh: false,
      nowMs,
      fetcher: async () => ({
        ok: true,
        payload: { restricted: true },
        verificationStatus: 'verified',
        authorizedResult: {
          reportId: 'rep_pico_1',
          completeness: 'complete',
          summaryHeadline: 'Aplica hoy',
          recordsCount: 1,
          fieldsUpdated: ['pico_y_placa'],
          hasAlerts: true,
          highlights: { restricted: true },
        },
        creditsConsumed: 1,
      }),
    });

    // 25 hours later (> 1 day legal/domain retention): expired entry MUST NOT be returned and MUST be purged
    const afterExpiryMs = nowMs + 25 * 3600 * 1000;
    const purgedCount = cache.purgeExpiredEntries(afterExpiryMs);
    assert.equal(purgedCount, 1);
    const remaining = cache.listOwnerRecords({ uid: 'uid_sofia_05', nowMs: afterExpiryMs });
    assert.equal(remaining.length, 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Future third-party providers registered on VehicleIntelligenceService get automatic caching & 10-field records', async () => {
  let futureProviderCalls = 0;
  const fasecoldaFutureAdapter: VehicleIntelligenceProviderAdapter = {
    id: 'fasecolda_direct',
    name: 'Fasecolda Direct API',
    priority: 30,
    endpoint: '/v3/fasecolda/valuation',
    primaryDomain: 'commercial_valuation',
    allowScheduledRefresh: true,
    defaultCredits: 1,
    capabilities: ['commercial_valuation'],
    retention: {
      maxRetentionDays: 30,
      freshnessTtlHours: 720,
      requiresThirdPartyPiiScrubbing: true,
      policyNote: 'Uso privado guía Fasecolda.',
    },
    isConfigured: () => true,
    query: async () => {
      futureProviderCalls += 1;
      return {
        providerId: 'fasecolda_direct',
        providerName: 'Fasecolda Direct API',
        endpoint: '/v3/fasecolda/valuation',
        capabilities: ['commercial_valuation'],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 12,
        consultedAt: '2026-12-05T10:00:00.000Z',
        updatedAt: '2026-12-05T10:00:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 720,
          requiresThirdPartyPiiScrubbing: true,
          policyNote: 'Uso privado guía Fasecolda.',
        },
        creditsConsumed: 1,
        message: 'Avalúo comercial verificado.',
      };
    },
  };

  const service = new VehicleIntelligenceService([fasecoldaFutureAdapter]);
  const res1 = await service.queryVehicle({
    plate: 'FTR100',
    uid: 'uid_future_01',
    vehicleId: 'veh_future_1',
    callerId: 'uid_future_01',
    triggerMode: 'initial',
    refresh: false,
  });
  assert.equal(futureProviderCalls, 1);
  assert.ok(res1.queryCacheRecords && res1.queryCacheRecords.length === 1);
  assert.equal(res1.queryCacheRecords[0].providerId, 'fasecolda_direct');
  assert.equal(res1.queryCacheRecords[0].endpoint, '/v3/fasecolda/valuation');
  assert.equal(res1.queryCacheRecords[0].creditsConsumed, 1);

  // Second open -> served from cache at 0 credits automatically!
  const res2 = await service.queryVehicle({
    plate: 'FTR100',
    uid: 'uid_future_01',
    vehicleId: 'veh_future_1',
    callerId: 'uid_future_01',
    triggerMode: 'initial',
    refresh: false,
  });
  assert.equal(futureProviderCalls, 1);
  assert.equal(res2.servedFromCache, true);
  assert.ok(res2.queryCacheRecords && res2.queryCacheRecords.length === 1);
  assert.equal(res2.queryCacheRecords[0].creditsConsumed, 0);
  assert.equal(res2.queryCacheRecords[0].queryCostCop, 0);
});

test('Cloud sanitizer scrubs personal document numbers (Ley 1581) and schedule summary isolates vehicles', () => {
  const raw: ProviderQueryCacheRecord = {
    id: 'cache_pii_test',
    uid: 'wrong_uid',
    ownerId: 'wrong_uid',
    vehicleId: 'veh_a',
    plate: 'AAA111',
    providerId: 'placapi',
    providerName: 'PlacAPI',
    endpoint: '/api/consulta-full?doc=1020304050&key=secret',
    domain: 'full_intelligence',
    authorizedResult: {
      reportId: 'rep_pii_1',
      completeness: 'complete',
      summaryHeadline: 'Propietario CC 1020304050 sin comparendos vigentes.',
      recordsCount: 1,
      fieldsUpdated: ['soat', 'rtm'],
      hasAlerts: false,
      highlights: { ok: true },
    },
    queriedAt: '2026-12-06T10:00:00.000Z',
    sourceUpdatedAt: '2026-12-06T10:00:00.000Z',
    verificationStatus: 'verified',
    creditsConsumed: 3,
    queryCostCop: 3600,
    costCurrency: 'COP',
    expiresAt: '2027-12-06T10:00:00.000Z', // deliberately > 30 days
    retentionPolicyDays: 365,
    staleAfterAt: '2026-12-07T10:00:00.000Z',
    servedFromCache: false,
    deduplicatedReason: 'none',
    triggerMode: 'initial',
    consentVersion: 'ley1581-v1',
  };

  const sanitized = sanitizeProviderQueryCacheRecordForCloud({
    uid: 'uid_real_owner',
    record: raw,
  });
  assert.equal(sanitized.uid, 'uid_real_owner');
  assert.equal(sanitized.ownerId, 'uid_real_owner');
  assert.equal(sanitized.endpoint, '/api/consulta-full');
  assert.ok(!sanitized.authorizedResult.summaryHeadline.includes('1020304050'));
  assert.ok(sanitized.retentionPolicyDays <= LEGAL_MAX_PROVIDER_CACHE_DAYS);

  // Cache keys must strictly isolate different UIDs
  const keyA = buildProviderQueryCacheKey({
    uid: 'uid_1',
    vehicleId: 'veh_a',
    plate: 'AAA111',
    providerId: 'placapi',
    endpoint: '/api/consulta-full',
    domain: 'full_intelligence',
  });
  const keyB = buildProviderQueryCacheKey({
    uid: 'uid_2',
    vehicleId: 'veh_a',
    plate: 'AAA111',
    providerId: 'placapi',
    endpoint: '/api/consulta-full',
    domain: 'full_intelligence',
  });
  assert.notEqual(keyA, keyB, 'Cache keys must strictly isolate different UIDs');

  const recordA: ProviderQueryCacheRecord = {
    ...raw,
    ...sanitized,
    id: 'rec_a',
    authorizedResult: { ...sanitized.authorizedResult, highlights: { ok: true } },
  };
  const recordB: ProviderQueryCacheRecord = {
    ...recordA,
    id: 'other_veh',
    vehicleId: 'veh_b',
    plate: 'BBB222',
    queriedAt: '2026-12-07T15:00:00.000Z',
  };

  const schedule = evaluateVehicleRefreshSchedule({
    vehicleId: 'veh_a',
    plate: 'AAA111',
    cachedRecords: [recordA, recordB],
    nowMs: Date.parse('2026-12-06T12:00:00.000Z'),
  });
  assert.equal(schedule.lastUpdatedAt, '2026-12-06T10:00:00.000Z');
  assert.equal(Object.keys(VEHICLE_DOMAIN_REFRESH_POLICIES).length, 12);
});
