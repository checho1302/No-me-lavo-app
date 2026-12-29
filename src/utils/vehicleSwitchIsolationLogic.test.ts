import assert from 'node:assert/strict';
import test from 'node:test';
import type { UserPreferences } from '../types/weather';
import { createDefaultVehicleProfile } from './vehicleLogic';
import {
  createVehicleByPlate,
  type GarageVehicleRecord,
  type VirtualGarageState,
} from './garageLogic';
import type { InsuranceStoreState } from './insuranceLogic';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic';
import type { FinesStoreState } from './finesLogic';
import type { DriverExtraDocs } from './troppiAssistantLogic';
import type {
  PersistedVehicleHistory,
  PersistedVehicleIntelligence,
} from './cloudPersistenceLogic';
import {
  buildIsolatedActiveVehicleSnapshot,
  buildPreferencesWithSelectedVehicle,
  buildVehicleHeroCacheKey,
  isOnlyActiveVehicleSelectionChange,
  resolveInitialActiveVehicleId,
  resolveIsolatedVehicleAllRiskPolicy,
  resolveIsolatedVehicleFines,
  upsertVehicleAllRiskPolicyInStore,
} from './vehicleSwitchIsolationLogic';
import { reconcileExistingUserOnLogin, sanitizeUserPreferences } from './userAccountLogic';

function makeCarAndMotoFixture(): {
  car: GarageVehicleRecord;
  moto: GarageVehicleRecord;
  garage: VirtualGarageState;
  insuranceStore: InsuranceStoreState;
  rtmStore: RtmPeritajeStoreState;
  finesStore: FinesStoreState;
  histories: PersistedVehicleHistory[];
  intelligence: PersistedVehicleIntelligence[];
  legacyDriverDocs: DriverExtraDocs;
} {
  const carBase = createVehicleByPlate({
    plate: 'KLM842',
    type: 'carro',
    brand: 'Mazda',
    model: 'CX-30',
    line: 'Grand Touring',
    year: '2023',
    color: 'Rojo Diamante',
    displacementCc: '2000',
    city: 'bogota',
  });
  const car: GarageVehicleRecord = {
    ...carBase,
    id: 'veh_car_klm842',
    profile: {
      ...carBase.profile,
      odometer: {
        ...carBase.profile.odometer,
        currentKm: 28400,
      },
      documents: {
        ...carBase.profile.documents,
        soatExpiryDate: '2027-08-15',
        rtmExpiryDate: '2027-09-20',
      },
      oilReminder: {
        ...carBase.profile.oilReminder,
        lastChangeKm: 25000,
        intervalKm: 5000,
      },
      maintenanceHistory: [
        {
          id: 'm_car_1',
          date: '2026-06-01',
          type: 'Cambio de aceite sintético',
          km: 25000,
          costCop: 320000,
          notes: 'Taller autorizado Mazda',
        },
      ],
      expenses: [
        {
          id: 'e_car_1',
          date: '2026-06-01',
          category: 'mantenimiento',
          amountCop: 320000,
          description: 'Aceite 5W-30',
        },
      ],
    },
    meta: {
      ...carBase.meta,
      bodywork: 'SUV',
      fuelType: 'Gasolina',
      sideImageStoragePath: 'users/u1/vehicles/veh_car_klm842/side-render-car.webp',
      sideImageSource: 'gemini_representative',
      authorizedTechnicalInfo: {
        valorComercialFasecolda: 112500000,
        codigoFasecolda: '05606021',
        sourceProvider: 'PlacApi',
      },
      taxes: {
        ...carBase.meta.taxes,
        year: 2026,
        status: 'paid',
        dueDate: '2026-07-10',
        amountCop: 1950000,
      },
      fines: {
        consultationStatus: 'verified',
        lastCheckedAt: '2026-12-01',
        sourceLabel: 'SIMIT Oficial',
        items: [
          {
            id: 'f_car_1',
            comparendoNumber: '11001000000039991111',
            date: '2026-10-12',
            reason: 'C29 Exceso de velocidad',
            amountCop: 650000,
            status: 'pendiente',
          },
        ],
      },
      maintenanceReminders: [
        {
          id: 'rem_car_1',
          title: 'Rotación de llantas SUV',
          category: 'llantas',
          dueDate: '2027-02-01',
          dueKm: 30000,
        },
      ],
      lookupHistory: [
        {
          id: 'lk_car_1',
          consultedAt: '2026-12-01T10:00:00.000Z',
          provider: 'PlacApi + Verifik',
          summary: 'Consulta integral Mazda CX-30',
          cached: true,
          sourcesCount: 4,
        },
      ],
    },
  };

  const motoBase = createVehicleByPlate({
    plate: 'BDQ25I',
    type: 'moto',
    brand: 'Yamaha',
    model: 'NMAX 155',
    line: 'Connected ABS',
    year: '2024',
    color: 'Negro Mate',
    displacementCc: '155',
    city: 'medellin',
  });
  const moto: GarageVehicleRecord = {
    ...motoBase,
    id: 'veh_moto_bdq25i',
    profile: {
      ...createDefaultVehicleProfile(),
      ...motoBase.profile,
      odometer: {
        ...motoBase.profile.odometer,
        currentKm: 6200,
      },
      documents: {
        ...motoBase.profile.documents,
        soatExpiryDate: '2027-03-10',
        rtmExpiryDate: '2027-04-05',
      },
      oilReminder: {
        ...motoBase.profile.oilReminder,
        lastChangeKm: 5000,
        intervalKm: 2500,
      },
      maintenanceHistory: [],
      expenses: [],
    },
    meta: {
      ...motoBase.meta,
      bodywork: 'Scooter',
      fuelType: 'Gasolina',
      sideImageStoragePath: 'users/u1/vehicles/veh_moto_bdq25i/side-render-moto.webp',
      sideImageSource: 'user_photo',
      authorizedTechnicalInfo: {
        valorComercialFasecolda: 15800000,
        codigoFasecolda: '09501014',
        sourceProvider: 'PlacApi',
      },
      taxes: {
        ...motoBase.meta.taxes,
        year: 2026,
        status: 'due_soon',
        dueDate: '2027-05-15',
        amountCop: 340000,
      },
      fines: {
        consultationStatus: 'verified',
        lastCheckedAt: '2026-12-05',
        sourceLabel: 'SIMIT Oficial',
        items: [],
      },
      maintenanceReminders: [],
      lookupHistory: [],
    },
  };

  const insuranceStore: InsuranceStoreState = {
    version: 1,
    byPlate: {
      KLM842: {
        plate: 'KLM842',
        soat: {
          status: 'verified',
          policyNumber: 'SOAT-CAR-1',
          insurer: 'Seguros SURA',
          issueDate: '2026-08-15',
          expiryDate: '2027-11-30',
          lastConsultedAt: '2026-12-01',
          sourceLabel: 'PlacApi',
          documentId: null,
        },
        alertConfig: { enabled: true, daysBefore: [30, 15, 7, 1] },
        todoRiesgoPolicies: [
          {
            id: 'tr_car_1',
            insurer: 'Seguros SURA',
            policyNumber: 'POL-CAR-998',
            coverageType: 'todo_riesgo',
            issueDate: '2026-07-01',
            expiryDate: '2027-07-01',
            alertDaysBefore: 30,
            deductibleNote: '10% mínimo 1 SMMLV',
            assistancePhone: '#888',
            documentId: null,
          },
        ],
        history: [],
        orders: [],
        documentsMeta: [],
      },
    },
  };

  const rtmStore: RtmPeritajeStoreState = {
    version: 1,
    byPlate: {
      BDQ25I: {
        plate: 'BDQ25I',
        rtm: {
          status: 'verified',
          certificateNumber: 'CDA-MOTO-77',
          cdaName: 'CDA Medellín Norte',
          issueDate: '2026-04-05',
          expiryDate: '2027-10-12',
          lastConsultedAt: '2026-12-05',
          sourceLabel: 'PlacApi',
          documentId: null,
        },
        alertConfig: { enabled: true, daysBefore: [30, 15, 7, 1] },
        appointments: [],
        inspectionHistory: [],
        certificatesMeta: [],
      },
    },
  };

  const finesStore: FinesStoreState = {
    version: 1,
    byPlate: {
      KLM842: {
        plate: 'KLM842',
        consultationStatus: 'verified',
        lastConsultedAt: '2026-12-01',
        lastConsultedSource: 'SIMIT Oficial',
        alertConfig: { enabled: true, checkIntervalDays: 15, discountAlertDaysBefore: 5 },
        items: [
          {
            id: 'df_car_1',
            kind: 'fotomulta',
            comparendoNumber: '11001000000039991111',
            infractionCode: 'C29',
            infractionDate: '2026-10-12',
            notificationDate: '2026-10-18',
            cityCode: 'bogota',
            location: 'Autopista Norte',
            description: 'Exceso de velocidad',
            authorityName: 'Movilidad Bogotá',
            originalAmountCop: 650000,
            pendingAmountCop: 650000,
            status: 'pendiente',
            paymentDeadline: '2026-12-30',
            officialSourceLabel: 'SIMIT',
            createdAt: '2026-12-01',
            updatedAt: '2026-12-01',
          },
        ],
        courseAppointments: [],
      },
      BDQ25I: {
        plate: 'BDQ25I',
        consultationStatus: 'verified',
        lastConsultedAt: '2026-12-05',
        lastConsultedSource: 'SIMIT Oficial',
        alertConfig: { enabled: true, checkIntervalDays: 15, discountAlertDaysBefore: 5 },
        items: [],
        courseAppointments: [],
      },
    },
  };

  const histories: PersistedVehicleHistory[] = [
    {
      id: 'hist_car_1',
      ownerId: 'u1',
      vehicleId: car.id,
      plate: 'KLM842',
      sourceProvider: 'placapi_verifik',
      summaryTitle: 'Mazda CX-30 2023',
      ownersCount: 1,
      accidentsCount: 0,
      legalAlertsCount: 0,
      soatRecordsCount: 1,
      rtmRecordsCount: 1,
      finesCount: 1,
      marketValueCop: 114000000,
      retentionPolicyDays: 30,
      consentVersion: 'ley1581_v1',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
      expiresAt: '2027-01-01T10:00:00.000Z',
    },
    {
      id: 'hist_moto_1',
      ownerId: 'u1',
      vehicleId: moto.id,
      plate: 'BDQ25I',
      sourceProvider: 'placapi',
      summaryTitle: 'Yamaha NMAX 155 2024',
      ownersCount: 1,
      accidentsCount: 0,
      legalAlertsCount: 0,
      soatRecordsCount: 1,
      rtmRecordsCount: 1,
      finesCount: 0,
      marketValueCop: 16200000,
      retentionPolicyDays: 30,
      consentVersion: 'ley1581_v1',
      createdAt: '2026-12-05T11:00:00.000Z',
      updatedAt: '2026-12-05T11:00:00.000Z',
      expiresAt: '2027-01-05T11:00:00.000Z',
    },
  ];

  const intelligence: PersistedVehicleIntelligence[] = [
    {
      id: 'vi_car',
      ownerId: 'u1',
      vehicleId: car.id,
      reportId: 'rep_car_1',
      plate: 'KLM842',
      schemaVersion: '1.0',
      completeness: 'complete',
      isPartial: false,
      overallStatus: 'verified',
      consultedAt: '2026-12-01T10:00:00.000Z',
      updatedAtSource: '2026-12-01T10:00:00.000Z',
      effectiveRetentionDays: 30,
      expiresAt: '2027-01-01T10:00:00.000Z',
      thirdPartyPiiProtected: true,
      statusBreakdown: {
        verified: 6,
        stale: 0,
        unavailable: 0,
        query_error: 0,
      },
      providers: [],
      inconsistencies: [],
      providerRetentions: [],
      riskSummary: {
        fines: { confirmedClear: false, recordsCount: 1, status: 'verified', source: 'placapi' },
        accidents: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'placapi' },
        embargoes: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'placapi' },
        pledges: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'verifik' },
        theft: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'placapi' },
      },
      consentVersion: 'ley1581_v1',
      createdAt: '2026-12-01T10:00:00.000Z',
      updatedAt: '2026-12-01T10:00:00.000Z',
    },
  ];

  const legacyDriverDocs: DriverExtraDocs = {
    driverLicenseExpiryDate: '2030-05-15',
    driverLicenseCategory: 'A2 / B1',
    allRiskExpiryDate: '2027-07-01',
    allRiskInsurer: 'Legacy Global Insurer',
    allRiskPolicyNumber: 'OLD-GLOBAL-1',
    allRiskPhone: '#322',
  };

  return {
    car,
    moto,
    garage: {
      version: 2,
      activeVehicleId: car.id,
      vehicles: [car, moto],
    },
    insuranceStore,
    rtmStore,
    finesStore,
    histories,
    intelligence,
    legacyDriverDocs,
  };
}

test('updates all 12 data domains cleanly when switching from Car A to Moto B without mixing any data', () => {
  const fx = makeCarAndMotoFixture();
  const refDate = new Date('2026-12-16T12:00:00-05:00');

  const carSnapshot = buildIsolatedActiveVehicleSnapshot({
    vehicle: fx.car,
    totalVehiclesCount: fx.garage.vehicles.length,
    insuranceStore: fx.insuranceStore,
    rtmStore: fx.rtmStore,
    finesStore: fx.finesStore,
    legacyDriverDocs: fx.legacyDriverDocs,
    vehicleHistories: fx.histories,
    vehicleIntelligence: fx.intelligence,
    referenceDate: refDate,
  });

  const motoSnapshot = buildIsolatedActiveVehicleSnapshot({
    vehicle: fx.moto,
    totalVehiclesCount: fx.garage.vehicles.length,
    insuranceStore: fx.insuranceStore,
    rtmStore: fx.rtmStore,
    finesStore: fx.finesStore,
    legacyDriverDocs: fx.legacyDriverDocs,
    vehicleHistories: fx.histories,
    vehicleIntelligence: fx.intelligence,
    referenceDate: refDate,
  });

  // 1. Placa & tipo
  assert.equal(carSnapshot.plate, 'KLM842');
  assert.equal(carSnapshot.vehicleType, 'carro');
  assert.equal(motoSnapshot.plate, 'BDQ25I');
  assert.equal(motoSnapshot.vehicleType, 'moto');

  // 2. Imagen lateral (collision-free cache keys)
  assert.notEqual(
    buildVehicleHeroCacheKey(fx.car, 'mazda_cx30_red'),
    buildVehicleHeroCacheKey(fx.moto, 'yamaha_nmax_black')
  );

  // 3. Información técnica
  assert.equal(carSnapshot.brand, 'Mazda');
  assert.equal(carSnapshot.displacementCc, '2000');
  assert.equal(motoSnapshot.brand, 'Yamaha');
  assert.equal(motoSnapshot.displacementCc, '155');

  // 4. Pico y Placa (Bogotá car vs Medellín moto)
  assert.equal(carSnapshot.picoYPlaca.cityCode, 'bogota');
  assert.equal(motoSnapshot.picoYPlaca.cityCode, 'medellin');

  // 5. SOAT (reconciled strictly per plate)
  assert.equal(carSnapshot.soatExpiryDate, '2027-11-30');
  assert.equal(motoSnapshot.soatExpiryDate, '2027-03-10');

  // 6. Tecnomecánica (reconciled strictly per plate)
  assert.equal(carSnapshot.rtmExpiryDate, '2027-09-20');
  assert.equal(motoSnapshot.rtmExpiryDate, '2027-10-12');

  // 7. Multas (Car has 1 pending fine, Moto has 0 — zero leak)
  assert.equal(carSnapshot.fines.pendingCount, 1);
  assert.equal(carSnapshot.fines.pendingAmountCop, 650000);
  assert.equal(motoSnapshot.fines.pendingCount, 0);
  assert.equal(motoSnapshot.fines.pendingAmountCop, 0);

  // 8. Impuestos
  assert.equal(carSnapshot.taxes.status, 'paid');
  assert.equal(carSnapshot.taxes.amountCop, 1950000);
  assert.equal(motoSnapshot.taxes.status, 'due_soon');
  assert.equal(motoSnapshot.taxes.amountCop, 340000);

  // 9. Seguros (Todo Riesgo MUST NOT leak from Car A or legacy global driverDocs onto Moto B)
  assert.equal(carSnapshot.allRisk.hasPolicy, true);
  assert.equal(carSnapshot.allRisk.insurer, 'Seguros SURA');
  assert.equal(carSnapshot.allRisk.expiryDate, '2027-07-01');
  assert.equal(motoSnapshot.allRisk.hasPolicy, false);
  assert.equal(motoSnapshot.allRisk.expiryDate, null);
  assert.equal(motoSnapshot.allRisk.eval.status, 'unconfigured');

  // 10. Avalúo comercial
  assert.equal(carSnapshot.commercialValuation.marketValueCop, 114000000);
  assert.equal(motoSnapshot.commercialValuation.marketValueCop, 16200000);

  // 11. Historial vehicular
  assert.equal(carSnapshot.history.histories.length, 1);
  assert.equal(carSnapshot.history.histories[0].plate, 'KLM842');
  assert.equal(carSnapshot.history.intelligence?.plate, 'KLM842');
  assert.equal(motoSnapshot.history.histories.length, 1);
  assert.equal(motoSnapshot.history.histories[0].plate, 'BDQ25I');
  assert.equal(motoSnapshot.history.intelligence, null);

  // 12. Mantenimiento
  assert.equal(carSnapshot.maintenance.odometerKm, 28400);
  assert.equal(carSnapshot.maintenance.historyCount, 1);
  assert.equal(carSnapshot.maintenance.remindersCount, 1);
  assert.equal(motoSnapshot.maintenance.odometerKm, 6200);
  assert.equal(motoSnapshot.maintenance.historyCount, 0);
  assert.equal(motoSnapshot.maintenance.remindersCount, 0);
});

test('saves Todo Riesgo strictly for the selected vehicle plate without altering other vehicles', () => {
  const fx = makeCarAndMotoFixture();
  const updatedStore = upsertVehicleAllRiskPolicyInStore({
    store: fx.insuranceStore,
    plate: 'BDQ25I',
    expiryDate: '2027-08-20',
    insurer: 'Seguros Bolívar',
    policyNumber: 'POL-MOTO-55',
    assistancePhone: '#322',
  });

  const carAllRisk = resolveIsolatedVehicleAllRiskPolicy({
    vehicle: fx.car,
    insuranceStore: updatedStore,
    legacyDriverDocs: fx.legacyDriverDocs,
    totalVehiclesCount: 2,
  });
  const motoAllRisk = resolveIsolatedVehicleAllRiskPolicy({
    vehicle: fx.moto,
    insuranceStore: updatedStore,
    legacyDriverDocs: fx.legacyDriverDocs,
    totalVehiclesCount: 2,
  });

  assert.equal(carAllRisk.insurer, 'Seguros SURA');
  assert.equal(carAllRisk.expiryDate, '2027-07-01');
  assert.equal(motoAllRisk.insurer, 'Seguros Bolívar');
  assert.equal(motoAllRisk.expiryDate, '2027-08-20');
});

test('detects pure activeVehicleId selection changes so switching avoids rewriting vehicles', () => {
  const fx = makeCarAndMotoFixture();
  const switched: VirtualGarageState = {
    ...fx.garage,
    activeVehicleId: fx.moto.id,
  };
  assert.equal(isOnlyActiveVehicleSelectionChange(fx.garage, switched), true);

  const mutatedVehicle: VirtualGarageState = {
    ...switched,
    vehicles: [fx.car, { ...fx.moto, updatedAt: '2026-12-16T09:00:00.000Z' }],
  };
  assert.equal(isOnlyActiveVehicleSelectionChange(fx.garage, mutatedVehicle), false);
});

test('persists lastSelectedVehicleId inside account preferences and restores it automatically on re-login', () => {
  const fx = makeCarAndMotoFixture();
  const basePrefs: UserPreferences = {
    tempUnit: 'C',
    windUnit: 'km/h',
    defaultRadiusKm: 10,
    gpsEnabled: true,
    pushEnabled: true,
    theme: 'light',
  };

  const nextPrefs = buildPreferencesWithSelectedVehicle(basePrefs, fx.moto.id);
  assert.equal(nextPrefs.lastSelectedVehicleId, fx.moto.id);

  const sanitized = sanitizeUserPreferences(nextPrefs);
  assert.equal(sanitized.lastSelectedVehicleId, fx.moto.id);

  const reconciled = reconcileExistingUserOnLogin({
    existingDoc: {
      uid: 'u1',
      displayName: 'Juan',
      email: 'juan@example.com',
      activeVehicleId: fx.car.id,
      preferences: sanitized,
    },
    authUser: {
      uid: 'u1',
      displayName: 'Juan',
      email: 'juan@example.com',
      photoURL: null,
    },
    localPreferences: null,
    nowIso: '2026-12-16T10:00:00.000Z',
  });

  assert.equal(reconciled.hydratedPreferences.lastSelectedVehicleId, fx.moto.id);
  assert.equal(reconciled.hydratedProfile.activeVehicleId, fx.moto.id);

  const restoredActiveId = resolveInitialActiveVehicleId({
    vehicles: fx.garage.vehicles,
    preferences: reconciled.hydratedPreferences,
    profileActiveVehicleId: reconciled.hydratedProfile.activeVehicleId,
  });
  assert.equal(restoredActiveId, fx.moto.id);
});

test('falls back cleanly to vehicle profile fines when finesStore has no entry for that plate', () => {
  const fx = makeCarAndMotoFixture();
  const res = resolveIsolatedVehicleFines(fx.car, { version: 1, byPlate: {} });
  assert.equal(res.source, 'vehicle_profile');
  assert.equal(res.pendingCount, 1);
  assert.equal(res.verified, true);
});
