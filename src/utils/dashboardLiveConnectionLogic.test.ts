import assert from 'node:assert/strict';
import test from 'node:test';
import { createVehicleByPlate } from './garageLogic.ts';
import {
  buildDashboardLiveSnapshot,
  DEFAULT_REMINDER_NOTIFICATION_PREFS,
  evaluateConfigurableVehicleExpirationAlerts,
  EXPIRATION_REMINDER_LEAD_DAYS,
  sanitizeExpirationLeadDays,
  sanitizeReminderCategories,
} from './dashboardLiveConnectionLogic.ts';
import { evaluateTaxesCardSummary } from './troppaVehicleFormLogic.ts';
import { upsertVehicleAllRiskPolicyInStore } from './vehicleSwitchIsolationLogic.ts';
import type { InsuranceStoreState } from './insuranceLogic.ts';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic.ts';
import type { FinesStoreState } from './finesLogic.ts';
import type { DriverExtraDocs } from './troppiAssistantLogic.ts';

const REF_DATE = new Date('2026-06-01T12:00:00.000Z');

function createEmptyDriverDocs(): DriverExtraDocs {
  return {
    driverLicenseExpiryDate: null,
    driverLicenseCategory: 'A2',
    allRiskExpiryDate: null,
    allRiskInsurer: '',
    allRiskPolicyNumber: '',
    allRiskPhone: '',
  };
}

test('buildDashboardLiveSnapshot never invents validities when vehicle has no registered data', () => {
  const veh = createVehicleByPlate({
    plate: 'ABC123',
    type: 'carro',
    city: 'bogota',
  });

  const snapshot = buildDashboardLiveSnapshot({
    activeVehicle: veh,
    totalVehiclesCount: 1,
    driverDocs: createEmptyDriverDocs(),
    referenceDate: REF_DATE,
  });

  assert.equal(snapshot.soatExpiryDate, null);
  assert.equal(snapshot.soatCard.unconfigured, true);
  assert.equal(snapshot.soatCard.subtitle, 'Sin datos.');

  assert.equal(snapshot.rtmExpiryDate, null);
  assert.equal(snapshot.rtmCard.unconfigured, true);
  assert.equal(snapshot.rtmCard.subtitle, 'Sin datos.');

  assert.equal(snapshot.licenseExpiryDate, null);
  assert.equal(snapshot.licenseSubtitleCompact, 'Sin configurar.');

  assert.equal(snapshot.allRiskEval.status, 'unconfigured');
  assert.equal(snapshot.allRiskSubtitleCompact, 'Sin configurar.');

  assert.equal(snapshot.finesCard.unconfigured, true);
  assert.equal(snapshot.finesCard.subtitle, 'Sin datos.');

  assert.equal(snapshot.taxesDueDate, null);
  assert.equal(snapshot.taxesCard.unconfigured, true);

  assert.equal(snapshot.oilCard.unconfigured, true);
  assert.equal(snapshot.tiresCard.unconfigured, true);

  assert.equal(snapshot.commercialValuation.marketValueCop, null);
  assert.equal(snapshot.commercialValuationLabel, 'Sin consultar.');
});

test('evaluateTaxesCardSummary never fabricates next-year May 31 date when taxes are marked paid', () => {
  const veh = createVehicleByPlate({
    plate: 'XYZ789',
    type: 'carro',
    city: 'bogota',
  });
  veh.meta.taxes = {
    ...veh.meta.taxes,
    consultationStatus: 'verified',
    year: 2026,
    status: 'paid',
    dueDate: null,
    discountDueDate: null,
    amountCop: 850000,
    lastCheckedAt: '2026-05-01T10:00:00.000Z',
  };

  const summary = evaluateTaxesCardSummary(veh, REF_DATE);
  assert.equal(summary.unconfigured, false);
  assert.equal(summary.tone, 'lime');
  assert.equal(summary.subtitle, 'Al día · 2026.');
  assert.doesNotMatch(summary.subtitle, /días/);
});

test('buildDashboardLiveSnapshot connects all 9 modules + Avalúo comercial from real reconciled sources', () => {
  const veh = createVehicleByPlate({
    plate: 'BDQ25I',
    type: 'moto',
    city: 'bogota',
  });
  veh.meta.line = 'MT-03';
  veh.meta.color = 'Negro';
  veh.profile.vehicle.brand = 'Yamaha';
  veh.profile.vehicle.model = 'MT-03';
  veh.profile.vehicle.year = '2024';
  veh.profile.odometer.currentKm = 12000;
  veh.profile.oilReminder.lastChangeKm = 10000;
  veh.profile.oilReminder.intervalKm = 3000;
  veh.profile.documents.soatExpiryDate = '2026-06-16'; // +15 days
  veh.profile.documents.rtmExpiryDate = '2026-06-08'; // +7 days
  veh.meta.fines = {
    ...veh.meta.fines,
    consultationStatus: 'verified',
    lastCheckedAt: '2026-05-20T00:00:00.000Z',
    items: [
      {
        id: 'cmp_1',
        comparendoNumber: 'CMP-100',
        date: '2026-05-10',
        reason: 'Exceso de velocidad C29',
        amountCop: 580000,
        status: 'pendiente',
      },
    ],
  };
  veh.meta.taxes = {
    ...veh.meta.taxes,
    consultationStatus: 'verified',
    year: 2026,
    status: 'due_soon',
    dueDate: '2026-06-30', // +29 days
    discountDueDate: null,
    amountCop: 320000,
    lastCheckedAt: '2026-05-25T10:00:00.000Z',
  };
  veh.meta.maintenanceReminders = [
    {
      id: 'tire_1',
      title: 'Cambio de llantas',
      category: 'llantas',
      dueDate: '2026-06-04', // +3 days
      dueKm: 13500,
      notes: '',
    },
  ];
  veh.meta.authorizedTechnicalInfo = {
    valorComercialFasecolda: 28500000,
    codigoFasecolda: '09001234',
    sourceProvider: 'placapi',
    verifiedAt: '2026-05-20T12:00:00.000Z',
  };

  const baseInsuranceStore: InsuranceStoreState = {
    version: 1,
    byPlate: {},
  };
  const insuranceStore = upsertVehicleAllRiskPolicyInStore({
    store: baseInsuranceStore,
    plate: 'BDQ25I',
    expiryDate: '2026-07-01', // +30 days
    insurer: 'Sura',
    policyNumber: 'TR-9988',
    assistancePhone: '#888',
  });

  const rtmStore: RtmPeritajeStoreState = {
    version: 1,
    byPlate: {},
  };

  const finesStore: FinesStoreState = {
    version: 1,
    byPlate: {},
  };

  const driverDocs: DriverExtraDocs = {
    ...createEmptyDriverDocs(),
    driverLicenseExpiryDate: '2026-06-02', // +1 day
    driverLicenseCategory: 'A2',
  };

  const snapshot = buildDashboardLiveSnapshot({
    activeVehicle: veh,
    totalVehiclesCount: 1,
    driverDocs,
    insuranceStore,
    rtmStore,
    finesStore,
    referenceDate: REF_DATE,
  });

  assert.equal(snapshot.soatDaysRemaining, 15);
  assert.match(snapshot.soatCard.subtitle, /15 días/);
  assert.equal(snapshot.soatCard.tone, 'amber');

  assert.equal(snapshot.rtmDaysRemaining, 7);
  assert.match(snapshot.rtmCard.subtitle, /7 días/);
  assert.equal(snapshot.rtmCard.tone, 'amber');

  assert.equal(snapshot.licenseExpiryDate, '2026-06-02');
  assert.equal(snapshot.licenseEval.daysRemaining, 1);

  assert.equal(snapshot.allRisk?.expiryDate, '2026-07-01');
  assert.equal(snapshot.allRiskEval.daysRemaining, 30);

  assert.equal(snapshot.finesCard.unconfigured, false);
  assert.equal(snapshot.finesCard.subtitle, '1 pendiente');
  assert.equal(snapshot.finesCard.tone, 'red');

  assert.equal(snapshot.taxesDaysRemaining, 29);
  assert.equal(snapshot.taxesCard.unconfigured, false);

  assert.equal(snapshot.oilCard.unconfigured, false);
  assert.equal(snapshot.tiresCard.unconfigured, false);

  assert.equal(snapshot.commercialValuation.marketValueCop, 28500000);
  assert.match(snapshot.commercialValuationLabel, /28\.500\.000/);
  assert.match(snapshot.consultaFeatureDescriptions.mercado, /28\.500\.000/);
});

test('evaluateConfigurableVehicleExpirationAlerts triggers exact 30, 15, 7, 3, and 1-day alerts scoped by UID + vehicleId', () => {
  const veh = createVehicleByPlate({
    plate: 'BDQ25I',
    type: 'moto',
    city: 'bogota',
  });
  veh.profile.documents.soatExpiryDate = '2026-06-16'; // 15d -> lead 15
  veh.profile.documents.rtmExpiryDate = '2026-06-08'; // 7d -> lead 7
  veh.meta.taxes = {
    ...veh.meta.taxes,
    consultationStatus: 'verified',
    year: 2026,
    status: 'due_soon',
    dueDate: '2026-07-01', // 30d -> lead 30
    discountDueDate: null,
    amountCop: 300000,
    lastCheckedAt: '2026-05-20T00:00:00.000Z',
  };
  veh.meta.maintenanceReminders = [
    {
      id: 'mnt_1',
      title: 'Cambio de filtros',
      category: 'filtros',
      dueDate: '2026-06-04', // 3d -> lead 3
      dueKm: null,
      notes: '',
    },
  ];

  const driverDocs: DriverExtraDocs = {
    ...createEmptyDriverDocs(),
    driverLicenseExpiryDate: '2026-06-02', // 1d -> lead 1
  };

  const result = evaluateConfigurableVehicleExpirationAlerts({
    ownerId: 'uid_troppa_42',
    vehicles: [veh],
    activeVehicleId: veh.id,
    driverDocs,
    preferences: DEFAULT_REMINDER_NOTIFICATION_PREFS,
    referenceDate: REF_DATE,
  });

  const byModule = new Map(result.activeAlerts.map((a) => [a.moduleId, a]));

  assert.equal(byModule.get('licencia')?.leadDays, 1);
  assert.equal(byModule.get('mantenimiento')?.leadDays, 3);
  assert.equal(byModule.get('tecnomecanica')?.leadDays, 7);
  assert.equal(byModule.get('soat')?.leadDays, 15);
  assert.equal(byModule.get('impuestos')?.leadDays, 30);

  // Every persisted payload is strictly bound to UID and vehicleId
  for (const payload of result.persistedPayloads) {
    assert.equal(payload.ownerId, 'uid_troppa_42');
    assert.equal(payload.vehicleId, veh.id);
    assert.ok(payload.dueDate);
    assert.ok(
      typeof payload.leadDays === 'number' &&
        [0, ...EXPIRATION_REMINDER_LEAD_DAYS].includes(payload.leadDays)
    );
  }

  // Respects user disabling lead-days (e.g. only 3 and 1 day enabled) and disabling a module
  const narrowResult = evaluateConfigurableVehicleExpirationAlerts({
    ownerId: 'uid_troppa_42',
    vehicles: [veh],
    activeVehicleId: veh.id,
    driverDocs,
    preferences: {
      reminderLeadDays: [3, 1],
      reminderCategories: ['licencia', 'soat', 'tecnomecanica'],
      pushEnabled: true,
    },
    referenceDate: REF_DATE,
  });

  assert.equal(narrowResult.activeAlerts.length, 1);
  assert.equal(narrowResult.activeAlerts[0].moduleId, 'licencia');
  assert.equal(narrowResult.activeAlerts[0].leadDays, 1);
});

test('evaluateConfigurableVehicleExpirationAlerts preserves cross-device read status and sanitizers clamp valid values', () => {
  assert.deepEqual(sanitizeExpirationLeadDays([1, 99, 30, 7, 7, -2]), [30, 7, 1]);
  assert.deepEqual(sanitizeExpirationLeadDays([]), []);
  assert.deepEqual(
    sanitizeReminderCategories(['soat', 'invalid_mod', 'multas', 'soat']),
    ['soat', 'multas']
  );

  const veh = createVehicleByPlate({
    plate: 'KLM456',
    type: 'carro',
    city: 'medellin',
  });
  veh.profile.documents.soatExpiryDate = '2026-06-08'; // 7 days

  const firstRun = evaluateConfigurableVehicleExpirationAlerts({
    ownerId: 'uid_sync_99',
    vehicles: [veh],
    activeVehicleId: veh.id,
    driverDocs: createEmptyDriverDocs(),
    preferences: DEFAULT_REMINDER_NOTIFICATION_PREFS,
    referenceDate: REF_DATE,
  });

  const soatAlert = firstRun.activeAlerts.find((a) => a.moduleId === 'soat');
  assert.ok(soatAlert);
  assert.equal(soatAlert.read, false);

  const secondRun = evaluateConfigurableVehicleExpirationAlerts({
    ownerId: 'uid_sync_99',
    vehicles: [veh],
    activeVehicleId: veh.id,
    driverDocs: createEmptyDriverDocs(),
    preferences: DEFAULT_REMINDER_NOTIFICATION_PREFS,
    existingNotifications: firstRun.persistedPayloads.map((p) =>
      p.id === soatAlert.id ? { ...p, read: true } : p
    ),
    referenceDate: REF_DATE,
  });

  const syncedSoat = secondRun.activeAlerts.find((a) => a.moduleId === 'soat');
  assert.ok(syncedSoat);
  assert.equal(syncedSoat.read, true);
  assert.equal(secondRun.unreadCount, firstRun.unreadCount - 1);
});
