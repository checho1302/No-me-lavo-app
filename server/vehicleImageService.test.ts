import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  isSafeVehicleImageProviderUrl,
  VehicleImageService,
  type VehicleImageGeminiGenerator,
  type VehicleImageVisualValidator,
} from './vehicleImageService.ts';
import { verifyBufferTransparency } from './vehicleImageSegmentation.ts';

function makeTempCacheDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'troppa-veh-img-test-'));
}

function cleanupDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup error
  }
}

const TINY_PNG_BASE64 = Buffer.alloc(2048, 0x89).toString('base64');
const TINY_PNG_BYTES = Buffer.from(TINY_PNG_BASE64, 'base64');

function withEnv(vars: Record<string, string | undefined>, fn: () => Promise<void> | void) {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  const restore = () => {
    for (const key of Object.keys(prev)) {
      if (prev[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev[key];
      }
    }
  };
  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).then === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

test('Priority 1 (user_photo) beats OEM, Catalog, Gemini, and Generic without calling any external API', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    let fetchCalls = 0;
    let geminiCalls = 0;
    const svc = new VehicleImageService(cacheDir);
    const mockFetch = (async () => {
      fetchCalls += 1;
      throw new Error('Should not call external fetch when user photo exists');
    }) as unknown as typeof fetch;
    const mockGemini: VehicleImageGeminiGenerator = {
      async generate() {
        geminiCalls += 1;
        return { dataBase64: TINY_PNG_BASE64, mimeType: 'image/png' };
      },
    };

    const res = await svc.resolveVehicleImage(
      {
        vehicleType: 'carro',
        brand: 'MAZDA',
        model: 'CX-30',
        year: '2024',
        color: 'Rojo Alma',
        userPhotoStoragePath: 'users/uid_123/vehicles/veh_1/photos/real_photo.webp',
        callerId: 'uid_123',
      },
      { fetchImpl: mockFetch, geminiGenerator: mockGemini }
    );

    assert.equal(res.priorityTier, 1);
    assert.equal(res.source, 'user_photo');
    assert.equal(res.isRepresentative, false);
    assert.equal(res.userPhotoStoragePath, 'users/uid_123/vehicles/veh_1/photos/real_photo.webp');
    assert.equal(fetchCalls, 0);
    assert.equal(geminiCalls, 0);
  } finally {
    cleanupDir(cacheDir);
  }
});

test('Priority 2 (manufacturer_official) beats Catalog, Gemini, and Generic when licensed OEM catalog matches', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    await withEnv(
      {
        MANUFACTURER_LICENSED_CATALOG_JSON: JSON.stringify({
          'mazda:cx-30': 'https://cdn.mazda.example.com/licensed/cx30-left.png',
        }),
        IMAGIN_CUSTOMER_KEY: 'test_imagin_key',
      },
      async () => {
        const fetchedUrls: string[] = [];
        let geminiCalls = 0;
        const svc = new VehicleImageService(cacheDir);

        const mockFetch = (async (url: string | URL) => {
          fetchedUrls.push(String(url));
          return new Response(TINY_PNG_BYTES, {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          });
        }) as unknown as typeof fetch;

        const mockGemini: VehicleImageGeminiGenerator = {
          async generate() {
            geminiCalls += 1;
            return { dataBase64: TINY_PNG_BASE64, mimeType: 'image/png' };
          },
        };

        const res = await svc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'Mazda',
            model: 'CX-30',
            year: '2024',
            color: 'Rojo Alma',
            callerId: 'uid_oem',
          },
          { fetchImpl: mockFetch, geminiGenerator: mockGemini }
        );

        assert.equal(res.priorityTier, 2);
        assert.equal(res.source, 'manufacturer_official');
        assert.equal(res.isRepresentative, false);
        assert.equal(res.licenseVerified, true);
        assert.ok(res.assetUrl.startsWith('data:image/png;base64,'));
        assert.equal(fetchedUrls.length, 1);
        assert.equal(fetchedUrls[0], 'https://cdn.mazda.example.com/licensed/cx30-left.png');
        assert.equal(geminiCalls, 0);
      }
    );
  } finally {
    cleanupDir(cacheDir);
  }
});

test('Priority 3 (authorized_catalog) beats Gemini and Generic when IMAGIN_CUSTOMER_KEY is configured', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    await withEnv(
      {
        MANUFACTURER_LICENSED_CATALOG_JSON: undefined,
        MANUFACTURER_OFFICIAL_IMAGE_API_URL: undefined,
        IMAGIN_CUSTOMER_KEY: 'authorized_partner_key',
      },
      async () => {
        const fetchedUrls: string[] = [];
        let geminiCalls = 0;
        const svc = new VehicleImageService(cacheDir);

        const mockFetch = (async (url: string | URL) => {
          fetchedUrls.push(String(url));
          return new Response(TINY_PNG_BYTES, {
            status: 200,
            headers: { 'Content-Type': 'image/webp' },
          });
        }) as unknown as typeof fetch;

        const mockGemini: VehicleImageGeminiGenerator = {
          async generate() {
            geminiCalls += 1;
            return { dataBase64: TINY_PNG_BASE64, mimeType: 'image/png' };
          },
        };

        const res = await svc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'Toyota',
            model: 'Corolla Cross',
            year: '2024',
            color: 'Blanco Perlado',
            callerId: 'uid_cat',
          },
          { fetchImpl: mockFetch, geminiGenerator: mockGemini }
        );

        assert.equal(res.priorityTier, 3);
        assert.equal(res.source, 'authorized_catalog');
        assert.equal(res.isRepresentative, true);
        assert.equal(res.licenseVerified, true);
        assert.ok(fetchedUrls[0].includes('cdn.imagin.studio/getimage'));
        assert.ok(fetchedUrls[0].includes('angle=09'));
        assert.equal(geminiCalls, 0);
      }
    );
  } finally {
    cleanupDir(cacheDir);
  }
});

test('Priority 4 (gemini_representative) uses exact dynamic prompt, caches to disk/memory to prevent duplicates, and enforces daily cost cap', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    await withEnv(
      {
        MANUFACTURER_LICENSED_CATALOG_JSON: undefined,
        MANUFACTURER_OFFICIAL_IMAGE_API_URL: undefined,
        IMAGIN_CUSTOMER_KEY: undefined,
        VEHICLE_STUDIO_IMAGE_API_URL: undefined,
        VEHICLE_IMAGE_DAILY_LIMIT_PER_USER: '1',
        VEHICLE_IMAGE_GLOBAL_DAILY_LIMIT: '10',
      },
      async () => {
        const promptsSent: string[] = [];
        const mockGemini: VehicleImageGeminiGenerator = {
          async generate({ prompt }) {
            promptsSent.push(prompt);
            return { dataBase64: TINY_PNG_BASE64, mimeType: 'image/png' };
          },
        };

        const svc = new VehicleImageService(cacheDir);

        // 1st call generates via Gemini with EXACT prompt
        const first = await svc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'Mazda',
            model: 'CX-30',
            version: 'Grand Touring LX',
            year: '2024',
            color: 'Rojo Alma',
            bodywork: 'SUV',
            callerId: 'uid_cost_test',
          },
          { geminiGenerator: mockGemini }
        );

        assert.equal(first.priorityTier, 4);
        assert.equal(first.source, 'gemini_representative');
        assert.equal(first.isRepresentative, true);
        assert.match(first.representationNotice, /No es una fotografía real/i);
        assert.equal(first.cacheHit, false);
        assert.equal(promptsSent.length, 1);
        assert.equal(
          promptsSent[0],
          'Create a highly accurate photorealistic automotive catalog image of a 2024 Mazda CX-30 Grand Touring LX 1st Gen (DM) in Rojo Alma. Exact manufacturer body design, realistic proportions, accurate headlights, wheels, mirrors and original components. Perfect full side profile facing left. Entire vehicle visible. Isolated vehicle with a completely transparent background and real alpha channel. No scenery, no floor, no people, no text, no watermark. Professional automotive product photography.'
        );

        // 2nd call with identical specs hits memory cache -> ZERO duplicate Gemini calls
        const memHit = await svc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'Mazda',
            model: 'CX-30',
            version: 'Grand Touring LX',
            year: '2024',
            color: 'Rojo Alma',
            bodywork: 'SUV',
            callerId: 'uid_cost_test',
          },
          { geminiGenerator: mockGemini }
        );
        assert.equal(memHit.priorityTier, 4);
        assert.equal(memHit.cacheHit, true);
        assert.equal(memHit.duplicatePrevented, true);
        assert.equal(promptsSent.length, 1);

        // 3rd call on a fresh service instance (cold restart) hits disk cache -> STILL zero duplicate Gemini calls
        const coldSvc = new VehicleImageService(cacheDir);
        const diskHit = await coldSvc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'Mazda',
            model: 'CX-30',
            version: 'Grand Touring LX',
            year: '2024',
            color: 'Rojo Alma',
            bodywork: 'SUV',
            callerId: 'uid_cost_test',
          },
          { geminiGenerator: mockGemini }
        );
        assert.equal(diskHit.priorityTier, 4);
        assert.equal(diskHit.cacheHit, true);
        assert.equal(diskHit.duplicatePrevented, true);
        assert.equal(promptsSent.length, 1);

        // 4th call with DIFFERENT vehicle for the SAME user hits daily cap (limit=1) -> degrades gracefully to Tier 5
        const capped = await svc.resolveVehicleImage(
          {
            vehicleType: 'moto',
            brand: 'Yamaha',
            model: 'NMAX 155',
            year: '2024',
            color: 'Blanco Perlado',
            bodywork: 'Scooter',
            callerId: 'uid_cost_test',
          },
          { geminiGenerator: mockGemini }
        );
        assert.equal(capped.priorityTier, 5);
        assert.equal(capped.source, 'generic_silhouette');
        assert.equal(capped.isRepresentative, true);
        assert.equal(capped.assetUrl, '/assets/vehicles/moto_scooter.jpg');
        assert.ok(capped.fallbackTrail.some((s) => s.includes('daily_cap_reached')));
        assert.equal(promptsSent.length, 1);
      }
    );
  } finally {
    cleanupDir(cacheDir);
  }
});

test('Priority 5 (generic_silhouette) serves when Tiers 1-4 are unavailable or specs are insufficient for Gemini', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    await withEnv(
      {
        MANUFACTURER_LICENSED_CATALOG_JSON: undefined,
        MANUFACTURER_OFFICIAL_IMAGE_API_URL: undefined,
        IMAGIN_CUSTOMER_KEY: undefined,
        VEHICLE_STUDIO_IMAGE_API_URL: undefined,
        GEMINI_API_KEY: undefined,
      },
      async () => {
        let geminiCalls = 0;
        const mockGemini: VehicleImageGeminiGenerator = {
          async generate() {
            geminiCalls += 1;
            return { dataBase64: TINY_PNG_BASE64, mimeType: 'image/png' };
          },
        };

        const svc = new VehicleImageService(cacheDir);
        const res = await svc.resolveVehicleImage(
          {
            vehicleType: 'moto',
            brand: '',
            model: '',
            color: 'Negro',
            callerId: 'uid_generic',
          },
          { geminiGenerator: mockGemini }
        );

        assert.equal(res.priorityTier, 5);
        assert.equal(res.source, 'generic_silhouette');
        assert.equal(res.isRepresentative, true);
        assert.equal(res.facingDirection, 'left');
        assert.equal(res.assetUrl, '/assets/vehicles/moto_naked.jpg');
        assert.equal(geminiCalls, 0);
      }
    );
  } finally {
    cleanupDir(cacheDir);
  }
});

test('SSRF protection rejects HTTP, localhost, private RFC1918 IPs, and embedded credentials, and status snapshot exposes zero secrets', () => {
  assert.equal(isSafeVehicleImageProviderUrl('https://cdn.imagin.studio/getImage'), true);
  assert.equal(isSafeVehicleImageProviderUrl('http://cdn.imagin.studio/getImage'), false);
  assert.equal(isSafeVehicleImageProviderUrl('https://localhost/secret'), false);
  assert.equal(isSafeVehicleImageProviderUrl('https://127.0.0.1/secret'), false);
  assert.equal(isSafeVehicleImageProviderUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeVehicleImageProviderUrl('https://10.0.0.1/internal'), false);
  assert.equal(isSafeVehicleImageProviderUrl('https://user:pass@cdn.example.com/img.png'), false);

  const svc = new VehicleImageService(makeTempCacheDir());
  const status = svc.getStatusSnapshot('uid_status');
  const serialized = JSON.stringify(status);
  assert.equal(status.service, 'VehicleImageService');
  assert.equal(status.priorityOrder.length, 5);
  assert.ok(!serialized.includes('AIza'), 'Must never leak API keys in status snapshot');
});

async function makeRealOpaqueWhiteStudioPngBase64(bodyRgb: [number, number, number]): Promise<string> {
  const width = 200;
  const height = 120;
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inBody = x >= 40 && x <= 160 && y >= 34 && y <= 88;
      raw[idx] = inBody ? bodyRgb[0] : 255;
      raw[idx + 1] = inBody ? bodyRgb[1] : 255;
      raw[idx + 2] = inBody ? bodyRgb[2] : 255;
      raw[idx + 3] = 255;
    }
  }
  const png = await sharp(raw, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return png.toString('base64');
}

test('Tier 4 runs real Sharp background removal, auto-flops right-facing vehicles, retries mismatches, and caches PNG for PDF reuse', async () => {
  const cacheDir = makeTempCacheDir();
  try {
    await withEnv(
      {
        MANUFACTURER_LICENSED_CATALOG_JSON: undefined,
        MANUFACTURER_OFFICIAL_IMAGE_API_URL: undefined,
        IMAGIN_CUSTOMER_KEY: undefined,
        VEHICLE_STUDIO_IMAGE_API_URL: undefined,
        VEHICLE_IMAGE_DAILY_LIMIT_PER_USER: '10',
        VEHICLE_IMAGE_GLOBAL_DAILY_LIMIT: '50',
      },
      async () => {
        const blackMotoBase64 = await makeRealOpaqueWhiteStudioPngBase64([24, 26, 30]);
        let genAttempt = 0;
        const mockGemini: VehicleImageGeminiGenerator = {
          async generate() {
            genAttempt += 1;
            return { dataBase64: blackMotoBase64, mimeType: 'image/png' };
          },
        };

        // Attempt 1 fails model check (e.g., looked like MT-07), Attempt 2 matches MT-03 facing right -> auto-flopped left & verified!
        let valAttempt = 0;
        const mockValidator: VehicleImageVisualValidator = {
          async validate() {
            valAttempt += 1;
            if (valAttempt === 1) {
              return {
                matchesVehicleType: true,
                matchesBrandModel: false,
                matchesColor: true,
                facingDirection: 'left',
                isCompleteUnclipped: true,
                isCleanIsolated: true,
                confidence: 0.4,
                reason: 'Depicts MT-07 instead of MT-03',
              };
            }
            return {
              matchesVehicleType: true,
              matchesBrandModel: true,
              matchesColor: true,
              facingDirection: 'right',
              isCompleteUnclipped: true,
              isCleanIsolated: true,
              confidence: 0.96,
              reason: 'Exact 2025 Yamaha MT-03 black profile facing right',
            };
          },
        };

        const svc = new VehicleImageService(cacheDir);
        const res = await svc.resolveVehicleImage(
          {
            vehicleType: 'moto',
            brand: 'Yamaha',
            model: 'MT-03',
            year: '2025',
            color: 'Negro',
            callerId: 'uid_mt03',
          },
          { geminiGenerator: mockGemini, visualValidator: mockValidator }
        );

        assert.equal(genAttempt, 2, 'Should retry once after model mismatch');
        assert.equal(res.priorityTier, 4);
        assert.equal(res.verificationStatus, 'verified');
        assert.equal(res.alphaVerified, true);
        assert.equal(res.requiresTransparencyCutout, false);
        assert.ok(res.fallbackTrail.includes('tier4_gemini:auto_flipped_left'));

        // Verify returned assetUrl has real pixel-level alpha transparency
        const b64 = res.assetUrl.split(',')[1];
        const report = await verifyBufferTransparency(Buffer.from(b64, 'base64'));
        assert.equal(report.verifiedTransparent, true);
        assert.equal(report.transparentCornerCount, 4);

        // Verify PDF reuse helper retrieves the cached PNG buffer without calling Gemini again
        const cachedPdfBuf = svc.getCachedPngBufferForSpec(res.spec);
        assert.ok(cachedPdfBuf && cachedPdfBuf.byteLength > 64);
        assert.equal(cachedPdfBuf[0], 0x89);
        assert.equal(cachedPdfBuf[1], 0x50);
        assert.equal(genAttempt, 2);

        // Persistent mismatch across both attempts marks representative_unverified
        const blueEvBase64 = await makeRealOpaqueWhiteStudioPngBase64([25, 95, 195]);
        const alwaysRejectValidator: VehicleImageVisualValidator = {
          async validate() {
            return {
              matchesVehicleType: true,
              matchesBrandModel: false,
              matchesColor: false,
              facingDirection: 'other',
              isCompleteUnclipped: false,
              isCleanIsolated: true,
              confidence: 0.25,
              reason: '3/4 angle mismatch',
            };
          },
        };
        const unverified = await svc.resolveVehicleImage(
          {
            vehicleType: 'carro',
            brand: 'BYD',
            model: 'Yuan Plus',
            year: '2025',
            color: 'Azul',
            powertrain: 'electrico',
            callerId: 'uid_ev_test',
          },
          {
            geminiGenerator: {
              async generate() {
                return { dataBase64: blueEvBase64, mimeType: 'image/png' };
              },
            },
            visualValidator: alwaysRejectValidator,
          }
        );
        assert.equal(unverified.verificationStatus, 'representative_unverified');
        assert.equal(unverified.isRepresentative, true);
        assert.equal(unverified.alphaVerified, true);
      }
    );
  } finally {
    cleanupDir(cacheDir);
  }
});
