import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkJuradoStatus,
  computeElectionCountdown,
  countUnreadNotifications,
  getNextMajorElection,
  getRecommendedServices,
  getTerritoryIndicators,
  lookupPollingStation,
  mergeSuperappNotifications,
  normalizeSearchText,
  resolveTerritoryKeyForCity,
  searchSuperapp,
} from './politicalLogic';
import { BASE_SUPERAPP_NOTIFICATIONS } from '../data/colombiaPoliticalData';

test('computeElectionCountdown computes exact days/hours/minutes/seconds for future date and zero for past', () => {
  const now = Date.parse('2026-12-03T12:00:00Z');
  const future = new Date(now + (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000).toISOString();
  const res = computeElectionCountdown(future, now);
  assert.equal(res.isPast, false);
  assert.equal(res.days, 2);
  assert.equal(res.hours, 3);
  assert.equal(res.minutes, 4);
  assert.equal(res.seconds, 5);

  const past = computeElectionCountdown('2020-01-01T00:00:00Z', now);
  assert.equal(past.isPast, true);
  assert.equal(past.totalSeconds, 0);
});

test('getNextMajorElection selects the upcoming 2027 territorial election from Dec 2026', () => {
  const now = Date.parse('2026-12-03T18:00:00-05:00');
  const next = getNextMajorElection(undefined, now);
  assert.equal(next.id, 'evt-elecciones-territoriales-2027');
});

test('normalizeSearchText and searchSuperapp match Spanish terms regardless of accents', () => {
  assert.equal(normalizeSearchText('Bogotá · Votación'), 'bogota · votacion');
  const votingHits = searchSuperapp('votacion');
  assert.ok(votingHits.some((h) => h.id === 'srv:srv-puesto-votacion'));
  const bogotaHits = searchSuperapp('bogota');
  assert.ok(bogotaHits.some((h) => h.kind === 'localidad'));
  const congresoHits = searchSuperapp('cuentas claras');
  assert.ok(congresoHits.some((h) => h.kind === 'proyecto'));
});

test('lookupPollingStation validates Colombian cédula length and returns deterministic station', () => {
  const invalid = lookupPollingStation('123');
  assert.equal(invalid.ok, false);

  const valid = lookupPollingStation('1.020.456.789', 'Chapinero', 'Bogotá');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.station.documentLast4, '6789');
    assert.equal(valid.station.municipality, 'Bogotá');
    assert.ok(valid.station.tableNumber >= 1 && valid.station.tableNumber <= 42);
  }
});

test('checkJuradoStatus validates input and returns structured result', () => {
  const bad = checkJuradoStatus('ab');
  assert.equal(bad.ok, false);
  const good = checkJuradoStatus('10203040');
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.designated, true);
    assert.equal(good.documentLast4, '3040');
  }
});

test('territory indicators and recommended services resolve cleanly', () => {
  assert.equal(resolveTerritoryKeyForCity('Bogotá'), 'bogota');
  assert.equal(resolveTerritoryKeyForCity('Medellín'), 'medellin');
  assert.equal(resolveTerritoryKeyForCity('Ciudad desconocida'), 'nacional');
  const bogota = getTerritoryIndicators('bogota');
  assert.equal(bogota.scope, 'Territorial');
  assert.ok(bogota.censoHabilitado > 5_000_000);

  const rec = getRecommendedServices('Bogotá', ['srv-puesto-votacion']);
  assert.equal(rec.length, 4);
  assert.ok(rec.every((r) => r.id !== 'srv-puesto-votacion'));
});

test('mergeSuperappNotifications combines reminders, weather alerts, and tracks unread count', () => {
  const merged = mergeSuperappNotifications({
    baseNotifications: BASE_SUPERAPP_NOTIFICATIONS,
    reminderEventIds: ['evt-elecciones-territoriales-2027'],
    weatherAlerts: [
      {
        id: 'w1',
        title: 'Lluvia moderada en Chapinero',
        description: 'Precipitación activa',
        type: 'lluvia',
        severity: 'watch',
        category: 'official_alert',
        locality: 'Chapinero',
        source: 'IDIGER',
        latitude: 4.65,
        longitude: -74.06,
        radiusMeters: 5000,
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 3600_000).toISOString(),
        active: true,
        disclaimer: 'Referencia',
      },
    ],
    sosAlerts: [],
    readIds: ['notif-censo-2027'],
  });

  assert.ok(merged.some((n) => n.id === 'weather-notif-w1'));
  assert.ok(merged.some((n) => n.id === 'reminder-evt-elecciones-territoriales-2027'));
  const unread = countUnreadNotifications(merged);
  assert.equal(unread, 3);
});
