import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateGpsSegmentKm,
  countUrgentVehicleAlerts,
  createDefaultVehicleProfile,
  evaluateDocumentStatus,
  evaluateFuelEfficiency,
  evaluateOilChangeStatus,
  formatCop,
  formatDecimalEs,
  formatKm,
  formatVehicleSummaryTitle,
  parseVehicleProfileState,
  recordRefuelAndReset,
  resetFuelTripOnly,
  shiftYearMonth,
  summarizeMonthlyExpenses,
  type VehicleExpense,
} from './vehicleLogic';

test('evaluateDocumentStatus handles unconfigured, valid, expiring soon, today, and expired dates', () => {
  const fixedNow = new Date(2026, 10, 30, 14, 0, 0); // 2026-11-30

  assert.equal(evaluateDocumentStatus(null, fixedNow).status, 'unconfigured');
  assert.equal(evaluateDocumentStatus('invalid', fixedNow).status, 'unconfigured');

  const valid = evaluateDocumentStatus('2027-03-15', fixedNow);
  assert.equal(valid.status, 'valid');
  assert.equal(valid.daysRemaining, 105);

  const soon = evaluateDocumentStatus('2026-12-15', fixedNow);
  assert.equal(soon.status, 'expiring_soon');
  assert.equal(soon.daysRemaining, 15);
  assert.equal(soon.label, 'Vence en 15 días');

  const today = evaluateDocumentStatus('2026-11-30', fixedNow);
  assert.equal(today.status, 'expiring_soon');
  assert.equal(today.daysRemaining, 0);
  assert.equal(today.label, 'Vence hoy');

  const expired = evaluateDocumentStatus('2026-11-25', fixedNow);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.daysRemaining, -5);
  assert.equal(expired.label, 'Vencido hace 5 días');
});

test('evaluateOilChangeStatus computes remaining km, progress, due soon, and overdue accurately', () => {
  const ok = evaluateOilChangeStatus(13000, {
    intervalKm: 3000,
    lastChangeKm: 12000,
    lastChangeDate: '2026-10-01',
  });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.kmSinceChange, 1000);
  assert.equal(ok.kmRemaining, 2000);
  assert.equal(ok.nextDueKm, 15000);
  assert.equal(ok.progressPct, 33);

  const dueSoon = evaluateOilChangeStatus(14650, {
    intervalKm: 3000,
    lastChangeKm: 12000,
    lastChangeDate: '2026-10-01',
  });
  assert.equal(dueSoon.status, 'due_soon');
  assert.equal(dueSoon.kmRemaining, 350);

  const overdue = evaluateOilChangeStatus(15420, {
    intervalKm: 3000,
    lastChangeKm: 12000,
    lastChangeDate: '2026-10-01',
  });
  assert.equal(overdue.status, 'overdue');
  assert.equal(overdue.kmRemaining, -420);
  assert.equal(overdue.progressPct, 100);
  assert.equal(overdue.label, 'Pasado por 420 km');
});

test('summarizeMonthlyExpenses filters by month and aggregates categories in descending order', () => {
  const expenses: VehicleExpense[] = [
    {
      id: 'e1',
      date: '2026-11-05',
      category: 'combustible',
      description: 'Gasolina extra',
      amountCop: 50000,
    },
    {
      id: 'e2',
      date: '2026-11-12',
      category: 'mantenimiento',
      description: 'Cambio de aceite',
      amountCop: 150000,
    },
    {
      id: 'e3',
      date: '2026-11-20',
      category: 'combustible',
      description: 'Tanqueada',
      amountCop: 50000,
    },
    {
      id: 'e4',
      date: '2026-10-28',
      category: 'lavado',
      description: 'Lavado mes anterior',
      amountCop: 30000,
    },
  ];

  const nov = summarizeMonthlyExpenses(expenses, '2026-11');
  assert.equal(nov.monthTotalCop, 250000);
  assert.equal(nov.count, 3);
  assert.equal(nov.byCategory.length, 2);
  assert.equal(nov.byCategory[0].category, 'mantenimiento');
  assert.equal(nov.byCategory[0].totalCop, 150000);
  assert.equal(nov.byCategory[0].pct, 60);
  assert.equal(nov.byCategory[1].category, 'combustible');
  assert.equal(nov.byCategory[1].totalCop, 100000);
  assert.equal(nov.byCategory[1].pct, 40);

  const dec = summarizeMonthlyExpenses(expenses, '2026-12');
  assert.equal(dec.monthTotalCop, 0);
  assert.equal(dec.count, 0);
  assert.deepEqual(dec.byCategory, []);
});

test('countUrgentVehicleAlerts counts SOAT, RTM, and oil change warnings accurately', () => {
  const fixedNow = new Date(2026, 10, 30, 10, 0, 0);
  const state = createDefaultVehicleProfile();
  assert.equal(countUrgentVehicleAlerts(state, fixedNow), 0);

  state.odometer.currentKm = 15200;
  state.oilReminder = { intervalKm: 3000, lastChangeKm: 12000, lastChangeDate: '2026-09-01' };
  state.documents.soatExpiryDate = '2026-12-10'; // expiring soon
  state.documents.rtmExpiryDate = '2027-06-01'; // valid

  assert.equal(countUrgentVehicleAlerts(state, fixedNow), 2);
});

test('formatting and parsing helpers are safe and consistent', () => {
  assert.equal(formatCop(145000), '$145.000');
  assert.equal(formatCop(0), '$0');
  assert.equal(formatKm(24580), '24.580 km');
  assert.equal(shiftYearMonth('2026-11', 2), '2027-01');
  assert.equal(shiftYearMonth('2026-01', -1), '2025-12');

  assert.equal(
    formatVehicleSummaryTitle({
      type: 'moto',
      brand: 'Yamaha',
      model: 'MT-03',
      displacementCc: '321',
    }),
    'Yamaha MT-03 · 321 cc'
  );

  const sanitized = parseVehicleProfileState({
    vehicle: { type: 'carro', brand: 'Mazda', model: '3', displacementCc: '2000' },
    odometer: { currentKm: 42100, updatedAt: '2026-11-30', history: [] },
  });
  assert.equal(sanitized.vehicle.type, 'carro');
  assert.equal(sanitized.oilReminder.intervalKm, 5000);
  assert.equal(sanitized.odometer.currentKm, 42100);
  assert.equal(sanitized.fuelTracker.currentTripKm, 0);
});

test('calculateGpsSegmentKm measures real movement while rejecting jitter, poor accuracy, and teleports', () => {
  // ~1.11 km north along Bogotá corridor (0.01 deg lat) over 90 seconds (~44 km/h)
  const validKm = calculateGpsSegmentKm(4.65, -74.08, 4.66, -74.08, 12, 90_000);
  assert.ok(validKm > 1.05 && validKm < 1.15, `expected ~1.11 km, got ${validKm}`);

  // Stationary jitter (< 15m) ignored
  assert.equal(calculateGpsSegmentKm(4.65, -74.08, 4.65005, -74.08, 10, 5_000), 0);

  // Poor GPS accuracy (> 80m) ignored
  assert.equal(calculateGpsSegmentKm(4.65, -74.08, 4.66, -74.08, 150, 90_000), 0);

  // Teleport jump (> 220 km/h in 2 seconds) ignored
  assert.equal(calculateGpsSegmentKm(4.65, -74.08, 4.67, -74.08, 10, 2_000), 0);
});

test('recordRefuelAndReset computes km/gal and COP/km, resets trip to 0, syncs expenses & odometer, and updates averages', () => {
  const initial = createDefaultVehicleProfile();
  initial.odometer.currentKm = 14000;
  initial.fuelTracker.currentTripKm = 240;

  const afterFirstFill = recordRefuelAndReset(initial, {
    date: '2026-11-30',
    costCop: 48000,
    gallons: 2.4,
    fuelType: 'corriente',
    addToExpenses: true,
    syncOdometer: true,
  });

  assert.equal(afterFirstFill.fuelTracker.currentTripKm, 0);
  assert.equal(afterFirstFill.fuelTracker.refuelHistory.length, 1);
  assert.equal(afterFirstFill.fuelTracker.refuelHistory[0].kmPerGallon, 100);
  assert.equal(afterFirstFill.fuelTracker.refuelHistory[0].costPerKm, 200);
  assert.equal(afterFirstFill.odometer.currentKm, 14240);
  assert.equal(afterFirstFill.expenses.length, 1);
  assert.equal(afterFirstFill.expenses[0].category, 'combustible');
  assert.equal(afterFirstFill.expenses[0].amountCop, 48000);

  // Drive 35.5 km on the new tank -> estimate trip spend using average COP/km ($200/km => $7.100)
  afterFirstFill.fuelTracker.currentTripKm = 35.5;
  const metrics = evaluateFuelEfficiency(afterFirstFill.fuelTracker);
  assert.equal(metrics.avgKmPerGallon, 100);
  assert.equal(metrics.avgCostPerKm, 200);
  assert.equal(metrics.estimatedTripCostCop, 7100);
  assert.equal(formatDecimalEs(35.5, 1), '35,5');

  // Reset only zeros trip without deleting refuel history
  const resetOnly = resetFuelTripOnly(afterFirstFill);
  assert.equal(resetOnly.fuelTracker.currentTripKm, 0);
  assert.equal(resetOnly.fuelTracker.refuelHistory.length, 1);
});
