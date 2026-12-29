import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfflineSnapshotStorageKey,
  buildPendingSyncQueueStorageKey,
  collectPrivateLocalStorageKeysToPurge,
  enqueuePendingSyncOperation,
  isOfflineOrTransientNetworkError,
  reconcileDriverDocs,
  reconcileFinesStore,
  reconcileGarageWithCloud,
  reconcileInsuranceStore,
  reconcileNotifications,
  reconcilePreferencesByTimestamp,
  reconcileRtmStore,
  removePendingSyncOperations,
  type PendingSyncOperation,
} from './crossDeviceSyncLogic';
import {
  createVehicleByPlate,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from './garageLogic';

function makeVehicle(params: {
  id: string;
  plate: string;
  type?: 'carro' | 'moto';
  brand?: string;
  color?: string;
  km?: number;
  createdAt: string;
  updatedAt: string;
}): GarageVehicleRecord {
  const v = createVehicleByPlate({
    plate: params.plate,
    type: params.type ?? 'carro',
    city: 'bogota',
    brand: params.brand ?? 'Mazda',
    color: params.color ?? 'Rojo',
  });
  return {
    ...v,
    id: params.id,
    createdAt: params.createdAt,
    updatedAt: params.updatedAt,
    profile: {
      ...v.profile,
      vehicle: {
        ...v.profile.vehicle,
        brand: params.brand ?? 'Mazda',
      },
      odometer: {
        ...v.profile.odometer,
        currentKm: params.km ?? 10000,
      },
    },
    meta: {
      ...v.meta,
      color: params.color ?? 'Rojo',
    },
  };
}

test('reconcileGarageWithCloud: newer cloud vehicle is NEVER overwritten by stale offline edit', () => {
  const cloudVeh = makeVehicle({
    id: 'veh_cloud_1',
    plate: 'ABC123',
    brand: 'Mazda',
    color: 'Gris Máquina (editado en iOS)',
    km: 48500,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-05-10T18:00:00.000Z',
  });
  const staleOfflineVeh = makeVehicle({
    id: 'veh_local_temp',
    plate: 'abc-123',
    brand: 'Mazda',
    color: 'Rojo Viejo',
    km: 42000,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-05-09T12:00:00.000Z',
  });

  const result = reconcileGarageWithCloud({
    cloud: { version: 2, activeVehicleId: 'veh_cloud_1', vehicles: [cloudVeh] },
    local: { version: 2, activeVehicleId: 'veh_local_temp', vehicles: [staleOfflineVeh] },
  });

  assert.equal(result.merged.vehicles.length, 1);
  assert.equal(result.merged.vehicles[0].id, 'veh_cloud_1');
  assert.equal(result.merged.vehicles[0].meta.color, 'Gris Máquina (editado en iOS)');
  assert.equal(result.merged.vehicles[0].profile.odometer.currentKm, 48500);
  assert.equal(result.hasLocalChangesToPush, false);
});

test('reconcileGarageWithCloud: newer offline edit wins over older cloud vehicle while preserving canonical cloud ID', () => {
  const olderCloudVeh = makeVehicle({
    id: 'veh_cloud_1',
    plate: 'XYZ98E',
    type: 'moto',
    brand: 'Yamaha',
    color: 'Negro',
    km: 12000,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-05-08T10:00:00.000Z',
  });
  const newerOfflineVeh = makeVehicle({
    id: 'veh_local_99',
    plate: 'XYZ98E',
    type: 'moto',
    brand: 'Yamaha',
    color: 'Azul Racing (offline)',
    km: 13450,
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-05-11T09:30:00.000Z',
  });

  const result = reconcileGarageWithCloud({
    cloud: { version: 2, activeVehicleId: 'veh_cloud_1', vehicles: [olderCloudVeh] },
    local: { version: 2, activeVehicleId: 'veh_local_99', vehicles: [newerOfflineVeh] },
  });

  assert.equal(result.merged.vehicles.length, 1);
  assert.equal(result.merged.vehicles[0].id, 'veh_cloud_1');
  assert.equal(result.merged.vehicles[0].meta.color, 'Azul Racing (offline)');
  assert.equal(result.merged.vehicles[0].profile.odometer.currentKm, 13450);
  assert.equal(result.hasLocalChangesToPush, true);
});

test('reconcileGarageWithCloud: merges distinct vehicles added offline and on another device with ZERO duplicate plates', () => {
  const androidCar = makeVehicle({
    id: 'veh_android',
    plate: 'KLM456',
    type: 'carro',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-10T10:00:00.000Z',
  });
  const offlineMoto = makeVehicle({
    id: 'veh_offline_moto',
    plate: 'MTO78D',
    type: 'moto',
    createdAt: '2026-05-10T11:00:00.000Z',
    updatedAt: '2026-05-10T11:00:00.000Z',
  });

  const cloud: VirtualGarageState = {
    version: 2,
    activeVehicleId: 'veh_android',
    vehicles: [androidCar],
  };
  const local: VirtualGarageState = {
    version: 2,
    activeVehicleId: 'veh_offline_moto',
    vehicles: [offlineMoto],
  };

  const result = reconcileGarageWithCloud({
    cloud,
    local,
    cloudActiveVehicleUpdatedAt: '2026-05-10T10:00:00.000Z',
    localActiveVehicleUpdatedAt: '2026-05-10T11:05:00.000Z',
  });

  assert.equal(result.merged.vehicles.length, 2);
  assert.deepEqual(
    result.merged.vehicles.map((v) => v.plate).sort(),
    ['KLM456', 'MTO78D']
  );
  assert.equal(result.effectiveActiveVehicleId, 'veh_offline_moto');
  assert.equal(result.hasLocalChangesToPush, true);
});

test('reconcileGarageWithCloud: respects offline deletion tombstone unless cloud has a newer update', () => {
  const cloudVeh = makeVehicle({
    id: 'veh_del_1',
    plate: 'DEF321',
    createdAt: '2026-04-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
  });

  // Case A: Offline deletion is newer -> removed cleanly
  const deletedRes = reconcileGarageWithCloud({
    cloud: { version: 2, activeVehicleId: 'veh_del_1', vehicles: [cloudVeh] },
    local: { version: 2, activeVehicleId: null, vehicles: [] },
    tombstones: [
      {
        vehicleId: 'veh_del_1',
        plate: 'DEF321',
        deletedAt: '2026-05-02T10:00:00.000Z',
      },
    ],
  });
  assert.equal(deletedRes.merged.vehicles.length, 0);
  assert.deepEqual(deletedRes.activeDeletedIds, ['veh_del_1']);
  assert.equal(deletedRes.hasLocalChangesToPush, true);

  // Case B: Another device edited the vehicle AFTER the stale tombstone -> newer cloud edit wins
  const keptRes = reconcileGarageWithCloud({
    cloud: { version: 2, activeVehicleId: 'veh_del_1', vehicles: [cloudVeh] },
    local: { version: 2, activeVehicleId: null, vehicles: [] },
    tombstones: [
      {
        vehicleId: 'veh_del_1',
        plate: 'DEF321',
        deletedAt: '2026-04-15T10:00:00.000Z',
      },
    ],
  });
  assert.equal(keptRes.merged.vehicles.length, 1);
  assert.equal(keptRes.activeDeletedIds.length, 0);
});

test('reconcileGarageWithCloud: preserves last selected vehicle from cloud on fresh device login', () => {
  const v1 = makeVehicle({
    id: 'veh_1',
    plate: 'AAA111',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
  });
  const v2 = makeVehicle({
    id: 'veh_2',
    plate: 'BBB22D',
    type: 'moto',
    createdAt: '2026-02-01T00:00:00.000Z',
    updatedAt: '2026-05-02T00:00:00.000Z',
  });

  const result = reconcileGarageWithCloud({
    cloud: { version: 2, activeVehicleId: 'veh_2', vehicles: [v1, v2] },
    local: { version: 2, activeVehicleId: null, vehicles: [] },
    preferCloudActiveSelection: true,
  });

  assert.equal(result.merged.vehicles.length, 2);
  assert.equal(result.merged.activeVehicleId, 'veh_2');
  assert.equal(result.hasLocalChangesToPush, false);
});

test('enqueuePendingSyncOperation coalesces repeated edits and preserves tombstones without duplicates', () => {
  let queue: PendingSyncOperation[] = [];
  queue = enqueuePendingSyncOperation(queue, {
    id: 'op_1',
    uid: 'uid_abc',
    domain: 'garage',
    entityKey: 'garage',
    updatedAt: '2026-05-10T10:00:00.000Z',
    payload: { step: 1 },
    tombstones: [{ vehicleId: 'v1', plate: 'ABC123', deletedAt: '2026-05-10T10:00:00.000Z' }],
    attempts: 0,
  });
  queue = enqueuePendingSyncOperation(queue, {
    id: 'op_2',
    uid: 'uid_abc',
    domain: 'garage',
    entityKey: 'garage',
    updatedAt: '2026-05-10T10:05:00.000Z',
    payload: { step: 2 },
    attempts: 0,
  });
  // Out-of-order older edit must NOT overwrite newer queued payload
  queue = enqueuePendingSyncOperation(queue, {
    id: 'op_0',
    uid: 'uid_abc',
    domain: 'garage',
    entityKey: 'garage',
    updatedAt: '2026-05-10T09:50:00.000Z',
    payload: { step: 0 },
    attempts: 0,
  });

  assert.equal(queue.length, 1);
  assert.deepEqual(queue[0].payload, { step: 2 });
  assert.equal(queue[0].tombstones?.length, 1);

  const cleared = removePendingSyncOperations(queue, [queue[0].id]);
  assert.equal(cleared.length, 0);
});

test('reconcilePreferencesByTimestamp, reconcileDriverDocs, reconcileNotifications, fines, insurance, and RTM', () => {
  const prefRes = reconcilePreferencesByTimestamp({
    cloud: {
      tempUnit: 'C',
      windUnit: 'km/h',
      defaultRadiusKm: 15,
      gpsEnabled: true,
      pushEnabled: true,
      theme: 'dark',
    },
    local: {
      tempUnit: 'F',
      windUnit: 'm/s',
      defaultRadiusKm: 10,
      gpsEnabled: false,
      pushEnabled: false,
      theme: 'light',
    },
    cloudUpdatedAt: '2026-05-10T12:00:00.000Z',
    localUpdatedAt: '2026-05-10T11:00:00.000Z',
  });
  assert.equal(prefRes.localWon, false);
  assert.equal(prefRes.preferences.theme, 'dark');

  const docsRes = reconcileDriverDocs({
    cloud: {
      driverLicenseExpiryDate: '2030-01-01',
      driverLicenseCategory: 'B1',
      allRiskExpiryDate: null,
      allRiskInsurer: '',
      allRiskPolicyNumber: '',
      allRiskPhone: '',
    },
    local: {
      driverLicenseExpiryDate: '2028-01-01',
      driverLicenseCategory: 'A2',
      allRiskExpiryDate: '2027-06-01',
      allRiskInsurer: 'Sura',
      allRiskPolicyNumber: 'POL-99',
      allRiskPhone: '#888',
    },
    cloudUpdatedAt: '2026-05-10T12:00:00.000Z',
    localUpdatedAt: '2026-05-10T10:00:00.000Z',
  });
  assert.equal(docsRes.docs.driverLicenseExpiryDate, '2030-01-01');
  assert.equal(docsRes.docs.allRiskInsurer, 'Sura');

  const notifs = reconcileNotifications(
    [
      {
        id: 'n1',
        ownerId: 'u1',
        vehicleId: 'v1',
        category: 'soat_expiry',
        dedupeKey: 'soat:ABC123:30d',
        title: 'SOAT próximo',
        body: 'Vence pronto',
        severity: 'yellow',
        read: false,
        createdAt: '2026-05-10T10:00:00.000Z',
      },
    ],
    [
      {
        id: 'n1_local',
        ownerId: 'u1',
        vehicleId: 'v1',
        category: 'soat_expiry',
        dedupeKey: 'soat:ABC123:30d',
        title: 'SOAT próximo',
        body: 'Vence pronto',
        severity: 'yellow',
        read: true,
        createdAt: '2026-05-10T10:00:00.000Z',
      },
    ]
  );
  assert.equal(notifs.length, 1);
  assert.equal(notifs[0].read, true);

  const fines = reconcileFinesStore(
    {
      version: 1,
      byPlate: {
        ABC123: {
          plate: 'ABC123',
          consultationStatus: 'verified',
          lastConsultedAt: '2026-05-10',
          lastConsultedSource: 'SIMIT',
          alertConfig: { enabled: true, checkIntervalDays: 15, discountAlertDaysBefore: 5 },
          items: [
            {
              id: 'f_cloud',
              kind: 'comparendo',
              comparendoNumber: 'CMP-100',
              infractionCode: 'C29',
              infractionDate: '2026-04-01',
              notificationDate: null,
              cityCode: 'bogota',
              location: 'Calle 80',
              description: 'Velocidad',
              authorityName: 'SDM',
              originalAmountCop: 650000,
              pendingAmountCop: 0,
              status: 'pagado',
              paymentDeadline: null,
              officialSourceLabel: 'SIMIT',
              createdAt: '2026-04-02T10:00:00.000Z',
              updatedAt: '2026-05-10T12:00:00.000Z',
            },
          ],
          courseAppointments: [],
        },
      },
    },
    {
      version: 1,
      byPlate: {
        ABC123: {
          plate: 'ABC123',
          consultationStatus: 'verified',
          lastConsultedAt: '2026-05-01',
          lastConsultedSource: 'SIMIT',
          alertConfig: { enabled: true, checkIntervalDays: 15, discountAlertDaysBefore: 5 },
          items: [
            {
              id: 'f_local',
              kind: 'comparendo',
              comparendoNumber: 'CMP-100',
              infractionCode: 'C29',
              infractionDate: '2026-04-01',
              notificationDate: null,
              cityCode: 'bogota',
              location: 'Calle 80',
              description: 'Velocidad',
              authorityName: 'SDM',
              originalAmountCop: 650000,
              pendingAmountCop: 650000,
              status: 'pendiente',
              paymentDeadline: null,
              officialSourceLabel: 'SIMIT',
              createdAt: '2026-04-02T10:00:00.000Z',
              updatedAt: '2026-05-01T12:00:00.000Z',
            },
          ],
          courseAppointments: [],
        },
      },
    }
  );
  assert.equal(fines.byPlate.ABC123.items.length, 1);
  assert.equal(fines.byPlate.ABC123.items[0].status, 'pagado');

  const ins = reconcileInsuranceStore(
    { version: 1, byPlate: {} },
    { version: 1, byPlate: {} }
  );
  assert.deepEqual(ins.byPlate, {});

  const rtm = reconcileRtmStore(
    { version: 1, byPlate: {} },
    { version: 1, byPlate: {} }
  );
  assert.deepEqual(rtm.byPlate, {});
});

test('collectPrivateLocalStorageKeysToPurge erases ALL private Troppa keys & UID caches while preserving public keys', () => {
  const uid = 'google_uid_987654321';
  const keys = [
    'nomelavo_virtual_garage_v2',
    'nomelavo_prefs_v2',
    'troppa_owner_doc_hashes_v1',
    'nomelavo_fines_module_v1',
    'nomelavo_insurance_module_v1',
    'nomelavo_rtm_peritaje_v1',
    'troppa_driver_docs_v1',
    buildOfflineSnapshotStorageKey(uid),
    buildPendingSyncQueueStorageKey(uid),
    'custom_public_ui_hint',
  ];

  const purgeList = collectPrivateLocalStorageKeysToPurge(keys, uid);
  assert.equal(purgeList.includes('nomelavo_virtual_garage_v2'), true);
  assert.equal(purgeList.includes('troppa_owner_doc_hashes_v1'), true);
  assert.equal(purgeList.includes(buildOfflineSnapshotStorageKey(uid)), true);
  assert.equal(purgeList.includes(buildPendingSyncQueueStorageKey(uid)), true);
  assert.equal(purgeList.includes('custom_public_ui_hint'), false);
});

test('isOfflineOrTransientNetworkError detects offline Firestore/fetch errors cleanly', () => {
  assert.equal(isOfflineOrTransientNetworkError(new Error('Failed to get document because the client is offline.')), true);
  assert.equal(isOfflineOrTransientNetworkError({ code: 'unavailable' }), true);
  assert.equal(isOfflineOrTransientNetworkError(new Error('Permission denied')), false);
});
