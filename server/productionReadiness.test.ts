import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import sharp from 'sharp';
import {
  OnePayService,
  ONEPAY_OFFICIAL_BASE_URL,
  verifyOnePayWebhookSignature,
  type FetchLike,
} from './onePayService.ts';
import {
  listPrivateFilesMetadataForOwner,
  optimizeUploadedImageToWebP,
  readPrivateBufferForOwner,
  savePrivateBufferForOwner,
  validateMediaMagicBytes,
} from './privateMediaStorage.ts';
import {
  generateAndStorePremiumVehiclePdf,
  verifyReportQrToken,
  verifyStoredPremiumPdfAccess,
} from './premiumPdfReportService.ts';
import {
  AsyncJobQueue,
  buildSignedAccountBackup,
  PerformanceMonitor,
  ProductionAuditTrail,
  verifySignedAccountBackup,
} from './productionObservability.ts';
import { VehicleImageService } from './vehicleImageService.ts';
import { VehicleQueryCacheService } from './vehicleQueryCacheService.ts';
import {
  buildFirestoreVehiclePayload,
  reconstructGarageFromCloudDocs,
} from '../src/utils/cloudPersistenceLogic.ts';
import { createVehicleByPlate } from '../src/utils/garageLogic.ts';
import { buildPremiumVehicleHistoryReport } from '../src/utils/premiumVehicleHistoryLogic.ts';

const ALICE_UID = 'uid_google_alice_prod_test';
const BOB_UID = 'uid_google_bob_prod_test';

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanupTempDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors on tmpdir
  }
}

describe('Troppa Production Readiness — Multi-User, Multi-Vehicle & Security Suite', () => {
  after(() => {
    const storageUsersRoot = path.resolve(process.cwd(), '.nomelavo-data', 'private-storage', 'users');
    cleanupTempDir(path.join(storageUsersRoot, ALICE_UID));
    cleanupTempDir(path.join(storageUsersRoot, BOB_UID));
  });
  it('1. Multi-user garage persistence & isolation: persists all cars/motos + side images per UID without mixing users', () => {
    const aliceCar = createVehicleByPlate({
      plate: 'ABC123',
      type: 'carro',
      city: 'bogota',
      brand: 'MAZDA',
      model: 'CX-30',
      year: '2023',
      color: 'ROJO',
    });
    const aliceMoto = createVehicleByPlate({
      plate: 'XYZ45E',
      type: 'moto',
      city: 'bogota',
      brand: 'YAMAHA',
      model: 'MT-07',
      year: '2024',
      color: 'NEGRO',
    });
    const bobSuv = createVehicleByPlate({
      plate: 'DEF789',
      type: 'carro',
      city: 'medellin',
      brand: 'TOYOTA',
      model: 'PRADO',
      year: '2022',
      color: 'BLANCO',
    });

    const aliceCarCloud = buildFirestoreVehiclePayload({
      uid: ALICE_UID,
      vehicle: aliceCar,
      isPrimary: true,
      sideImageStoragePath: `users/${ALICE_UID}/vehicles/veh_alice_car/side-image.webp`,
      imageSource: 'user_photo',
    });
    const aliceMotoCloud = buildFirestoreVehiclePayload({
      uid: ALICE_UID,
      vehicle: aliceMoto,
      isPrimary: false,
      sideImageStoragePath: `users/${ALICE_UID}/vehicles/veh_alice_moto/side-image.webp`,
      imageSource: 'user_photo',
    });
    const bobSuvCloud = buildFirestoreVehiclePayload({
      uid: BOB_UID,
      vehicle: bobSuv,
      isPrimary: true,
      sideImageStoragePath: `users/${BOB_UID}/vehicles/veh_bob_suv/side-image.webp`,
      imageSource: 'user_photo',
    });

    assert.equal(aliceCarCloud.ownerId, ALICE_UID);
    assert.equal(aliceMotoCloud.ownerId, ALICE_UID);
    assert.equal(bobSuvCloud.ownerId, BOB_UID);

    const reconstructedAlice = reconstructGarageFromCloudDocs({
      vehicleDocs: [
        { id: 'veh_alice_car', data: aliceCarCloud },
        { id: 'veh_alice_moto', data: aliceMotoCloud },
      ],
      activeVehicleId: 'veh_alice_moto',
    });
    const reconstructedBob = reconstructGarageFromCloudDocs({
      vehicleDocs: [{ id: 'veh_bob_suv', data: bobSuvCloud }],
      activeVehicleId: 'veh_bob_suv',
    });

    assert.equal(reconstructedAlice.vehicles.length, 2);
    assert.equal(reconstructedAlice.activeVehicleId, 'veh_alice_moto');
    assert.deepEqual(
      reconstructedAlice.vehicles.map((v) => v.plate).sort(),
      ['ABC123', 'XYZ45E']
    );
    assert.equal(
      reconstructedAlice.vehicles.find((v) => v.plate === 'ABC123')?.meta.sideImageStoragePath,
      `users/${ALICE_UID}/vehicles/veh_alice_car/side-image.webp`
    );

    assert.equal(reconstructedBob.vehicles.length, 1);
    assert.equal(reconstructedBob.vehicles[0].plate, 'DEF789');
    assert.equal(
      reconstructedAlice.vehicles.some((v) => v.plate === 'DEF789'),
      false,
      'Alice garage must never contain Bob vehicles'
    );
    assert.equal(
      reconstructedBob.vehicles.some((v) => v.plate === 'ABC123' || v.plate === 'XYZ45E'),
      false,
      'Bob garage must never contain Alice vehicles'
    );
  });

  it('2. Automatic side-image recovery, magic-byte validation, WebP optimization & strict cross-UID private storage denial', async () => {
    // Magic-byte validation blocks spoofed HTML/SVG disguised as WebP or PDF
    const fakeHtmlPayload = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
    assert.equal(validateMediaMagicBytes(fakeHtmlPayload, 'image/webp'), false);
    assert.equal(validateMediaMagicBytes(fakeHtmlPayload, 'image/png'), false);
    assert.equal(validateMediaMagicBytes(fakeHtmlPayload, 'application/pdf'), false);

    // Real transparent PNG buffer generated via sharp -> auto-optimized to valid WebP
    const realPngBuffer = await sharp({
      create: {
        width: 120,
        height: 60,
        channels: 4,
        background: { r: 181, g: 237, b: 51, alpha: 0.85 },
      },
    })
      .png()
      .toBuffer();

    assert.equal(validateMediaMagicBytes(realPngBuffer, 'image/png'), true);
    const optimized = await optimizeUploadedImageToWebP(realPngBuffer, 'image/png');
    assert.equal(optimized.contentType, 'image/webp');
    assert.equal(optimized.optimized, true);
    assert.equal(validateMediaMagicBytes(optimized.buffer, 'image/webp'), true);

    // Save private WebP under Alice UID and verify cross-UID read denial for Bob
    const aliceImgPath = `users/${ALICE_UID}/vehicles/veh_alice_car/side-image-prodtest.webp`;
    const saved = savePrivateBufferForOwner({
      uid: ALICE_UID,
      storagePath: aliceImgPath,
      buffer: optimized.buffer,
      contentType: 'image/webp',
    });
    assert.ok(saved);
    assert.ok(saved.sha256Hex.length === 64);

    const aliceRead = readPrivateBufferForOwner({ uid: ALICE_UID, storagePath: aliceImgPath });
    assert.ok(aliceRead);
    assert.equal(aliceRead.contentType, 'image/webp');
    assert.equal(aliceRead.buffer.equals(optimized.buffer), true);

    // Bob MUST NOT be able to read Alice's private side image
    const bobRead = readPrivateBufferForOwner({ uid: BOB_UID, storagePath: aliceImgPath });
    assert.equal(bobRead, null);

    // VehicleImageService accepts Alice's own storage path, but REJECTS Bob referencing Alice's path
    const imgCacheDir = makeTempDir('troppa-img-cache-');
    try {
      const imageService = new VehicleImageService(imgCacheDir);
      const aliceResolved = await imageService.resolveVehicleImage({
        vehicleType: 'carro',
        brand: 'MAZDA',
        model: 'CX-30',
        year: '2023',
        color: 'ROJO',
        userPhotoStoragePath: aliceImgPath,
        allowAiGeneration: false,
        callerId: `fb_${ALICE_UID}`,
      });
      assert.equal(aliceResolved.source, 'user_photo');
      assert.equal(aliceResolved.userPhotoStoragePath, aliceImgPath);

      const bobSpoofed = await imageService.resolveVehicleImage({
        vehicleType: 'carro',
        brand: 'MAZDA',
        model: 'CX-30',
        year: '2023',
        color: 'ROJO',
        userPhotoStoragePath: aliceImgPath,
        allowAiGeneration: false,
        callerId: `fb_${BOB_UID}`,
      });
      assert.notEqual(
        bobSpoofed.source,
        'user_photo',
        'Cross-UID userPhotoStoragePath must be strictly rejected'
      );
      assert.notEqual(bobSpoofed.userPhotoStoragePath, aliceImgPath);
    } finally {
      cleanupTempDir(imgCacheDir);
    }

    // Verify private files metadata lists Alice's file strictly for Alice and NOT for Bob
    const aliceFiles = listPrivateFilesMetadataForOwner(ALICE_UID);
    const bobFiles = listPrivateFilesMetadataForOwner(BOB_UID);
    assert.ok(aliceFiles.some((f) => f.storagePath === aliceImgPath));
    assert.equal(
      bobFiles.some((f) => f.storagePath === aliceImgPath),
      false
    );
  });

  it('3. One Pay payment security: retries on 503, blocks double charge even with forceNewOrder, rejects cross-UID, encrypts ledger at rest', async () => {
    const tmpDir = makeTempDir('troppa-onepay-prod-');
    const ledgerFile = path.join(tmpDir, 'onepay-ledger.enc.json');
    const webhookSecret = 'whsec_prod_test_secret_123456';
    const webhookToken = 'whtok_prod_test_token_654321';

    let postCalls = 0;
    let firstAttempt = true;
    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      assert.ok(url.startsWith(ONEPAY_OFFICIAL_BASE_URL), 'Must call official One Pay API host');

      if (method === 'POST' && url.endsWith('/v1/payments')) {
        postCalls += 1;
        // Simulate transient gateway 503 on first try -> retry must succeed with same x-idempotency
        if (firstAttempt) {
          firstAttempt = false;
          return new Response(JSON.stringify({ message: 'Service temporarily unavailable' }), {
            status: 503,
            headers: { 'content-type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify({
            id: 'pay_onepay_alice_001',
            status: 'pending',
            amount: 29900,
            currency: 'COP',
            payment_link: 'https://checkout.onepay.la/pay/pay_onepay_alice_001',
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        );
      }

      if (method === 'GET' && url.includes('/v1/payments/pay_onepay_alice_001')) {
        return new Response(
          JSON.stringify({
            id: 'pay_onepay_alice_001',
            status: 'approved',
            amount: 29900,
            currency: 'COP',
            payment_method: 'pse',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
    };

    const testEnv: NodeJS.ProcessEnv = {
      ONEPAY_API_KEY: 'sk_test_onepay_prod_audit_key',
      ONEPAY_WEBHOOK_SECRET: webhookSecret,
      ONEPAY_WEBHOOK_TOKEN: webhookToken,
      ONEPAY_ENVIRONMENT: 'sandbox',
      ONEPAY_PREMIUM_HISTORY_PRICE_COP: '29900',
    };

    try {
      const service = new OnePayService({
        ledgerPath: ledgerFile,
        fetchImpl: mockFetch,
      });

      // Step A: Create payment order -> automatically recovers from transient 503
      const created = await service.createPremiumHistoryPayment({
        uid: ALICE_UID,
        email: 'alice@example.com',
        plate: 'ABC123',
        vehicleId: 'veh_alice_car',
        env: testEnv,
      });
      assert.equal(created.ok, true);
      assert.equal(postCalls, 2, 'Should retry transient 503 once and succeed on attempt 2');
      assert.ok(created.transaction);
      assert.equal(created.transaction.amountCop, 29900, 'Server price must be authoritative');
      assert.equal(created.transaction.status, 'pendiente');

      const txId = created.transaction.transactionId;

      // Step B: Cross-UID isolation — Bob cannot read or verify Alice's transaction
      assert.equal(service.getTransactionForUid(BOB_UID, txId), null);
      const bobVerify = await service.verifyTransactionStatusWithOnePay({
        uid: BOB_UID,
        transactionId: txId,
        env: testEnv,
      });
      assert.equal(bobVerify.ok, false);
      assert.equal(bobVerify.statusCode, 404);

      // Step C: Verify transaction against One Pay -> transitions to 'aprobado'
      const verified = await service.verifyTransactionStatusWithOnePay({
        uid: ALICE_UID,
        transactionId: txId,
        env: testEnv,
      });
      assert.equal(verified.ok, true);
      assert.equal(verified.transaction?.status, 'aprobado');

      // Step D: Duplicate-charge prevention EVEN WITH forceNewOrder: true!
      const callsBeforeDuplicateAttempt = postCalls;
      const duplicateAttempt = await service.createPremiumHistoryPayment({
        uid: ALICE_UID,
        email: 'alice@example.com',
        plate: 'ABC123',
        vehicleId: 'veh_alice_car',
        forceNewOrder: true,
        env: testEnv,
      });
      assert.equal(duplicateAttempt.ok, true);
      assert.equal(duplicateAttempt.reusedExisting, true);
      assert.equal(duplicateAttempt.transaction?.transactionId, txId);
      assert.equal(
        postCalls,
        callsBeforeDuplicateAttempt,
        'Must NEVER call One Pay to charge twice when an approved unfulfilled order exists'
      );

      // Step E: Ledger encrypted at rest on disk (zero plaintext plate/paymentId/email!)
      const rawDisk = fs.readFileSync(ledgerFile, 'utf8');
      const parsedDisk = JSON.parse(rawDisk) as { version?: number; encrypted?: string };
      assert.equal(parsedDisk.version, 2);
      assert.ok(typeof parsedDisk.encrypted === 'string' && parsedDisk.encrypted.startsWith('v1:'));
      assert.equal(rawDisk.includes('ABC123'), false, 'Plate must not appear in plaintext on disk');
      assert.equal(
        rawDisk.includes('pay_onepay_alice_001'),
        false,
        'Provider payment ID must not appear in plaintext on disk'
      );

      // Step F: Fresh OnePayService instance decrypts and recovers Alice's approved order cleanly
      const reloaded = new OnePayService({
        ledgerPath: ledgerFile,
        fetchImpl: mockFetch,
      });
      const recovered = reloaded.getTransactionForUid(ALICE_UID, txId);
      assert.ok(recovered);
      assert.equal(recovered.status, 'aprobado');
      assert.equal(recovered.plate, 'ABC123');

      // Step G: Official webhook signature + rejection flow for a second vehicle (Bob)
      const bobLedgerFile = path.join(tmpDir, 'onepay-bob-ledger.enc.json');
      let bobPost = 0;
      const bobService = new OnePayService({
        ledgerPath: bobLedgerFile,
        fetchImpl: async () => {
          bobPost += 1;
          return new Response(
            JSON.stringify({
              id: `pay_bob_${bobPost}`,
              status: 'pending',
              amount: 29900,
              currency: 'COP',
              payment_link: `https://checkout.onepay.la/pay/pay_bob_${bobPost}`,
            }),
            { status: 201, headers: { 'content-type': 'application/json' } }
          );
        },
      });
      const bobOrder = await bobService.createPremiumHistoryPayment({
        uid: BOB_UID,
        plate: 'DEF789',
        vehicleId: 'veh_bob_suv',
        env: testEnv,
      });
      assert.ok(bobOrder.transaction);

      const whPayload = {
        event: { id: 'evt_bob_rej_001', type: 'payment.rejected' },
        data: {
          id: 'pay_bob_1',
          external_id: bobOrder.transaction.transactionId,
          status: 'rejected',
          amount: 29900,
          currency: 'COP',
        },
      };
      const whBody = JSON.stringify(whPayload);
      const whSig = crypto.createHmac('sha256', webhookSecret).update(whBody).digest('hex');
      const sigCheck = verifyOnePayWebhookSignature({
        rawBody: Buffer.from(whBody, 'utf8'),
        signatureHeader: whSig,
        webhookTokenHeader: webhookToken,
        webhookSecret,
        webhookToken,
      });
      assert.equal(sigCheck.valid, true);

      const whResult = bobService.processVerifiedWebhookEvent(whPayload);
      assert.equal(whResult.handled, true);
      assert.equal(whResult.transaction?.status, 'rechazado');
    } finally {
      cleanupTempDir(tmpDir);
    }
  });

  it('4. Automatic A4 PDF generation, free re-download for owner, strict cross-UID denial & PII-free QR verification', async () => {
    const report = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      intelligence: null,
      bundle: null,
    });
    report.vehicleId = 'veh_alice_car';

    const generated = await generateAndStorePremiumVehiclePdf({
      report,
      uid: ALICE_UID,
      vehicleId: 'veh_alice_car',
      sideImageStoragePath: null,
      baseUrl: 'https://troppa.co',
    });

    assert.equal(generated.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(generated.metadata.storagePath?.startsWith(`users/${ALICE_UID}/`));
    assert.equal(generated.metadata.fileName.startsWith('Troppa_Historial_Vehicular_ABC123_'), true);

    // Alice can re-download her purchased PDF freely with a fresh signed URL
    const aliceAccess = verifyStoredPremiumPdfAccess({
      uid: ALICE_UID,
      storagePath: generated.metadata.storagePath!,
    });
    assert.equal(aliceAccess.exists, true);
    assert.ok(aliceAccess.temporaryUrl);
    assert.equal(aliceAccess.sizeBytes, generated.buffer.byteLength);

    // Bob MUST be strictly denied access to Alice's PDF
    const bobAccess = verifyStoredPremiumPdfAccess({
      uid: BOB_UID,
      storagePath: generated.metadata.storagePath!,
    });
    assert.equal(bobAccess.exists, false);
    assert.equal(bobAccess.temporaryUrl, null);

    // Public QR verification confirms authenticity with masked plate and ZERO private document access
    const qrUrl = new URL(generated.metadata.verificationUrl);
    const token = qrUrl.searchParams.get('v') ?? '';
    const qrResult = verifyReportQrToken(generated.metadata.reportNumber, token);
    assert.equal(qrResult.valid, true);
    assert.equal(qrResult.downloadAvailableViaQr, false);
    assert.equal(qrResult.maskedPlate, 'AB•••3');
    assert.notEqual(qrResult.maskedPlate, 'ABC123');
  });

  it('5. Encrypted VehicleQueryCacheService: encrypts disk files, isolates UIDs, expires & purges per-UID (Ley 1581)', async () => {
    const tmpDir = makeTempDir('troppa-cache-prod-');
    try {
      const cache = new VehicleQueryCacheService({
        cacheDir: tmpDir,
        persistToDisk: true,
      });

      let upstreamCalls = 0;
      const runFor = async (uid: string, plate: string, nowMs: number) =>
        cache.executeWithIntelligentCache({
          uid,
          vehicleId: `veh_${plate}`,
          plate,
          providerId: 'placapi',
          providerName: 'PlacAPI',
          endpoint: '/api/consulta-full',
          domain: 'soat',
          providerMaxRetentionDays: 30,
          triggerMode: 'initial',
          nowMs,
          fetcher: async () => {
            upstreamCalls += 1;
            return {
              ok: true,
              payload: { secretPlateMarker: plate, soatStatus: 'VIGENTE' },
              verificationStatus: 'verified',
              authorizedResult: {
                reportId: `rep_${plate}_${nowMs}`,
                completeness: 'complete',
                summaryHeadline: `SOAT vigente para ${plate}`,
                recordsCount: 1,
                fieldsUpdated: ['soat'],
                hasAlerts: false,
                highlights: { soatStatus: 'VIGENTE' },
              },
              sourceUpdatedAt: new Date(nowMs).toISOString(),
              creditsConsumed: 3,
            };
          },
        });

      const t0 = Date.now();
      const firstAlice = await runFor(ALICE_UID, 'ABC123', t0);
      assert.equal(firstAlice.servedFromCache, false);
      assert.equal(upstreamCalls, 1);

      // Second open for Alice -> zero-credit cache hit
      const secondAlice = await runFor(ALICE_UID, 'ABC123', t0 + 60_000);
      assert.equal(secondAlice.servedFromCache, true);
      assert.equal(secondAlice.record.creditsConsumed, 0);
      assert.equal(upstreamCalls, 1);

      // Bob querying same plate MUST NOT reuse Alice's private cached record
      const firstBob = await runFor(BOB_UID, 'ABC123', t0 + 65_000);
      assert.equal(firstBob.servedFromCache, false);
      assert.equal(upstreamCalls, 2);

      // Verify on-disk cache files are encrypted AES-256-GCM (zero plaintext plate or payload!)
      const cacheFiles = fs.readdirSync(tmpDir).filter((f) => f.endsWith('.json'));
      assert.equal(cacheFiles.length, 2);
      for (const file of cacheFiles) {
        const raw = fs.readFileSync(path.join(tmpDir, file), 'utf8');
        const parsed = JSON.parse(raw) as { version?: number; encrypted?: string };
        assert.equal(parsed.version, 2);
        assert.ok(parsed.encrypted?.startsWith('v1:'));
        assert.equal(raw.includes('ABC123'), false, 'Plate must be encrypted on disk');
        assert.equal(raw.includes('secretPlateMarker'), false, 'Payload must be encrypted on disk');
      }

      // Ley 1581 right-to-erasure for Alice removes ONLY Alice's cache leaving Bob intact
      const removedAlice = cache.purgeOwnerCache(ALICE_UID);
      assert.equal(removedAlice, 1);
      assert.equal(cache.listOwnerRecords({ uid: ALICE_UID }).length, 0);
      assert.equal(cache.listOwnerRecords({ uid: BOB_UID }).length, 1);

      // Future expiry sweep purges Bob's expired cache entry
      const purgedExpired = cache.purgeExpiredEntries(t0 + 45 * 86_400_000);
      assert.equal(purgedExpired, 1);
      assert.equal(cache.listOwnerRecords({ uid: BOB_UID, nowMs: t0 + 45 * 86_400_000 }).length, 0);
    } finally {
      cleanupTempDir(tmpDir);
    }
  });

  it('6. Production observability: bounded AsyncJobQueue concurrency, PerformanceMonitor, encrypted AuditTrail redaction & signed account backup', async () => {
    // 6A. AsyncJobQueue enforces maxConcurrency=2
    const queue = new AsyncJobQueue({ maxConcurrency: 2, maxQueueSize: 10 });
    let activeNow = 0;
    let peakActive = 0;
    const jobs = Array.from({ length: 6 }, (_, i) =>
      queue.enqueue(async () => {
        activeNow += 1;
        peakActive = Math.max(peakActive, activeNow);
        await new Promise((r) => setTimeout(r, 15));
        activeNow -= 1;
        return i * 2;
      })
    );
    const jobResults = await Promise.all(jobs);
    assert.deepEqual(jobResults, [0, 2, 4, 6, 8, 10]);
    assert.equal(peakActive, 2, 'Peak concurrency must never exceed maxConcurrency');
    assert.equal(queue.getStats().completed, 6);

    // 6B. PerformanceMonitor records route latencies & provider cache ratios
    const monitor = new PerformanceMonitor();
    monitor.recordHttpRequest('GET', '/api/v1/payments/onepay/orders/TRP-OP-123456/status', 200, 42);
    monitor.recordHttpRequest('GET', '/api/v1/payments/onepay/orders/TRP-OP-999999/status', 200, 118);
    monitor.recordProviderCall({ provider: 'placapi', ok: true, durationMs: 250, cacheHit: false });
    monitor.recordProviderCall({ provider: 'placapi', ok: true, durationMs: 4, cacheHit: true });
    const snap = monitor.getSnapshot();
    assert.equal(snap.totalApiRequests, 2);
    assert.equal(snap.routes.length, 1, 'Dynamic transaction IDs must coalesce into single route bucket');
    assert.equal(snap.providers[0].cacheHitRatio, 0.5);

    // 6C. Encrypted ProductionAuditTrail redacts secrets/PANs & isolates per UID
    const tmpDir = makeTempDir('troppa-audit-prod-');
    const auditFile = path.join(tmpDir, 'audit.enc.json');
    try {
      const audit = new ProductionAuditTrail({ filePath: auditFile, persistToDisk: true });
      audit.record({
        uid: ALICE_UID,
        action: 'payment_verified',
        resource: 'onepay',
        plate: 'ABC123',
        outcome: 'ok',
        detail: 'Key sk_live_secret_999999999 Bearer abc.def.ghi PAN 4111111111111111',
      });
      audit.record({
        uid: BOB_UID,
        action: 'pdf_accessed',
        resource: 'premium_pdf',
        plate: 'DEF789',
        outcome: 'ok',
        detail: 'Descarga gratuita verificada',
      });

      const aliceEntries = audit.listForUid(ALICE_UID);
      assert.equal(aliceEntries.length, 1);
      assert.equal(aliceEntries[0].detail.includes('sk_live_'), false);
      assert.equal(aliceEntries[0].detail.includes('4111111111111111'), false);
      assert.equal(aliceEntries[0].detail.includes('[REDACTED_KEY]'), true);
      assert.equal(aliceEntries[0].detail.includes('[REDACTED_PAN]'), true);

      // Raw disk file must be AES-256-GCM encrypted
      const rawAuditDisk = fs.readFileSync(auditFile, 'utf8');
      assert.equal(rawAuditDisk.includes(ALICE_UID), false);
      assert.equal(rawAuditDisk.includes('Descarga gratuita'), false);

      // Signed account backup integrity check
      const backup = buildSignedAccountBackup(ALICE_UID, {
        vehiclesCount: 2,
        auditLogs: aliceEntries,
      });
      assert.equal(verifySignedAccountBackup(backup), true);

      // Tampering with backup invalidates SHA-256 checksum
      const tampered = {
        ...backup,
        data: { ...backup.data, vehiclesCount: 99 },
      };
      assert.equal(verifySignedAccountBackup(tampered), false);
    } finally {
      cleanupTempDir(tmpDir);
    }
  });
});
