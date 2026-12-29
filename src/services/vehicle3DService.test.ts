import test from 'node:test';
import assert from 'node:assert/strict';
import { Vehicle3DService } from './vehicle3DService.ts';

test('Vehicle3DService builds valid model-viewer attributes for cars with camera controls and presets', () => {
  const service = new Vehicle3DService();
  const attrs = service.buildModelViewerAttributes(
    {
      vehicleType: 'carro',
      brand: 'BMW',
      line: '3 Series',
      year: '2022',
    },
    {
      autoRotate: true,
      cameraPreset: '3-4',
      rotationSpeed: 24,
      lightingIntensity: 6,
      backdrop: 'dark',
    }
  );

  assert.ok(attrs);
  assert.equal(attrs['data-ci-make'], 'BMW');
  assert.equal(attrs['data-ci-model'], '3 Series');
  assert.equal(attrs['data-ci-year'], '2022');
  assert.equal(attrs['camera-controls'], true);
  assert.equal(attrs['auto-rotate'], true);
  assert.equal(attrs['data-ci-view'], '3-4');
  assert.equal(attrs['data-ci-speed'], '24');
  assert.equal(attrs['data-ci-light'], '6');
  assert.equal(attrs['data-ci-backdrop'], 'dark');
  assert.equal(attrs['touch-action'], 'pan-y');
});

test('Vehicle3DService rejects motorcycles cleanly without calling backend 3D endpoint', async () => {
  let called = false;
  const service = new Vehicle3DService();
  const result = await service.prepareVehicle3D(
    {
      vehicleType: 'moto',
      brand: 'Yamaha',
      line: 'MT-03',
      year: '2024',
    },
    {
      fetchImpl: (async () => {
        called = true;
        throw new Error('Should not be called for motorcycles');
      }) as unknown as typeof fetch,
    }
  );

  assert.equal(called, false);
  assert.equal(result.available, false);
  assert.equal(result.reason, 'motorcycles_not_supported_in_3d');
  assert.equal(result.attributes, null);
});

test('Vehicle3DService caches 3D resolution per vehicle and prevents duplicate calls', async () => {
  let callCount = 0;
  const service = new Vehicle3DService();
  const mockFetch = (async () => {
    callCount += 1;
    return new Response(
      JSON.stringify({
        ok: true,
        configured: true,
        available: true,
        signedModelUrl: 'https://carimagesapi.com/model?make=BMW&model=3+Series&year=2022&sig=abc',
        persistedRef: {
          provider: 'carimages_api_3d',
          make: 'BMW',
          model: '3 Series',
          year: '2022',
          available: true,
          checkedAt: '2026-12-29T00:00:00.000Z',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as unknown as typeof fetch;

  const [first, second] = await Promise.all([
    service.prepareVehicle3D(
      { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022' },
      { fetchImpl: mockFetch, cameraPreset: 'side' }
    ),
    service.prepareVehicle3D(
      { vehicleType: 'carro', brand: 'BMW', line: '3 Series', year: '2022' },
      { fetchImpl: mockFetch, cameraPreset: 'side' }
    ),
  ]);

  assert.equal(callCount, 1);
  assert.equal(first.available, true);
  assert.equal(second.available, true);
  assert.equal(first.attributes?.['data-ci-make'], 'BMW');
  assert.equal(first.attributes?.['data-ci-model'], '3 Series');
});
