import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearVehicleSideImageServerCache,
  isSafeStudioProviderUrl,
  normalizeSideImageResolveInput,
  resolveVehicleSideImageOnServer,
} from './vehicleSideImageService.ts';

test('isSafeStudioProviderUrl blocks HTTP, localhost, private IPs, and credentialed URLs', () => {
  assert.equal(isSafeStudioProviderUrl('https://cdn.imagin.studio/getimage'), true);
  assert.equal(isSafeStudioProviderUrl('http://cdn.imagin.studio/getimage'), false);
  assert.equal(isSafeStudioProviderUrl('https://localhost/image'), false);
  assert.equal(isSafeStudioProviderUrl('https://127.0.0.1/image'), false);
  assert.equal(isSafeStudioProviderUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeStudioProviderUrl('https://10.0.0.5/image'), false);
  assert.equal(isSafeStudioProviderUrl('https://192.168.1.10/image'), false);
  assert.equal(isSafeStudioProviderUrl('https://user:pass@cdn.imagin.studio/getimage'), false);
});

test('normalizeSideImageResolveInput sanitizes vehicle fields and extracts version cue', () => {
  const spec = normalizeSideImageResolveInput({
    vehicleType: 'carro',
    brand: '  MAZDA\n',
    line: 'CX-30 GRAND TOURING',
    year: '2024abc',
    color: 'Rojo Alma',
    bodywork: 'SUV',
  });
  assert.equal(spec.vehicleType, 'carro');
  assert.equal(spec.brand, 'MAZDA');
  assert.equal(spec.year, '2024');
  assert.equal(spec.version, 'GRAND TOURING');
});

test('resolveVehicleSideImageOnServer returns left-facing generic_silhouette plan by default without external keys', async () => {
  const prevImagin = process.env.IMAGIN_CUSTOMER_KEY;
  const prevCustom = process.env.VEHICLE_STUDIO_IMAGE_API_URL;
  const prevGemini = process.env.GEMINI_API_KEY;
  delete process.env.IMAGIN_CUSTOMER_KEY;
  delete process.env.VEHICLE_STUDIO_IMAGE_API_URL;
  delete process.env.GEMINI_API_KEY;
  clearVehicleSideImageServerCache();

  try {
    const res = await resolveVehicleSideImageOnServer(
      {
        vehicleType: 'moto',
        brand: 'YAMAHA',
        line: 'NMAX 155',
        year: '2025',
        color: 'Negro Mate',
        bodywork: 'SCOOTER',
        allowAiGeneration: false,
      },
      { bypassCache: true }
    );

    assert.equal(res.ok, true);
    assert.equal(res.source, 'generic_silhouette');
    assert.equal(res.facingDirection, 'left');
    assert.equal(res.archetype, 'moto_scooter');
    assert.equal(res.assetUrl, '/assets/vehicles/moto_scooter.jpg');
    assert.equal(res.paint.mode, 'black');
    assert.equal(res.requiresColorTransfer, true);
    assert.equal(res.requiresTransparencyCutout, true);
  } finally {
    if (prevImagin !== undefined) process.env.IMAGIN_CUSTOMER_KEY = prevImagin;
    if (prevCustom !== undefined) process.env.VEHICLE_STUDIO_IMAGE_API_URL = prevCustom;
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
  }
});

test('resolveVehicleSideImageOnServer uses configured IMAGIN studio provider with caching and graceful fallback', async () => {
  const prevImagin = process.env.IMAGIN_CUSTOMER_KEY;
  const prevGemini = process.env.GEMINI_API_KEY;
  process.env.IMAGIN_CUSTOMER_KEY = 'test-customer-token';
  delete process.env.GEMINI_API_KEY;
  clearVehicleSideImageServerCache();

  let fetchCalls = 0;
  let capturedUrl = '';
  const fakePng = Buffer.alloc(2048, 0x89);

  const mockFetch = (async (url: string | URL) => {
    fetchCalls++;
    capturedUrl = String(url);
    return new Response(fakePng, {
      status: 200,
      headers: { 'Content-Type': 'image/png' },
    });
  }) as unknown as typeof fetch;

  try {
    const first = await resolveVehicleSideImageOnServer(
      {
        vehicleType: 'carro',
        brand: 'TOYOTA',
        line: 'COROLLA CROSS',
        year: '2024',
        color: 'Blanco Perlado',
        bodywork: 'SUV',
        allowAiGeneration: false,
      },
      { fetchImpl: mockFetch, bypassCache: true }
    );

    assert.equal(first.source, 'authorized_catalog');
    assert.equal(first.facingDirection, 'left');
    assert.equal(first.requiresColorTransfer, false);
    assert.equal(first.requiresTransparencyCutout, false);
    assert.ok(first.assetUrl.startsWith('data:image/png;base64,'));
    assert.ok(capturedUrl.includes('https://cdn.imagin.studio/getimage'));
    assert.ok(capturedUrl.includes('angle=09'));
    assert.ok(capturedUrl.includes('transparent=true'));
    assert.equal(fetchCalls, 1);

    // Second identical call must serve from server TTL cache without calling upstream again
    const second = await resolveVehicleSideImageOnServer(
      {
        vehicleType: 'carro',
        brand: 'TOYOTA',
        line: 'COROLLA CROSS',
        year: '2024',
        color: 'Blanco Perlado',
        bodywork: 'SUV',
        allowAiGeneration: false,
      },
      { fetchImpl: mockFetch }
    );
    assert.equal(second.renderKey, first.renderKey);
    assert.equal(fetchCalls, 1);

    // Upstream failure must degrade cleanly to generic_silhouette (Tier 5)
    clearVehicleSideImageServerCache();
    const failingFetch = (async () => new Response('error', { status: 503 })) as unknown as typeof fetch;
    const fallback = await resolveVehicleSideImageOnServer(
      {
        vehicleType: 'carro',
        brand: 'TOYOTA',
        line: 'COROLLA CROSS',
        year: '2024',
        color: 'Blanco Perlado',
        bodywork: 'SUV',
        allowAiGeneration: false,
      },
      { fetchImpl: failingFetch, bypassCache: true }
    );
    assert.equal(fallback.source, 'generic_silhouette');
    assert.equal(fallback.assetUrl, '/assets/vehicles/suv.jpg');
  } finally {
    clearVehicleSideImageServerCache();
    if (prevImagin !== undefined) {
      process.env.IMAGIN_CUSTOMER_KEY = prevImagin;
    } else {
      delete process.env.IMAGIN_CUSTOMER_KEY;
    }
    if (prevGemini !== undefined) {
      process.env.GEMINI_API_KEY = prevGemini;
    }
  }
});
