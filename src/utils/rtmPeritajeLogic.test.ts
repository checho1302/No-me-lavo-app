import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PERITAJE_PLANS_CATALOG,
  cancelTrackedAppointment,
  confirmTrackedAppointment,
  createDefaultVehicleRtmState,
  createTrackedAppointment,
  evaluateAllRtmAlerts,
  evaluateRtmValidity,
  filterCdaCenters,
  rescheduleTrackedAppointment,
} from './rtmPeritajeLogic';
import {
  getRtmAndPeritajeDirectory,
  lookupRtmByPlate,
  requestCdaAppointment,
  requestPeritajeQuotes,
} from '../../server/rtmPeritajeProviders.ts';

test('evaluateRtmValidity and evaluateAllRtmAlerts compute days, progress, and alerts accurately', () => {
  const now = new Date(2026, 11, 4); // 2026-12-04
  const state = createDefaultVehicleRtmState('KLO456');

  const pending = evaluateRtmValidity(state.rtm, state.alertConfig, now);
  assert.equal(pending.isPendingQuery, true);
  assert.equal(pending.tone, 'yellow');
  assert.equal(pending.daysRemaining, null);

  // Expiring in 10 days -> yellow validity + yellow alert
  const expiringState = {
    ...state,
    rtm: {
      ...state.rtm,
      status: 'verified' as const,
      cdaName: 'CDA Automás',
      issueDate: '2025-12-14',
      expiryDate: '2026-12-14',
    },
  };
  const evalSoon = evaluateRtmValidity(expiringState.rtm, expiringState.alertConfig, now);
  assert.equal(evalSoon.tone, 'yellow');
  assert.equal(evalSoon.daysRemaining, 10);
  assert.equal(evalSoon.validityProgressPct !== null && evalSoon.validityProgressPct > 90, true);

  const alertsSoon = evaluateAllRtmAlerts(expiringState, now);
  assert.equal(alertsSoon.length, 1);
  assert.equal(alertsSoon[0].category, 'rtm_vencimiento');

  // Expired 5 days ago -> red alert
  const expiredState = {
    ...expiringState,
    rtm: {
      ...expiringState.rtm,
      expiryDate: '2026-11-29',
    },
  };
  const evalExpired = evaluateRtmValidity(expiredState.rtm, expiredState.alertConfig, now);
  assert.equal(evalExpired.tone, 'red');
  assert.equal(evalExpired.daysRemaining, -5);
});

test('tracked appointment lifecycle supports creation, confirmation, rescheduling, and cancellation', () => {
  const appt = createTrackedAppointment({
    kind: 'rtm_cda',
    plate: 'KLO456',
    providerId: 'cda_automas_bogota_norte',
    providerName: 'CDA Automás · Sede Calle 134',
    cityCode: 'bogota',
    vehicleClass: 'carro',
    scheduledDate: '2026-12-07',
    scheduledTime: '10:00',
  });
  assert.equal(appt.status, 'por_confirmar_en_centro');

  const confirmed = confirmTrackedAppointment(appt, 'CDA-88412');
  assert.equal(confirmed.status, 'confirmada');
  assert.equal(confirmed.confirmationCode, 'CDA-88412');

  const rescheduled = rescheduleTrackedAppointment(confirmed, '2026-12-09', '14:30');
  assert.equal(rescheduled.status, 'reprogramada');
  assert.equal(rescheduled.previousDate, '2026-12-07');
  assert.equal(rescheduled.scheduledDate, '2026-12-09');
  assert.equal(rescheduled.scheduledTime, '14:30');

  const cancelled = cancelTrackedAppointment(rescheduled, 'Cambio de agenda');
  assert.equal(cancelled.status, 'cancelada');
  assert.equal(cancelled.cancelReason, 'Cambio de agenda');
});

test('filterCdaCenters filters by city, vehicle class, and search query', () => {
  const dir = getRtmAndPeritajeDirectory();
  const bogotaMotos = filterCdaCenters(dir.cdaCenters, {
    cityCode: 'bogota',
    vehicleClass: 'moto',
    query: 'automas',
  });
  assert.equal(bogotaMotos.length, 1);
  assert.equal(bogotaMotos[0].cityCode, 'bogota');

  const allCali = filterCdaCenters(dir.cdaCenters, {
    cityCode: 'cali',
    vehicleClass: 'all',
    query: '',
  });
  assert.equal(allCali.length >= 1, true);
  assert.equal(allCali.every((c) => c.cityCode === 'cali'), true);
});

test('PERITAJE_PLANS_CATALOG covers carro, camioneta, and moto with honest pending pricing', () => {
  assert.equal(PERITAJE_PLANS_CATALOG.length, 3);
  for (const plan of PERITAJE_PLANS_CATALOG) {
    assert.equal(plan.checksByClass.carro.length >= 3, true);
    assert.equal(plan.checksByClass.camioneta.length >= 3, true);
    assert.equal(plan.checksByClass.moto.length >= 3, true);
    assert.ok(plan.livePriceStatus.includes('pendiente'));
  }
});

test('server RTM & peritaje adapters never fabricate certificates, prices, availability, or confirmed bookings', async () => {
  const dir = getRtmAndPeritajeDirectory();
  assert.equal(dir.policy, 'official_runt_and_authorized_providers_only');
  assert.equal(dir.cdaCenters.every((c) => c.livePriceCop === null && c.availabilityStatus === 'pending_provider_api'), true);

  const lookup = await lookupRtmByPlate('KLO456');
  assert.equal(lookup.ok, true);
  assert.equal(lookup.status, 'integration_pending');
  assert.equal(lookup.simulated, false);
  assert.equal(lookup.certificate, null);

  const booking = requestCdaAppointment({
    plate: 'KLO456',
    cdaId: 'cda_automas_bogota_norte',
    preferredDate: '2026-12-10',
  });
  assert.equal(booking.ok, true);
  assert.equal(booking.status, 'integration_pending');
  assert.equal(booking.simulated, false);
  assert.equal(booking.confirmedSlot, null);

  const quoteMoto = requestPeritajeQuotes({
    plate: 'MTR89G',
    vehicleClass: 'moto',
    planTier: 'completo',
    cityCode: 'bogota',
  });
  assert.equal(quoteMoto.ok, true);
  assert.equal(quoteMoto.simulated, false);
  assert.equal(quoteMoto.offers.length >= 2, true);
  assert.equal(quoteMoto.offers.every((o) => o.quotedPriceCop === null && o.status === 'pending_commercial_agreement'), true);
});
