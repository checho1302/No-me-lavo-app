import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addBusinessDays,
  createDefaultVehicleFinesState,
  evaluateFinesAlerts,
  evaluateStatutoryDiscounts,
  summarizeVehicleFines,
  toGarageFinesObligation,
  type DetailedFineItem,
} from './finesLogic';
import {
  getOfficialMobilityDirectory,
  lookupOfficialFines,
  requestAuthorizedCourseScheduling,
} from '../../server/finesProviders.ts';

function makeFine(overrides: Partial<DetailedFineItem>): DetailedFineItem {
  return {
    id: 'fine-1',
    kind: 'comparendo',
    comparendoNumber: '110010000000123456',
    infractionCode: 'C29',
    infractionDate: '2026-12-01',
    notificationDate: null,
    cityCode: 'bogota',
    location: 'Autopista Norte con Calle 127',
    description: 'Conducir un vehículo a velocidad superior a la máxima permitida',
    authorityName: 'Secretaría Distrital de Movilidad de Bogotá',
    originalAmountCop: 650000,
    pendingAmountCop: 650000,
    status: 'pendiente',
    paymentDeadline: null,
    officialSourceLabel: 'SIMIT Oficial',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-01',
    ...overrides,
  };
}

test('addBusinessDays accurately skips weekends for statutory Colombian windows', () => {
  // 2026-12-01 is Tuesday: +5 business days = Tuesday 2026-12-08
  assert.equal(addBusinessDays('2026-12-01', 5), '2026-12-08');
  // +11 business days from Tuesday 2026-12-01 = Wednesday 2026-12-16
  assert.equal(addBusinessDays('2026-12-01', 11), '2026-12-16');
  // +20 business days from Tuesday 2026-12-01 = Tuesday 2026-12-29
  assert.equal(addBusinessDays('2026-12-01', 20), '2026-12-29');
});

test('evaluateStatutoryDiscounts computes 50%, 25%, and expired windows for presencial vs fotomulta', () => {
  const comparendo = makeFine({ kind: 'comparendo', infractionDate: '2026-12-01' });

  // Day 3 (2026-12-04): within 5 business days (2026-12-08) -> 50% discount
  const within50 = evaluateStatutoryDiscounts(comparendo, new Date(2026, 11, 4));
  assert.equal(within50.eligible, true);
  assert.equal(within50.activePercent, 50);
  assert.equal(within50.discount50Deadline, '2026-12-08');
  assert.equal(within50.estimatedSavingsCop, 325000);
  assert.equal(within50.estimatedPayableWithDiscountCop, 325000);

  // Day 10 (2026-12-11): past 5 business days, within 20 business days (2026-12-29) -> 25% discount
  const within25 = evaluateStatutoryDiscounts(comparendo, new Date(2026, 11, 11));
  assert.equal(within25.eligible, true);
  assert.equal(within25.activePercent, 25);
  assert.equal(within25.estimatedSavingsCop, 162500);

  // Fotomulta uses notificationDate (11 business days for 50%)
  const fotomulta = makeFine({
    kind: 'fotomulta',
    infractionDate: '2026-11-20',
    notificationDate: '2026-12-01',
  });
  const foto50 = evaluateStatutoryDiscounts(fotomulta, new Date(2026, 11, 14));
  assert.equal(foto50.eligible, true);
  assert.equal(foto50.activePercent, 50);
  assert.equal(foto50.discount50Deadline, '2026-12-16');

  // Impugnacion suspends discount eligibility
  const impugnada = makeFine({ status: 'en_impugnacion' });
  const impEval = evaluateStatutoryDiscounts(impugnada, new Date(2026, 11, 4));
  assert.equal(impEval.eligible, false);
  assert.equal(impEval.activePercent, 0);
});

test('summarizeVehicleFines & evaluateFinesAlerts aggregate pending debt, savings, alerts, and Garage sync', () => {
  const now = new Date(2026, 11, 4); // 2026-12-04
  const state = createDefaultVehicleFinesState('KLO456');

  // Initially pending consultation -> yellow
  const initialSummary = summarizeVehicleFines(state, now);
  assert.equal(initialSummary.overallTone, 'yellow');
  assert.equal(initialSummary.totalPendingCop, 0);

  // Add one pending comparendo (50% eligible, deadline 2026-12-08 = 4 days away) and one paid history item
  const activeFine = makeFine({ id: 'f-active', pendingAmountCop: 650000, status: 'pendiente' });
  const paidFine = makeFine({ id: 'f-paid', pendingAmountCop: 580000, status: 'pagado' });
  const populated = {
    ...state,
    consultationStatus: 'verified' as const,
    lastConsultedAt: '2026-12-04',
    items: [activeFine, paidFine],
    courseAppointments: [
      {
        id: 'appt-1',
        plate: 'KLO456',
        fineId: 'f-active',
        comparendoNumber: activeFine.comparendoNumber,
        providerId: 'vus_bogota',
        providerName: 'VUS Bogotá',
        modality: 'presencial' as const,
        scheduledDate: '2026-12-05',
        scheduledTime: '09:00',
        locationOrLink: 'Sede Calle 13',
        status: 'agendada' as const,
        bookingReference: 'VUS-991',
        createdAt: '2026-12-04',
      },
    ],
  };

  const summary = summarizeVehicleFines(populated, now);
  assert.equal(summary.overallTone, 'red');
  assert.equal(summary.activeCount, 1);
  assert.equal(summary.historyCount, 1);
  assert.equal(summary.totalPendingCop, 650000);
  assert.equal(summary.potentialDiscountSavingsCop, 325000);
  assert.equal(summary.estimatedWithActiveDiscountCop, 325000);

  const alerts = evaluateFinesAlerts(populated, now);
  assert.equal(alerts.some((a) => a.category === 'descuento'), true);
  assert.equal(alerts.some((a) => a.category === 'curso_cia'), true);

  const synced = toGarageFinesObligation(populated);
  assert.equal(synced.consultationStatus, 'verified');
  assert.equal(synced.items.length, 2);
  assert.equal(synced.items[0].status, 'pendiente');
  assert.equal(synced.items[1].status, 'pagado');
});

test('server SIMIT & course providers never fabricate fines, bypass captchas, or simulate bookings', async () => {
  const dir = getOfficialMobilityDirectory();
  assert.equal(dir.policy, 'authorized_mechanisms_only');
  assert.equal(dir.authorities.some((a) => a.id === 'simit'), true);
  assert.equal(dir.courseProviders.length >= 3, true);

  const plateLookup = await lookupOfficialFines({
    queryMode: 'plate',
    plate: 'KLO456',
    cityCode: 'bogota',
  });
  assert.equal(plateLookup.ok, true);
  assert.equal(plateLookup.status, 'integration_pending');
  assert.equal(plateLookup.simulated, false);
  assert.equal(plateLookup.captchaBypassAttempted, false);
  assert.equal(plateLookup.fines.length, 0);

  const docLookup = await lookupOfficialFines({
    queryMode: 'document',
    documentType: 'CC',
    documentNumber: '1018456789',
    cityCode: 'medellin',
  });
  assert.equal(docLookup.ok, true);
  assert.equal(docLookup.status, 'integration_pending');
  assert.equal(docLookup.maskedQueryLabel, 'CC ••••789');
  assert.equal(docLookup.fines.length, 0);

  const invalidPlate = await lookupOfficialFines({
    queryMode: 'plate',
    plate: 'INVALID',
  });
  assert.equal(invalidPlate.ok, false);
  assert.equal(invalidPlate.status, 'invalid_request');

  const courseResp = requestAuthorizedCourseScheduling({
    providerId: 'vus_bogota',
    plate: 'KLO456',
    comparendoNumber: '1100100001',
  });
  assert.equal(courseResp.ok, true);
  assert.equal(courseResp.status, 'integration_pending');
  assert.equal(courseResp.simulated, false);
  assert.ok(courseResp.officialBookingUrl?.startsWith('https://'));
});
