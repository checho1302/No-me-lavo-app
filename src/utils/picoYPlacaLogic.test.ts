import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLOMBIA_PICO_CITIES,
  buildMonthlyPicoCalendar,
  computeEasterSunday,
  createDefaultPicoAlertSettings,
  evaluateMultiVehicleGaragePico,
  evaluatePicoYPlacaForDate,
  evaluatePreRestrictionAlert,
  getColombianHolidayOnDate,
  getColombianHolidaysForYear,
  isCartagenaDiaSinMoto,
  matchCoordinatesToColombianCity,
  quickValidateAndEvaluatePlate,
} from './picoYPlacaLogic';
import { createVehicleByPlate } from './garageLogic';

test('Colombian Ley Emiliani holidays and Easter compute accurately', () => {
  const easter2026 = computeEasterSunday(2026);
  assert.equal(easter2026.getFullYear(), 2026);
  assert.equal(easter2026.getMonth(), 3); // April (0-indexed)
  assert.equal(easter2026.getDate(), 5);

  const holidays2026 = getColombianHolidaysForYear(2026);
  assert.ok(holidays2026.length >= 18);

  // Reyes Magos 2026: Jan 6 (Tue) -> shifted to Monday Jan 12, 2026
  const reyes = getColombianHolidayOnDate(new Date(2026, 0, 12));
  assert.ok(reyes);
  assert.equal(reyes.name, 'Día de los Reyes Magos');
  assert.equal(reyes.isPuenteMonday, true);
  assert.equal(reyes.isRegionalPlanRetorno, true);

  // Independencia: fixed July 20, 2026 (Monday!)
  const july20 = getColombianHolidayOnDate(new Date(2026, 6, 20));
  assert.ok(july20);
  assert.equal(july20.name, 'Día de la Independencia');
  assert.equal(july20.isPuenteMonday, true);
});

test('Bogotá rules: calendar parity, moto exemption, EV/Hybrid exemption, and Puente Festivo Regional', () => {
  // 2026-12-03 is Thursday (odd calendar day 3):
  // In Bogotá odd days allow 1-2-3-4-5; restrict 6-7-8-9-0
  const thuOdd = new Date(2026, 11, 3);
  const carRestricted = evaluatePicoYPlacaForDate({
    plate: 'KLO456', // ends in 6 -> restricted on odd day
    vehicleType: 'carro',
    cityCode: 'bogota',
    date: thuOdd,
  });
  assert.equal(carRestricted.tone, 'red');
  assert.equal(carRestricted.isRestrictedDay, true);
  assert.equal(carRestricted.scheduleLabel, '6:00 a.m. – 9:00 p.m.');
  assert.ok(carRestricted.sourceName.includes('Movilidad'));
  assert.ok(carRestricted.decreeValidity.length > 0);
  assert.match(carRestricted.lastUpdated, /^\d{4}-\d{2}-\d{2}$/);

  const carFree = evaluatePicoYPlacaForDate({
    plate: 'ABC123', // ends in 3 -> allowed on odd day
    vehicleType: 'carro',
    cityCode: 'bogota',
    date: thuOdd,
  });
  assert.equal(carFree.tone, 'green');
  assert.equal(carFree.isRestrictedDay, false);

  // Electric & hybrid exempt in Bogotá
  const carEv = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    powertrain: 'electrico',
    cityCode: 'bogota',
    date: thuOdd,
  });
  assert.equal(carEv.tone, 'green');
  assert.equal(carEv.status, 'exempt_ev');

  const carHybrid = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    powertrain: 'hibrido',
    cityCode: 'bogota',
    date: thuOdd,
  });
  assert.equal(carHybrid.tone, 'green');
  assert.equal(carHybrid.status, 'exempt_hybrid');

  // Moto exempt in Bogotá
  const moto = evaluatePicoYPlacaForDate({
    plate: 'MTR89G',
    vehicleType: 'moto',
    cityCode: 'bogota',
    date: thuOdd,
  });
  assert.equal(moto.tone, 'green');
  assert.equal(moto.status, 'exempt_moto');

  // Puente festivo Monday (Reyes Magos 2026-01-12): Bogotá Regional applies to cars!
  const puenteMon = new Date(2026, 0, 12);
  const regionalEven = evaluatePicoYPlacaForDate({
    plate: 'KLO456', // even 6 -> enters 12-4pm, restricted 4-8pm
    vehicleType: 'carro',
    cityCode: 'bogota',
    date: puenteMon,
  });
  assert.equal(regionalEven.isRegionalDay, true);
  assert.equal(regionalEven.status, 'regional_restricted');
  assert.ok(regionalEven.scheduleLabel.includes('4:00 p.m. – 8:00 p.m.'));

  const regionalMoto = evaluatePicoYPlacaForDate({
    plate: 'MTR89G',
    vehicleType: 'moto',
    cityCode: 'bogota',
    date: puenteMon,
  });
  assert.equal(regionalMoto.isRegionalDay, true);
  assert.equal(regionalMoto.tone, 'green');
  assert.equal(regionalMoto.isRestrictedDay, false);
});

test('City-specific non-generic rules: Medellín first-digit motos, Bucaramanga Saturdays, Cartagena split hours & Día sin Moto, Barranquilla free cars', () => {
  // Medellín: Wednesday (2026-12-02) restricts [1, 8].
  // Moto MTR89G -> FIRST numeric digit is 8 (restricted!), last numeric digit is 9 (would NOT be restricted if generic!)
  const wed = new Date(2026, 11, 2);
  const medMoto = evaluatePicoYPlacaForDate({
    plate: 'MTR89G',
    vehicleType: 'moto',
    cityCode: 'medellin',
    date: wed,
  });
  assert.equal(medMoto.relevantDigit, 8);
  assert.equal(medMoto.isRestrictedDay, true);
  assert.equal(medMoto.scheduleLabel, '5:00 a.m. – 8:00 p.m.');

  // Bucaramanga: Saturday DOES have Pico y Placa (9:00 a.m. – 1:00 p.m.)!
  // 2026-01-03 is ref Saturday -> digits [1, 2]
  const refSat = new Date(2026, 0, 3);
  const bgaSat = evaluatePicoYPlacaForDate({
    plate: 'ABC121',
    vehicleType: 'carro',
    cityCode: 'bucaramanga',
    date: refSat,
  });
  assert.equal(bgaSat.tone, 'red');
  assert.equal(bgaSat.isRestrictedDay, true);
  assert.ok(bgaSat.scheduleLabel.includes('9:00 a.m. – 1:00 p.m.'));

  // Cartagena cars: two split peak windows (7-9am & 6-8pm)
  // Tuesday (2026-12-01) restricts [1, 2]
  const tue = new Date(2026, 11, 1);
  const ctgCar = evaluatePicoYPlacaForDate({
    plate: 'XYZ102',
    vehicleType: 'carro',
    cityCode: 'cartagena',
    date: tue,
  });
  assert.equal(ctgCar.isRestrictedDay, true);
  assert.equal(ctgCar.activeWindows.length, 2);
  assert.ok(ctgCar.scheduleLabel.includes('7:00 a.m. – 9:00 a.m.'));
  assert.ok(ctgCar.scheduleLabel.includes('6:00 p.m. – 8:00 p.m.'));

  // Cartagena Día sin Moto: 2nd Friday of Dec 2026 is Dec 11
  assert.equal(isCartagenaDiaSinMoto(new Date(2026, 11, 11)), true);
  assert.equal(isCartagenaDiaSinMoto(new Date(2026, 11, 4)), false);

  // Barranquilla cars: exempt from general Pico y Placa
  const baqCar = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    cityCode: 'barranquilla',
    date: wed,
  });
  assert.equal(baqCar.tone, 'green');
  assert.equal(baqCar.isRestrictedDay, false);

  // "otra" city never applies a generic rule
  const otherCity = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    cityCode: 'otra',
    date: wed,
  });
  assert.equal(otherCity.status, 'pending_verification');
  assert.equal(otherCity.needsLocalVerification, true);
});

test('Every supported city has verifiable traceability metadata (source, validity, lastUpdated)', () => {
  assert.ok(COLOMBIA_PICO_CITIES.length >= 9);
  for (const city of COLOMBIA_PICO_CITIES) {
    assert.ok(city.authorityName.length > 3, `Missing authorityName for ${city.code}`);
    assert.ok(city.authorityUrl.startsWith('https://'), `Non-HTTPS authorityUrl for ${city.code}`);
    assert.ok(city.decreeValidity.length > 5, `Missing decreeValidity for ${city.code}`);
    assert.match(city.lastUpdated, /^\d{4}-\d{2}-\d{2}$/, `Invalid lastUpdated for ${city.code}`);
  }
});

test('Monthly calendar, pre-restriction alerts, geolocation matcher, and multi-vehicle evaluation work end-to-end', () => {
  // Monthly calendar for Bogotá Jan 2026 (includes Jan 1 Año Nuevo & Jan 12 Reyes Magos Regional)
  const cal = buildMonthlyPicoCalendar({
    plate: 'KLO456',
    vehicleType: 'carro',
    cityCode: 'bogota',
    year: 2026,
    monthIndex: 0,
    today: new Date(2026, 0, 5),
  });
  assert.ok(cal.cells.length >= 28);
  assert.ok(cal.restrictedDaysCount > 0);
  assert.ok(cal.regionalDaysCount >= 1); // Jan 12 Reyes Magos
  assert.ok(cal.holidayDaysCount >= 2); // Jan 1 + Jan 12

  // Pre-restriction alert: 2026-12-03 at 5:40 a.m. (20 min before Bogotá 6:00 a.m. start) with 30 min lead
  const nowBeforeStart = new Date(2026, 11, 3, 5, 40, 0);
  const todayEval = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    cityCode: 'bogota',
    date: nowBeforeStart,
  });
  const tomorrowEval = evaluatePicoYPlacaForDate({
    plate: 'KLO456',
    vehicleType: 'carro',
    cityCode: 'bogota',
    date: new Date(2026, 11, 4, 5, 40, 0),
  });
  const alert = evaluatePreRestrictionAlert(
    todayEval,
    tomorrowEval,
    createDefaultPicoAlertSettings(),
    nowBeforeStart
  );
  assert.equal(alert.severity, 'imminent');
  assert.equal(alert.tone, 'red');
  assert.equal(alert.minutesRemaining, 20);

  // Geolocation matching
  const matchBog = matchCoordinatesToColombianCity(4.67, -74.06);
  assert.equal(matchBog.matched, true);
  assert.equal(matchBog.cityCode, 'bogota');

  const matchMed = matchCoordinatesToColombianCity(6.25, -75.56);
  assert.equal(matchMed.matched, true);
  assert.equal(matchMed.cityCode, 'medellin');

  const matchOutside = matchCoordinatesToColombianCity(40.7128, -74.006);
  assert.equal(matchOutside.matched, false);

  // Multi-vehicle garage matrix
  const v1 = createVehicleByPlate({ plate: 'KLO456', type: 'carro', city: 'bogota' });
  const v2 = createVehicleByPlate({ plate: 'MTR89G', type: 'moto', city: 'medellin' });
  const rows = evaluateMultiVehicleGaragePico([v1, v2], new Date(2026, 11, 2));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].plate, 'KLO456');
  assert.equal(rows[1].plate, 'MTR89G');
  assert.equal(rows[1].today.relevantDigit, 8);

  // Quick plate validation
  const bad = quickValidateAndEvaluatePlate({ rawPlate: '12', cityCode: 'bogota' });
  assert.equal(bad.ok, false);
  const good = quickValidateAndEvaluatePlate({ rawPlate: 'KLO456', cityCode: 'bogota' });
  assert.equal(good.ok, true);
});
