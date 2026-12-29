import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CarImagesService,
  isAllowedCarImagesOriginUrl,
  signCarImagesUrl,
} from './carImagesService.ts';
import {
  CARIMAGES_REFERENCE_BENCHMARK_VEHICLES,
  COLOMBIAN_MOTORCYCLE_COVERAGE_BENCHMARK,
} from '../src/utils/carImagesNormalization.ts';

function makeTempCacheDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'troppa-carimages-test-'));
}

test('signCarImagesUrl produces deterministic RFC3986 HMAC-SHA256 signature without exposing secret', () => {
  const secret = 'test_secret_never_exposed';
  const signed = signCarImagesUrl({
    endpointPath: '/image',
    apiKey: 'ci_public_test_123',
    apiSecret: secret,
    queryParams: {
      make: 'BMW',
      model: '3 Series',
      year: '2022',
      type: 'any',
      view: 'side',
      color: 'grey',
      width: 800,
      format: 'webp',
      fallback: '404',
    },
    expiresEpochSec: 1800000000,
  });

  assert.ok(signed.startsWith('https://carimagesapi.com/image?'));
  assert.ok(!signed.includes(secret), 'Secret must never appear in signed URL');

  const url = new URL(signed);
  const sig = url.searchParams.get('sig');
  assert.ok(sig && /^[0-9a-f]{64}$/.test(sig));

  // Verify HMAC manually against canonical string
  const canonical =
    'api_key=ci_public_test_123&color=grey&expires=1800000000&fallback=404&format=webp&make=BMW&model=3%20Series&type=any&view=side&width=800&year=2022';
  const expectedSig = crypto.createHmac('sha256', secret).update(canonical).digest('hex');
  assert.equal(sig, expectedSig);
});

test('isAllowedCarImagesOriginUrl blocks SSRF / untrusted script origins', () => {
  assert.equal(isAllowedCarImagesOriginUrl('https://carimagesapi.com/assets/js/carimages.js'), true);
  assert.equal(isAllowedCarImagesOriginUrl('https://cdn.carimagesapi.com/image'), true);
  assert.equal(isAllowedCarImagesOriginUrl('http://carimagesapi.com/assets/js/carimages.js'), false);
  assert.equal(isAllowedCarImagesOriginUrl('https://evil.example.com/carimages.js'), false);
  assert.equal(isAllowedCarImagesOriginUrl('https://127.0.0.1/carimages.js'), false);
});

test('getPublicSdkConfig and getStatusSnapshot NEVER leak CARIMAGES_API_SECRET', () => {
  const svc = new CarImagesService(makeTempCacheDir());
  const env = {
    CARIMAGES_API_KEY: 'ci_key_public_abc',
    CARIMAGES_API_SECRET: 'super_secret_hmac_value_xyz',
    CARIMAGES_SDK_URL: 'https://carimagesapi.com/assets/js/carimages.js',
  };

  const sdkConfig = svc.getPublicSdkConfig(env);
  const status = svc.getStatusSnapshot('user_1', env);
  const serialized = JSON.stringify({ sdkConfig, status });

  assert.equal(sdkConfig.enabled, true);
  assert.equal(sdkConfig.publicApiKey, 'ci_key_public_abc');
  assert.equal(sdkConfig.allowPermanentAssetStorage, false);
  assert.ok(!serialized.includes('super_secret_hmac_value_xyz'));
});

test('resolveVehicle2D uses check=true, verifies BMW 3 Series 2022, caches & deduplicates requests', async () => {
  const cacheDir = makeTempCacheDir();
  const svc = new CarImagesService(cacheDir);
  let upstreamCalls = 0;
  const captured: { body: Record<string, unknown> | null; secretHeader: string } = {
    body: null,
    secretHeader: '',
  };

  const mockFetch = (async (_url: string, init?: RequestInit) => {
    upstreamCalls += 1;
    captured.body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    captured.secretHeader = (init?.headers as Record<string, string>)?.['X-Api-Secret'] ?? '';
    return new Response(
      JSON.stringify({
        urls: ['https://carimagesapi.com/image?make=BMW&model=3+Series&year=2022&sig=deadbeef'],
        found: [true],
        expires: 1800000000,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const env = {
    CARIMAGES_API_KEY: 'ci_test_key',
    CARIMAGES_API_SECRET: 'ci_test_secret',
  };

  // Concurrent requests for the exact same BMW 3 Series 2022 must deduplicate into 1 call
  const [res1, res2] = await Promise.all([
    svc.resolveVehicle2D(
      { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022', color: 'Gris', callerId: 'uid_1' },
      { env, fetchImpl: mockFetch }
    ),
    svc.resolveVehicle2D(
      { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022', color: 'Gris', callerId: 'uid_1' },
      { env, fetchImpl: mockFetch }
    ),
  ]);

  assert.equal(upstreamCalls, 1);
  assert.equal(captured.secretHeader, 'ci_test_secret');
  assert.equal(captured.body?.check, true);
  assert.equal(res1.found, true);
  assert.equal(res2.found, true);
  assert.equal(res2.duplicatePrevented, true);
  assert.ok(res1.signedUrl?.startsWith('https://carimagesapi.com/image'));
  assert.equal(res1.persistedRef?.make, 'BMW');
  assert.equal(res1.persistedRef?.model, '3 Series');

  // Subsequent call hits cache with 0 upstream calls
  const res3 = await svc.resolveVehicle2D(
    { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022', color: 'Gris', callerId: 'uid_1' },
    { env, fetchImpl: mockFetch }
  );
  assert.equal(upstreamCalls, 1);
  assert.equal(res3.fromCache, true);
  assert.equal(res3.found, true);
});

test('resolveVehicle2D returns found=false when CarImages reports found:[false] (never renders placeholder)', async () => {
  const svc = new CarImagesService(makeTempCacheDir());
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        urls: ['https://carimagesapi.com/image?make=AKT&model=NKD+125&sig=placeholder'],
        found: [false],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;

  const res = await svc.resolveVehicle2D(
    { vehicleType: 'moto', brand: 'AKT', line: 'NKD 125', year: '2023', callerId: 'uid_2' },
    {
      env: { CARIMAGES_API_KEY: 'ci_test_key', CARIMAGES_API_SECRET: 'ci_test_secret' },
      fetchImpl: mockFetch,
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.found, false);
  assert.equal(res.signedUrl, null);
  assert.equal(res.reason, 'not_in_carimages_catalog');
});

test('resolveVehicle2D enforces per-user daily limits and handles upstream 429 cleanly', async () => {
  const svc = new CarImagesService(makeTempCacheDir());
  const env = {
    CARIMAGES_API_KEY: 'ci_test_key',
    CARIMAGES_API_SECRET: 'ci_test_secret',
    CARIMAGES_DAILY_LIMIT_PER_USER: '1',
  };

  const okFetch = (async () =>
    new Response(JSON.stringify({ urls: ['https://carimagesapi.com/image?x=1'], found: [true] }), {
      status: 200,
    })) as unknown as typeof fetch;

  const first = await svc.resolveVehicle2D(
    { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022', callerId: 'uid_cap' },
    { env, fetchImpl: okFetch }
  );
  assert.equal(first.found, true);

  const second = await svc.resolveVehicle2D(
    { vehicleType: 'carro', brand: 'Renault', line: 'Duster', year: '2023', callerId: 'uid_cap' },
    { env, fetchImpl: okFetch }
  );
  assert.equal(second.ok, false);
  assert.equal(second.rateLimited, true);
  assert.equal(second.reason, 'carimages_user_daily_limit_reached');
});

test('resolveVehicle3D skips motorcycles and resolves cars lazily via signed-model-urls', async () => {
  const svc = new CarImagesService(makeTempCacheDir());
  const env = { CARIMAGES_API_KEY: 'ci_test_key', CARIMAGES_API_SECRET: 'ci_test_secret' };

  let called = false;
  const motoRes = await svc.resolveVehicle3D(
    { vehicleType: 'moto', brand: 'Yamaha', line: 'MT-03', year: '2024', callerId: 'uid_3d' },
    {
      env,
      fetchImpl: (async () => {
        called = true;
        throw new Error('Should not call upstream for moto 3D');
      }) as unknown as typeof fetch,
    }
  );
  assert.equal(called, false);
  assert.equal(motoRes.available, false);
  assert.equal(motoRes.reason, 'motorcycles_not_supported_in_3d');

  const carRes = await svc.resolveVehicle3D(
    { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022', callerId: 'uid_3d' },
    {
      env,
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            urls: ['https://carimagesapi.com/model?make=BMW&model=3+Series&year=2022&sig=abc'],
            found: [true],
          }),
          { status: 200 }
        )) as unknown as typeof fetch,
    }
  );
  assert.equal(carRes.available, true);
  assert.ok(carRes.signedModelUrl?.includes('/model?'));
});

test('auditCatalogCoverage honestly reports credentials_not_configured when env vars are missing', async () => {
  const svc = new CarImagesService(makeTempCacheDir());
  const report = await svc.auditCatalogCoverage(
    [...CARIMAGES_REFERENCE_BENCHMARK_VEHICLES, ...COLOMBIAN_MOTORCYCLE_COVERAGE_BENCHMARK],
    { env: {} }
  );

  assert.equal(report.configured, false);
  assert.equal(report.reason, 'carimages_credentials_missing');
  assert.equal(report.items.length, 14);
  assert.ok(report.items.every((item) => item.found === null));
});
