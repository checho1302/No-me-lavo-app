import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTroppaStoragePath,
  buildVehicleSideRenderKey,
  isSignedUrlFresh,
  isValidStoragePathForUser,
  removeUniformBackgroundPixels,
} from './mediaStorageLogic';

test('buildTroppaStoragePath organizes all assets strictly by user UID and vehicle ID', () => {
  assert.equal(
    buildTroppaStoragePath({
      uid: 'user_abc123',
      category: 'profile_photo',
      fileId: 'avatar',
      contentType: 'image/webp',
    }),
    'users/user_abc123/profile/avatar.webp'
  );

  assert.equal(
    buildTroppaStoragePath({
      uid: 'user_abc123',
      vehicleId: 'veh_moto_1',
      category: 'vehicle_photo',
      fileId: 'photo_01',
      contentType: 'image/webp',
    }),
    'users/user_abc123/vehicles/veh_moto_1/photos/photo_01.webp'
  );

  assert.equal(
    buildTroppaStoragePath({
      uid: 'user_abc123',
      vehicleId: 'veh_moto_1',
      category: 'vehicle_side_render',
      fileId: 'render',
      renderKey: 'moto_yamaha_mt_03_2024_negro',
      contentType: 'image/webp',
    }),
    'users/user_abc123/vehicles/veh_moto_1/side-renders/moto_yamaha_mt_03_2024_negro.webp'
  );

  assert.equal(
    buildTroppaStoragePath({
      uid: 'user_abc123',
      vehicleId: 'veh_moto_1',
      category: 'soat_pdf',
      fileId: 'doc_soat_2026',
      contentType: 'application/pdf',
    }),
    'users/user_abc123/vehicles/veh_moto_1/documents/soat_pdf/doc_soat_2026.pdf'
  );
});

test('isValidStoragePathForUser blocks cross-user access and path traversal', () => {
  assert.equal(
    isValidStoragePathForUser('users/u1/vehicles/v1/documents/factura/f1.pdf', 'u1'),
    true
  );
  assert.equal(
    isValidStoragePathForUser('users/u2/vehicles/v1/documents/factura/f1.pdf', 'u1'),
    false
  );
  assert.equal(
    isValidStoragePathForUser('users/u1/../u2/profile/avatar.webp', 'u1'),
    false
  );
});

test('buildVehicleSideRenderKey produces deterministic cache key for identical specs', () => {
  const k1 = buildVehicleSideRenderKey({
    vehicleType: 'moto',
    brand: 'Yamaha',
    model: 'MT-03',
    year: '2024',
    color: 'Negro Mate',
  });
  const k2 = buildVehicleSideRenderKey({
    vehicleType: 'moto',
    brand: 'yamaha',
    model: 'mt 03',
    year: '2024',
    color: 'Negro  Mate',
  });
  assert.equal(k1, k2);
  assert.equal(k1, 'moto_yamaha_mt_03_2024_negro_mate');
});

test('isSignedUrlFresh respects temporary URL TTL and refresh safety margin', () => {
  const now = 1_700_000_000_000;
  assert.equal(isSignedUrlFresh({ url: 'https://x', expiresAtMs: now + 300_000 }, now), true);
  assert.equal(isSignedUrlFresh({ url: 'https://x', expiresAtMs: now + 30_000 }, now), false);
  assert.equal(
    isSignedUrlFresh({ url: 'blob:http://localhost/1', expiresAtMs: 0, isBlobUrl: true }, now),
    true
  );
});

test('removeUniformBackgroundPixels converts solid studio background to alpha transparency while preserving center subject', () => {
  // 5x5 image: white background (255,255,255,255) with a red vehicle center pixel at (2,2)
  const w = 5;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 250;
    rgba[i * 4 + 1] = 250;
    rgba[i * 4 + 2] = 250;
    rgba[i * 4 + 3] = 255;
  }
  // Center subject (2,2) bright red
  const centerIdx = (2 * w + 2) * 4;
  rgba[centerIdx] = 210;
  rgba[centerIdx + 1] = 20;
  rgba[centerIdx + 2] = 20;
  rgba[centerIdx + 3] = 255;

  const result = removeUniformBackgroundPixels(rgba, w, h);
  assert.equal(result.hasTransparency, true);
  assert.equal(rgba[3], 0); // top-left corner now fully transparent
  assert.equal(rgba[centerIdx + 3], 255); // center subject preserved opaque!
});
