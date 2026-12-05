import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteAuthorizedVehicle,
  executeIntegralVehicleLookup,
  getAuthorizedVehicleById,
  getGlobalProvidersStatusReport,
  listOwnerNotifications,
  purgeOwnerPersonalData,
  refreshAuthorizedVehicle,
  resetLookupStoreForTests,
  runVehicleMonitoringCycle,
  syncOwnerVerifiedOfficialData,
} from './vehicleLookupEngine.ts';
import {
  checkVehicleLookupRateLimit,
  decryptSensitiveValue,
  encryptSensitiveValue,
  resetVehicleLookupRateLimitsForTests,
} from './vehicleSecurity.ts';

test('AES-256-GCM encrypts and decrypts sensitive values cleanly and rejects tampered ciphertexts', () => {
  const secret = 'VIN-9BWZZZ377VT004251';
  const cipher = encryptSensitiveValue(secret);
  assert.notEqual(cipher, secret);
  assert.equal(decryptSensitiveValue(cipher), secret);
  assert.equal(decryptSensitiveValue(`${cipher}tampered`), null);
});

test('Anti-enumeration rate limiter blocks excessive lookup attempts', () => {
  resetVehicleLookupRateLimitsForTests();
  const key = 'test-ip-127';
  for (let i = 0; i < 3; i++) {
    assert.equal(checkVehicleLookupRateLimit(key, 3, 60_000).allowed, true);
  }
  const blocked = checkVehicleLookupRateLimit(key, 3, 60_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test('Integral lookup runs 9 adapters in parallel, enforces ownership isolation, and never stores raw cedula', async () => {
  resetLookupStoreForTests();

  const rawCedula = '1020304050';
  const lookup = await executeIntegralVehicleLookup({
    ownerId: 'owner-alpha',
    plate: 'KLO456',
    documentType: 'CC',
    documentNumber: rawCedula,
    vehicleCategory: 'carro',
    cityCode: 'bogota',
    dataTreatmentAuthorized: true,
    ownerQueryAuthorized: true,
  });

  assert.equal(lookup.ok, true);
  if (!lookup.ok) return;

  assert.equal(lookup.dossier.plate, 'KLO456');
  assert.equal(lookup.dossier.maskedOwnerDoc, 'CC ••••050');
  assert.equal(lookup.dossier.providers.length, 9);
  assert.equal(lookup.dossier.restrictions.status, 'operational');
  assert.equal(lookup.dossier.consentReceipt.rawDocumentStored, false);

  // Security check: serialized dossier MUST NOT contain the raw cedula anywhere
  const serialized = JSON.stringify(lookup.dossier);
  assert.equal(serialized.includes(rawCedula), false);

  // Ownership isolation check: owner-beta MUST be denied access
  const otherAccess = getAuthorizedVehicleById('owner-beta', lookup.dossier.id);
  assert.equal(otherAccess.found, true);
  assert.equal(otherAccess.authorized, false);
  assert.equal(otherAccess.dossier, null);

  const otherRefresh = await refreshAuthorizedVehicle({
    ownerId: 'owner-beta',
    vehicleId: lookup.dossier.id,
  });
  assert.equal(otherRefresh.ok, false);
  if (!otherRefresh.ok) assert.equal(otherRefresh.statusCode, 403);

  const otherDelete = deleteAuthorizedVehicle('owner-beta', lookup.dossier.id);
  assert.equal(otherDelete.ok, false);
  if (!otherDelete.ok) assert.equal(otherDelete.statusCode, 403);
});

test('Verified official sync separates vehicle vs owner fines, masks VIN/motor, and deduplicates monitoring alerts', async () => {
  resetLookupStoreForTests();

  const lookup = await executeIntegralVehicleLookup({
    ownerId: 'owner-gamma',
    plate: 'MTR89G',
    documentType: 'CC',
    documentNumber: '1019001234',
    vehicleCategory: 'moto',
    cityCode: 'medellin',
    dataTreatmentAuthorized: true,
    ownerQueryAuthorized: true,
  });
  assert.equal(lookup.ok, true);
  if (!lookup.ok) return;

  const in14Days = new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);

  const sync = syncOwnerVerifiedOfficialData({
    ownerId: 'owner-gamma',
    vehicleId: lookup.dossier.id,
    patch: {
      brand: 'Yamaha',
      line: 'MT-03',
      modelYear: '2024',
      engineNumber: 'G3J6E0045812',
      vin: '9FKDG3510R0045812',
      soatExpiryDate: in14Days,
      soatInsurerName: 'Seguros SURA',
      newFine: {
        infractionNumber: 'CMP-998877',
        kind: 'comparendo',
        scope: 'owner_person',
        date: '2026-05-01',
        transitAuthority: 'Movilidad Medellín',
        description: 'Infracción asociada al propietario',
        originalAmountCop: 650000,
        pendingAmountCop: 650000,
      },
    },
  });

  assert.equal(sync.ok, true);
  if (!sync.ok) return;

  // Engine & VIN must be masked
  assert.ok(sync.dossier.runt.maskedEngineNumber?.includes('5812'));
  assert.equal(sync.dossier.runt.maskedEngineNumber?.includes('G3J6E'), false);
  assert.ok(sync.dossier.runt.maskedVin?.includes('5812'));
  assert.equal(sync.dossier.runt.maskedVin?.includes('9FKDG'), false);

  // Owner fine MUST NOT be attributed to vehicleFines
  assert.equal(sync.dossier.fines.vehicleFines.length, 0);
  assert.equal(sync.dossier.fines.ownerPersonFines.length, 1);
  assert.equal(sync.dossier.soat.classification, 'proximo_a_vencer');
  assert.equal(sync.dossier.soat.tone, 'yellow');

  // Monitoring cycle deduplication: running twice must NOT create duplicate notifications
  const cycle1 = runVehicleMonitoringCycle(new Date());
  const countAfter1 = listOwnerNotifications('owner-gamma').notifications.length;
  const cycle2 = runVehicleMonitoringCycle(new Date());
  const countAfter2 = listOwnerNotifications('owner-gamma').notifications.length;

  assert.equal(cycle1.evaluatedVehicles, 1);
  assert.equal(cycle2.newNotifications, 0);
  assert.equal(countAfter2, countAfter1);

  // Ley 1581 personal data purge
  const purged = purgeOwnerPersonalData('owner-gamma');
  assert.equal(purged.deletedVehicles, 1);
  assert.equal(listOwnerNotifications('owner-gamma').notifications.length, 0);
});

test('Provider status report transparently separates operational vs pending adapters', () => {
  const report = getGlobalProvidersStatusReport();
  assert.equal(report.providers.length, 9);
  assert.ok(report.operationalCount >= 1);
  assert.ok(report.providers.some((p) => p.id === 'pico_y_placa' && p.operational));
  assert.ok(report.providers.some((p) => p.id === 'runt' && !p.operational));
});
