import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFirestoreVehiclePayload,
  canPersistTroppiConversation,
  computeRetentionExpiryIso,
  DEFAULT_USER_PRIVACY_SETTINGS,
  isRecordExpired,
  PROVIDER_RETENTION_POLICIES,
  reconstructGarageFromCloudDocs,
  sanitizeDriverDocs,
  sanitizePrivacySettings,
  sanitizeTroppiTurns,
} from './cloudPersistenceLogic';
import { createVehicleByPlate } from './garageLogic';

test('provider retention policy computes valid future ISO expiry and detects expired records', () => {
  const baseMs = Date.parse('2026-06-01T00:00:00.000Z');
  const exp30 = computeRetentionExpiryIso(PROVIDER_RETENTION_POLICIES.apiVehicleHistoryDays, baseMs);
  assert.equal(exp30, '2026-07-01T00:00:00.000Z');
  assert.equal(isRecordExpired(exp30, Date.parse('2026-06-15T00:00:00.000Z')), false);
  assert.equal(isRecordExpired(exp30, Date.parse('2026-07-02T00:00:00.000Z')), true);
});

test('sanitizePrivacySettings enforces provider retention upper bounds and Troppi privacy gate', () => {
  const clamped = sanitizePrivacySettings({
    saveTroppiConversations: false,
    apiCacheRetentionDays: 9999,
    troppiRetentionDays: 500,
    providerRetentionConsentVersion: 'ley1581-2026',
  });
  assert.equal(clamped.saveTroppiConversations, false);
  assert.equal(clamped.apiCacheRetentionDays, 90);
  assert.equal(clamped.troppiRetentionDays, 90);
  assert.equal(canPersistTroppiConversation(clamped), false);
  assert.equal(canPersistTroppiConversation(DEFAULT_USER_PRIVACY_SETTINGS), true);
});

test('sanitizeTroppiTurns caps conversation turns at 40 and truncates oversized text', () => {
  const noisy = Array.from({ length: 55 }, (_, i) => ({
    id: `m-${i}`,
    role: (i % 2 === 0 ? 'user' : 'troppi') as 'user' | 'troppi',
    text: `${'x'.repeat(4000)}-${i}`,
  }));
  const cleaned = sanitizeTroppiTurns(noisy);
  assert.equal(cleaned.length, 40);
  assert.equal(cleaned[0].text.length, 3600);
});

test('sanitizeDriverDocs validates ISO dates and clamps string lengths', () => {
  const docs = sanitizeDriverDocs({
    driverLicenseExpiryDate: '2028-11-20',
    driverLicenseCategory: 'A2 / B1',
    allRiskExpiryDate: 'not-a-date',
    allRiskInsurer: 'Seguros SURA',
    allRiskPolicyNumber: 'POL-12345',
  });
  assert.equal(docs.driverLicenseExpiryDate, '2028-11-20');
  assert.equal(docs.allRiskExpiryDate, null);
  assert.equal(docs.allRiskInsurer, 'Seguros SURA');
  assert.equal(docs.allRiskPolicyNumber, 'POL-12345');
});

test('buildFirestoreVehiclePayload and reconstructGarageFromCloudDocs round-trip vehicle + selected activeVehicleId', () => {
  const moto = createVehicleByPlate({
    plate: 'ABC12D',
    type: 'moto',
    city: 'medellin',
    brand: 'Yamaha',
    model: 'MT-03',
    year: '2024',
  });
  moto.profile.documents.soatExpiryDate = '2027-02-15';
  moto.profile.documents.rtmExpiryDate = '2027-03-20';
  moto.profile.odometer.currentKm = 14250;

  const payload = buildFirestoreVehiclePayload({
    uid: 'uid_user_1',
    vehicle: moto,
    isPrimary: true,
    imageUrl: 'https://firebasestorage.googleapis.com/v0/b/test/o/moto.webp',
    imageSource: 'user_url',
  });

  assert.equal(payload.ownerId, 'uid_user_1');
  assert.equal(payload.plate, 'ABC12D');
  assert.equal(payload.vehicleClass, 'moto');
  assert.equal(payload.soatExpiryDate, '2027-02-15');
  assert.equal(payload.rtmExpiryDate, '2027-03-20');

  const reconstructed = reconstructGarageFromCloudDocs({
    vehicleDocs: [{ id: moto.id, data: payload }],
    activeVehicleId: moto.id,
  });

  assert.equal(reconstructed.activeVehicleId, moto.id);
  assert.equal(reconstructed.vehicles.length, 1);
  assert.equal(reconstructed.vehicles[0].plate, 'ABC12D');
  assert.equal(reconstructed.vehicles[0].profile.vehicle.brand, 'Yamaha');
  assert.equal(reconstructed.vehicles[0].profile.odometer.currentKm, 14250);
  assert.equal(reconstructed.vehicles[0].meta.city, 'medellin');
});

test('buildFirestoreVehiclePayload and reconstructGarageFromCloudDocs preserve all 15 vehicle attributes and deduplicate plates across devices', () => {
  const car = createVehicleByPlate({
    plate: 'KLO456',
    type: 'carro',
    city: 'bogota',
    brand: 'Mazda',
    model: '3',
    line: 'Grand Touring',
    year: '2024',
    color: 'Rojo Diamante',
    displacementCc: '2000',
    vehicleClassLabel: 'Automóvil',
    bodywork: 'Sedán',
    fuelType: 'Gasolina',
    maskedOwnerDoc: 'CC ******4321',
    sideImageStoragePath: 'users/uid_1/vehicles/veh_car_1/vehicle_side_render/side.webp',
    authorizedTechnicalInfo: {
      organismoTransito: 'SDM Bogotá',
      fechaMatricula: '2023-05-20',
      numeroLicenciaTransito: '10029912',
      estadoVehiculo: 'ACTIVO',
      maskedVin: '3MZBP***1234',
      pasajeros: 5,
      puertas: 4,
      valorComercialFasecolda: 118500000,
      codigoFasecolda: '05601092',
      sourceProvider: 'placapi',
      verifiedAt: '2026-12-10T08:30:00.000Z',
    },
    lookupHistory: [
      {
        id: 'hist_doc_1',
        consultedAt: '2026-12-10T08:30:00.000Z',
        provider: 'placapi',
        summary: 'Consulta integral RUNT + SIMIT',
        cached: false,
        sourcesCount: 5,
      },
    ],
  });
  car.profile.documents.soatExpiryDate = '2027-06-15';
  car.profile.documents.rtmExpiryDate = '2027-07-20';

  const payload = buildFirestoreVehiclePayload({
    uid: 'uid_1',
    vehicle: car,
    isPrimary: true,
    sideImageStoragePath: 'users/uid_1/vehicles/veh_car_1/vehicle_side_render/side.webp',
  });

  assert.equal(payload.vehicleClassLabel, 'Automóvil');
  assert.equal(payload.bodywork, 'Sedán');
  assert.equal(payload.fuelType, 'Gasolina');
  assert.equal(payload.sideImageStoragePath, 'users/uid_1/vehicles/veh_car_1/vehicle_side_render/side.webp');
  assert.equal((payload.authorizedTechnicalInfo as Record<string, unknown>).organismoTransito, 'SDM Bogotá');
  assert.equal((payload.lookupHistory as unknown[]).length, 1);

  // Simulate duplicate legacy doc in Firestore for same plate + extra vehicleHistories + Storage manifest
  const staleDuplicatePayload = {
    ...payload,
    color: 'Color viejo',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const freshPayload = {
    ...payload,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
  };

  const recovered = reconstructGarageFromCloudDocs({
    vehicleDocs: [
      { id: 'veh_stale', data: staleDuplicatePayload },
      { id: car.id, data: freshPayload },
    ],
    activeVehicleId: car.id,
    vehicleHistories: [
      {
        id: 'vh_extra',
        plate: 'KLO456',
        provider: 'placapi',
        consultedAt: '2026-12-12T15:00:00.000Z',
        summaryText: 'Revalidación de caché local',
        cached: true,
        sourcesCount: 6,
      },
    ],
    filesManifest: [
      {
        vehicleId: car.id,
        plate: 'KLO456',
        category: 'vehicle_side_render',
        storagePath: 'users/uid_1/vehicles/veh_car_1/vehicle_side_render/side.webp',
      },
    ],
  });

  assert.equal(recovered.vehicles.length, 1);
  const v = recovered.vehicles[0];
  assert.equal(v.id, car.id);
  assert.equal(v.plate, 'KLO456');
  assert.equal(v.createdAt, '2026-06-01T00:00:00.000Z');
  assert.equal(v.updatedAt, '2026-12-15T10:00:00.000Z');
  assert.equal(v.meta.color, 'Rojo Diamante');
  assert.equal(v.meta.vehicleClassLabel, 'Automóvil');
  assert.equal(v.meta.bodywork, 'Sedán');
  assert.equal(v.meta.fuelType, 'Gasolina');
  assert.equal(v.meta.sideImageStoragePath, 'users/uid_1/vehicles/veh_car_1/vehicle_side_render/side.webp');
  assert.equal(v.meta.authorizedTechnicalInfo?.organismoTransito, 'SDM Bogotá');
  assert.equal(v.meta.authorizedTechnicalInfo?.valorComercialFasecolda, 118500000);
  assert.equal(v.meta.lookupHistory?.length, 2);
});

test('persists and recovers permanent vehicle image metadata (generation, version, verificationStatus, createdAt) across sign-out/sign-in without cross-vehicle contamination', () => {
  const mt03 = createVehicleByPlate({
    plate: 'MTO03G',
    type: 'moto',
    city: 'medellin',
    brand: 'Yamaha',
    model: 'MT-03',
    line: 'MT-03',
    version: 'ABS',
    generation: '2nd Gen',
    year: '2025',
    color: 'Negro',
    bodywork: 'Naked',
    sideImageStoragePath: 'users/uid_owner_99/vehicles/veh_mt03/side-renders/v4_mt03.webp',
    sideImageSource: 'gemini_representative',
    imageCreatedAt: '2026-12-18T12:00:00.000Z',
    imageVerificationStatus: 'verified',
    imageIsRepresentative: true,
  });

  const bydEv = createVehicleByPlate({
    plate: 'EVY205',
    type: 'carro',
    city: 'bogota',
    brand: 'BYD',
    model: 'Yuan Plus',
    line: 'Yuan Plus EV',
    version: 'GL',
    generation: '1st Gen',
    year: '2025',
    color: 'Azul',
    bodywork: 'SUV',
    powertrain: 'electrico',
    sideImageStoragePath: 'users/uid_owner_99/vehicles/veh_byd/photos/photo_real.webp',
    sideImageSource: 'user_photo',
    imageCreatedAt: '2026-12-18T13:30:00.000Z',
    imageVerificationStatus: 'user_confirmed',
    imageIsRepresentative: false,
  });

  const mt03Doc = buildFirestoreVehiclePayload({
    uid: 'uid_owner_99',
    vehicle: mt03,
    isPrimary: true,
  });
  const bydDoc = buildFirestoreVehiclePayload({
    uid: 'uid_owner_99',
    vehicle: bydEv,
    isPrimary: false,
  });

  assert.equal(mt03Doc.generation, '2nd Gen');
  assert.equal(mt03Doc.version, 'ABS');
  assert.equal(mt03Doc.imageSource, 'gemini_representative');
  assert.equal(mt03Doc.imageCreatedAt, '2026-12-18T12:00:00.000Z');
  assert.equal(mt03Doc.imageVerificationStatus, 'verified');
  assert.equal(mt03Doc.imageIsRepresentative, true);

  assert.equal(bydDoc.generation, '1st Gen');
  assert.equal(bydDoc.imageSource, 'user_photo');
  assert.equal(bydDoc.imageVerificationStatus, 'user_confirmed');
  assert.equal(bydDoc.imageIsRepresentative, false);

  // Simulate sign-out -> fresh device sign-in recovery strictly from Firestore docs
  const recovered = reconstructGarageFromCloudDocs({
    vehicleDocs: [
      { id: mt03.id, data: mt03Doc },
      { id: bydEv.id, data: bydDoc },
    ],
    activeVehicleId: mt03.id,
  });

  assert.equal(recovered.vehicles.length, 2);
  const recMt03 = recovered.vehicles.find((v) => v.plate === 'MTO03G');
  const recByd = recovered.vehicles.find((v) => v.plate === 'EVY205');
  assert.ok(recMt03 && recByd);
  assert.equal(recMt03.meta.generation, '2nd Gen');
  assert.equal(recMt03.meta.version, 'ABS');
  assert.equal(recMt03.meta.sideImageSource, 'gemini_representative');
  assert.equal(recMt03.meta.imageCreatedAt, '2026-12-18T12:00:00.000Z');
  assert.equal(recMt03.meta.imageVerificationStatus, 'verified');
  assert.equal(recMt03.meta.imageIsRepresentative, true);
  assert.equal(
    recMt03.meta.sideImageStoragePath,
    'users/uid_owner_99/vehicles/veh_mt03/side-renders/v4_mt03.webp'
  );

  assert.equal(recByd.meta.generation, '1st Gen');
  assert.equal(recByd.meta.sideImageSource, 'user_photo');
  assert.equal(recByd.meta.imageVerificationStatus, 'user_confirmed');
  assert.equal(recByd.meta.imageIsRepresentative, false);
  assert.notEqual(recMt03.meta.sideImageStoragePath, recByd.meta.sideImageStoragePath);
});


