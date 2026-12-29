import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTroppiReply,
  computeDaysUntilIsoDate,
  computeSegmentedRingFilledCount,
  DEFAULT_DRIVER_EXTRA_DOCS,
  evaluateAnnualPolicyDoc,
  evaluateLicenseDoc,
  extractGreetingFirstName,
  type TroppiAssistantContext,
} from './troppiAssistantLogic.ts';
import { createVehicleByPlate, type GarageVehicleRecord } from './garageLogic.ts';
import type { PremiumVehicleHistoryReport } from './premiumVehicleHistoryLogic.ts';
import type { PersistedVehicleIntelligence } from './cloudPersistenceLogic.ts';

test('extractGreetingFirstName returns clean first name or Conductor fallback', () => {
  assert.equal(extractGreetingFirstName('Daniel Gómez', 'daniel@example.com'), 'Daniel');
  assert.equal(extractGreetingFirstName('', 'andres.perez@gmail.com'), 'Andres');
  assert.equal(extractGreetingFirstName(null, null), 'Conductor');
});

test('computeSegmentedRingFilledCount maps remaining days to 0..10 segments', () => {
  assert.equal(computeSegmentedRingFilledCount(null, 365), 0);
  assert.equal(computeSegmentedRingFilledCount(-5, 365), 1);
  assert.equal(computeSegmentedRingFilledCount(365, 365), 10);
  assert.equal(computeSegmentedRingFilledCount(182, 365), 5);
  assert.equal(computeSegmentedRingFilledCount(321, 365), 9);
});

test('evaluateLicenseDoc formats multi-year and expired states accurately', () => {
  const ref = new Date(2026, 0, 1); // 2026-01-01
  const fiveYears = evaluateLicenseDoc('2031-01-01', ref);
  assert.equal(fiveYears.status, 'active');
  assert.equal(fiveYears.subtitle, 'Vigente · 5 años.');
  assert.ok(fiveYears.filledSegments >= 5);

  const unconfigured = evaluateLicenseDoc(null, ref);
  assert.equal(unconfigured.status, 'unconfigured');
  assert.equal(unconfigured.filledSegments, 0);

  const expired = evaluateLicenseDoc('2025-12-20', ref);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.filledSegments, 1);
});

test('evaluateAnnualPolicyDoc computes exact remaining days', () => {
  const ref = new Date(2026, 0, 1);
  assert.equal(computeDaysUntilIsoDate('2026-08-04', ref), 215);
  const policy = evaluateAnnualPolicyDoc('2026-08-04', 'Registrar póliza', ref);
  assert.equal(policy.status, 'active');
  assert.equal(policy.subtitle, 'Vigente · 215 días.');
  assert.equal(policy.filledSegments, 6);
});

test('buildTroppiReply routes weather, pico y placa, SOS, and license intents accurately', () => {
  const baseCtx: TroppiAssistantContext = {
    activeVehicle: null,
    soatEval: null,
    rtmEval: null,
    picoToday: null,
    driverDocs: DEFAULT_DRIVER_EXTRA_DOCS,
    locationLabel: 'San Cristóbal, Bogotá',
    weatherSummaryLine: 'Llovizna ligera · 68% prob.',
    weatherTempLabel: '16°C',
  };

  const weatherReply = buildTroppiReply('¿Va a llover hoy?', baseCtx);
  assert.equal(weatherReply.actionId, 'open_map');
  assert.match(weatherReply.answer, /San Cristóbal/);

  const sosReply = buildTroppiReply('Necesito una grúa urgente', baseCtx);
  assert.equal(sosReply.actionId, 'open_sos');

  const picoReply = buildTroppiReply('¿Tengo pico y placa?', baseCtx);
  assert.equal(picoReply.actionId, 'open_garage_lookup');

  const licReply = buildTroppiReply('¿Cuándo vence mi licencia?', baseCtx);
  assert.equal(licReply.actionId, 'open_driver_docs');
});

function buildSampleCar(): GarageVehicleRecord {
  const car = createVehicleByPlate({
    plate: 'KLM789',
    type: 'carro',
    brand: 'Mazda',
    model: 'CX-30',
    line: 'Grand Touring',
    year: '2022',
    color: 'Rojo',
    city: 'bogota',
  });
  car.id = 'veh_car_klm789';
  car.profile.documents.soatExpiryDate = '2026-07-15';
  car.profile.documents.rtmExpiryDate = '2026-06-20';
  car.meta.soatInsurer = 'Seguros SURA';
  car.meta.rtmCdaName = 'CDA Automas Bogotá';
  car.profile.odometer.currentKm = 34200;
  car.profile.oilReminder = {
    intervalKm: 5000,
    lastChangeKm: 30000,
    lastChangeDate: '2026-01-10',
  };
  car.meta.fines = {
    consultationStatus: 'verified',
    lastCheckedAt: '2026-05-01',
    sourceLabel: 'SIMIT Oficial',
    items: [
      {
        id: 'f1',
        comparendoNumber: '11001000000039991',
        date: '2026-04-12',
        reason: 'Exceso de velocidad',
        amountCop: 604100,
        discountDeadline: '2026-05-20',
        status: 'pendiente',
      },
    ],
  };
  car.meta.taxes = {
    consultationStatus: 'verified',
    year: 2026,
    status: 'due_soon',
    dueDate: '2026-06-30',
    discountDueDate: '2026-05-25',
    amountCop: 1450000,
    lastCheckedAt: '2026-05-01',
    sourceLabel: 'Secretaría de Hacienda Bogotá',
  };
  car.meta.maintenanceReminders = [
    {
      id: 'rem_tires',
      title: 'Rotación y cambio de llantas',
      category: 'llantas',
      dueDate: '2026-06-05',
      dueKm: 40000,
      notes: 'Revisar labrado delantero',
      completedAt: null,
    },
  ];
  return car;
}

function buildSampleMoto(): GarageVehicleRecord {
  const moto = createVehicleByPlate({
    plate: 'MNO45E',
    type: 'moto',
    brand: 'Yamaha',
    model: 'MT-03',
    line: 'ABS',
    year: '2023',
    color: 'Negro',
    city: 'bogota',
  });
  moto.id = 'veh_moto_mno45e';
  moto.profile.documents.soatExpiryDate = '2026-11-10';
  moto.meta.fines = {
    consultationStatus: 'verified',
    lastCheckedAt: '2026-05-02',
    sourceLabel: 'SIMIT Oficial',
    items: [],
  };
  return moto;
}

function buildSamplePremiumReport(vehicle: GarageVehicleRecord): PremiumVehicleHistoryReport {
  return {
    id: 'rep_klm789',
    reportId: 'rep_klm789',
    vehicleId: vehicle.id,
    plate: vehicle.plate,
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'Grand Touring',
    model: 'CX-30',
    year: '2022',
    color: 'Rojo',
    sideImageStoragePath: null,
    sideImageUrl: null,
    consultedAt: '2026-05-01T14:00:00.000Z',
    updatedAtSource: '2026-05-01T14:00:00.000Z',
    completeness: 'complete',
    isPartial: false,
    overallStatus: 'verified',
    statusBreakdown: { verified: 16, stale: 0, unavailable: 0, query_error: 0 },
    effectiveRetentionDays: 30,
    expiresAt: '2026-05-31T14:00:00.000Z',
    thirdPartyPiiProtected: true,
    providerRetentions: [],
    providers: [],
    inconsistencies: [],
    isAuthorizedConsultation: true,
    consentVersion: 'ley-1581-v1',
    sections: [
      {
        id: 'historial_propietarios',
        title: 'Historial de propietarios',
        status: 'verified',
        confirmedClear: null,
        sourceLabel: 'Verifik RUNT',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: '2 propietarios confirmados.',
        cautionNotice: null,
        fields: [{ label: 'Propietarios', value: '2' }],
        records: [],
      },
      {
        id: 'accidentes_siniestros',
        title: 'Accidentes y siniestros',
        status: 'verified',
        confirmedClear: true,
        sourceLabel: 'PlacAPI / Fasecolda',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: 'Sin accidentes ni siniestros reportados.',
        cautionNotice: null,
        fields: [],
        records: [],
      },
      {
        id: 'perdidas_totales',
        title: 'Pérdidas totales',
        status: 'verified',
        confirmedClear: true,
        sourceLabel: 'PlacAPI / Fasecolda',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: 'Sin pérdidas totales.',
        cautionNotice: null,
        fields: [],
        records: [],
      },
      {
        id: 'embargos_prendas',
        title: 'Embargos y prendas',
        status: 'verified',
        confirmedClear: false,
        sourceLabel: 'Verifik RUNT',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: 'Registra 1 prenda activa con entidad financiera.',
        cautionNotice: null,
        fields: [],
        records: [
          {
            id: 'p1',
            title: 'Prenda sin tenencia',
            badge: 'Activa',
          },
        ],
      },
      {
        id: 'limitaciones_propiedad',
        title: 'Limitaciones a la propiedad',
        status: 'verified',
        confirmedClear: true,
        sourceLabel: 'Verifik RUNT',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: 'Sin embargos judiciales.',
        cautionNotice: null,
        fields: [],
        records: [],
      },
      {
        id: 'avaluo_comercial',
        title: 'Avalúo comercial',
        status: 'verified',
        confirmedClear: null,
        sourceLabel: 'Fasecolda / PlacAPI',
        consultedAt: '2026-05-01T14:00:00.000Z',
        updatedAt: '2026-05-01T14:00:00.000Z',
        summaryText: 'Avalúo comercial $ 108.500.000.',
        cautionNotice: null,
        fields: [
          { label: 'Valor comercial', value: '$ 108.500.000' },
          { label: 'Código Fasecolda', value: '05606021' },
        ],
        records: [],
      },
    ],
    timeline: {
      events: [],
      totalEventsCount: 0,
      datedEventsCount: 0,
      undatedEventsCount: 0,
      availableCategories: [],
      thirdPartyPiiProtected: true,
      generatedAt: '2026-05-01T14:00:00.000Z',
      notice: null,
      ownershipSummary: {
        ownersCountConfirmed: true,
        ownersCount: 2,
        ownershipChangesCount: 1,
        sourceLabel: 'Verifik RUNT',
        verificationStatus: 'verified',
        consultedAt: '2026-05-01T14:00:00.000Z',
        privacyNotice: 'Datos de terceros anonimizados.',
        tenures: [
          {
            order: 1,
            label: 'Propietario #1',
            ownerCategory: 'persona_natural',
            isCurrent: false,
            acquisitionDate: '2022-03-01',
            endDate: '2024-03-01',
            durationLabel: '2 años',
            durationConfirmed: true,
            sourceLabel: 'Verifik RUNT',
            verificationStatus: 'verified',
          },
          {
            order: 2,
            label: 'Propietario #2',
            ownerCategory: 'persona_natural',
            isCurrent: true,
            acquisitionDate: '2024-03-01',
            endDate: null,
            durationLabel: '2 años y 2 meses',
            durationConfirmed: true,
            sourceLabel: 'Verifik RUNT',
            verificationStatus: 'verified',
          },
        ],
      },
    },
  };
}

test('buildTroppiReply answers all 12 core questions using persisted vehicle intelligence with zero fabrication', () => {
  const refDate = new Date(2026, 4, 10); // 2026-05-10
  const car = buildSampleCar();
  const moto = buildSampleMoto();
  const premiumReport = buildSamplePremiumReport(car);

  const ctx: TroppiAssistantContext = {
    activeVehicle: car,
    savedVehicles: [car, moto],
    soatEval: null,
    rtmEval: null,
    picoToday: null,
    driverDocs: {
      ...DEFAULT_DRIVER_EXTRA_DOCS,
      driverLicenseExpiryDate: '2029-05-10',
      driverLicenseCategory: 'B1',
      allRiskExpiryDate: '2026-08-01',
      allRiskInsurer: 'Allianz',
    },
    locationLabel: 'Bogotá',
    weatherSummaryLine: 'Cielo despejado',
    weatherTempLabel: '18°C',
    premiumHistories: [premiumReport],
    referenceDate: refDate,
  };

  // 1. ¿Cuándo vence mi SOAT?
  const soat = buildTroppiReply('¿Cuándo vence mi SOAT?', ctx);
  assert.equal(soat.actionId, 'open_garage_soat');
  assert.match(soat.answer, /Hechos verificados:/);
  assert.match(soat.answer, /KLM789/);
  assert.match(soat.answer, /66 días/);
  assert.match(soat.answer, /Seguros SURA/);

  // 2. ¿Cuándo vence mi tecnomecánica?
  const rtm = buildTroppiReply('¿Cuándo vence mi tecnomecánica?', ctx);
  assert.equal(rtm.actionId, 'open_garage_rtm');
  assert.match(rtm.answer, /41 días/);
  assert.match(rtm.answer, /CDA Automas/);

  // 3. ¿Puedo circular hoy?
  const pico = buildTroppiReply('¿Puedo circular hoy?', ctx);
  assert.equal(pico.actionId, 'open_garage_pico');
  assert.match(pico.answer, /KLM789/);
  assert.match(pico.answer, /Recomendación:/);

  // 4. ¿Tengo multas?
  const fines = buildTroppiReply('¿Tengo multas?', ctx);
  assert.equal(fines.actionId, 'open_garage_fines');
  assert.match(fines.answer, /1 comparendo pendiente/);
  assert.match(fines.answer, /604\.100/);

  // 5. ¿Cuántos propietarios ha tenido mi vehículo?
  const owners = buildTroppiReply('¿Cuántos propietarios ha tenido mi vehículo?', ctx);
  assert.equal(owners.actionId, 'open_full_verification');
  assert.match(owners.answer, /2 propietarios/);
  assert.match(owners.answer, /1 traspaso/);
  assert.match(owners.answer, /Propietario #1: 2 años/);

  // 6. ¿Tiene accidentes registrados? (Must NOT route to SOS!)
  const accidents = buildTroppiReply('¿Tiene accidentes registrados?', ctx);
  assert.equal(accidents.actionId, 'open_full_verification');
  assert.match(accidents.answer, /No se registran accidentes ni siniestros confirmados/);
  assert.match(accidents.answer, /Pérdidas totales: sin reporte confirmado/);

  // 7. ¿Tiene embargos?
  const embargoes = buildTroppiReply('¿Tiene embargos?', ctx);
  assert.equal(embargoes.actionId, 'open_full_verification');
  assert.match(embargoes.answer, /prenda activa/i);
  assert.match(embargoes.answer, /Limitaciones a la propiedad: sin restricciones confirmadas/);

  // 8. ¿Cuánto vale comercialmente?
  const valuation = buildTroppiReply('¿Cuánto vale comercialmente?', ctx);
  assert.equal(valuation.actionId, 'open_full_verification');
  assert.match(valuation.answer, /108\.500\.000/);
  assert.match(valuation.answer, /05606021/);

  // 9. ¿Cuánto debo pagar de impuestos?
  const taxes = buildTroppiReply('¿Cuánto debo pagar de impuestos?', ctx);
  assert.equal(taxes.actionId, 'open_garage_taxes');
  assert.match(taxes.answer, /1\.450\.000/);
  assert.match(taxes.answer, /2026/);

  // 10. ¿Qué debo revisar antes de comprar este vehículo?
  const preBuy = buildTroppiReply('¿Qué debo revisar antes de comprar este vehículo?', ctx);
  assert.equal(preBuy.actionId, 'open_full_verification');
  assert.match(preBuy.answer, /Hechos verificados:/);
  assert.match(preBuy.answer, /Propietarios confirmados: 2/);
  assert.match(preBuy.answer, /peritaje/i);

  // 11. ¿Cuáles son mis próximos vencimientos?
  const expirations = buildTroppiReply('¿Cuáles son mis próximos vencimientos?', ctx);
  assert.match(expirations.answer, /Rotación y cambio de llantas/);
  assert.match(expirations.answer, /Tecnomecánica/);
  assert.match(expirations.answer, /SOAT/);
  // Earliest expiry is tires on 2026-06-05 (26 days away)
  assert.equal(expirations.actionId, 'open_garage_tires');

  // 12. ¿Cuándo debo realizar mantenimiento?
  const maint = buildTroppiReply('¿Cuándo debo realizar mantenimiento?', ctx);
  assert.equal(maint.actionId, 'open_garage_maintenance');
  assert.match(maint.answer, /34\.200 km/);
  assert.match(maint.answer, /800 km/); // 35,000 - 34,200 = 800 km due soon
  assert.match(maint.answer, /Rotación y cambio de llantas/);

  // Real emergency still routes to SOS even with accident word
  const emergency = buildTroppiReply('Tuve un accidente y necesito grúa', ctx);
  assert.equal(emergency.actionId, 'open_sos');
});

test('buildTroppiReply isolates multi-vehicle plate queries and never invents unverified data', () => {
  const refDate = new Date(2026, 4, 10); // 2026-05-10
  const car = buildSampleCar();
  const moto = buildSampleMoto();
  const carReport = buildSamplePremiumReport(car);

  const expiredIntel: PersistedVehicleIntelligence = {
    id: 'vis_expired',
    ownerId: 'u1',
    vehicleId: moto.id,
    reportId: 'rep_exp',
    plate: moto.plate,
    schemaVersion: '1.0',
    completeness: 'complete',
    isPartial: false,
    overallStatus: 'verified',
    consultedAt: '2026-01-01T10:00:00.000Z',
    updatedAtSource: '2026-01-01T10:00:00.000Z',
    effectiveRetentionDays: 30,
    expiresAt: '2026-02-01T10:00:00.000Z', // EXPIRED relative to refDate (2026-05-10)
    thirdPartyPiiProtected: true,
    statusBreakdown: { verified: 5, stale: 0, unavailable: 0, query_error: 0 },
    providers: [],
    inconsistencies: [],
    providerRetentions: [],
    riskSummary: {
      fines: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'SIMIT' },
      accidents: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'PlacAPI' },
      embargoes: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'Verifik' },
      pledges: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'Verifik' },
      theft: { confirmedClear: true, recordsCount: 0, status: 'verified', source: 'RUNT' },
    },
    consentVersion: 'ley-1581-v1',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
  };

  const ctx: TroppiAssistantContext = {
    activeVehicle: car,
    savedVehicles: [car, moto],
    soatEval: null,
    rtmEval: null,
    picoToday: null,
    driverDocs: DEFAULT_DRIVER_EXTRA_DOCS,
    locationLabel: 'Bogotá',
    weatherSummaryLine: 'Nublado',
    weatherTempLabel: '16°C',
    premiumHistories: [carReport],
    vehicleIntelligence: [expiredIntel],
    referenceDate: refDate,
  };

  // Querying moto MNO45E explicitly while car KLM789 is active MUST isolate to moto MNO45E
  const motoFines = buildTroppiReply('¿Tiene multas la moto MNO45E?', ctx);
  assert.match(motoFines.answer, /MNO45E/);
  assert.match(motoFines.answer, /Sin comparendos pendientes/);
  assert.doesNotMatch(motoFines.answer, /KLM789/);

  // Moto has NO unexpired accidents consultation -> MUST mark as unavailable (never assume clean, never leak car's report)
  const motoAccidents = buildTroppiReply('¿MNO45E tiene accidentes registrados?', ctx);
  assert.match(motoAccidents.answer, /MNO45E/);
  assert.match(motoAccidents.answer, /Información no disponible:/);
  assert.match(motoAccidents.answer, /No asumimos que esté libre de choques/i);

  // Moto has NO owners history -> MUST NOT fabricate or leak car's 2 owners
  const motoOwners = buildTroppiReply('¿Cuántos propietarios ha tenido MNO45E?', ctx);
  assert.match(motoOwners.answer, /Información no disponible:/);
  assert.doesNotMatch(motoOwners.answer, /2 propietarios/);

  // Mentioning an unknown plate NOT in garage should clearly report it's not saved
  const unknownPlate = buildTroppiReply('¿Tiene embargos la placa ZZZ999?', ctx);
  assert.equal(unknownPlate.actionId, 'open_garage_lookup');
  assert.match(unknownPlate.answer, /ZZZ999/);
  assert.match(unknownPlate.answer, /Información no disponible:/);
});
