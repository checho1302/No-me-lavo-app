import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addCustomPassportPlace,
  applyGpsFixToRodada,
  createCommunityRide,
  createDefaultMotoPassportState,
  evaluateGpsCheckIns,
  evaluateRiderRank,
  finishRodadaSession,
  haversineDistanceMeters,
  parseMotoPassportState,
  startRodadaSession,
  toggleCommunityRideJoin,
} from './passportLogic';

test('haversineDistanceMeters accurately calculates proximity in Bogotá', () => {
  // Alto de Patios vs ~200m away
  const closeM = haversineDistanceMeters(4.6669, -74.0114, 4.6685, -74.0114);
  assert.ok(closeM > 150 && closeM < 210, `expected ~178m, got ${closeM}`);

  // Alto de Patios vs Villa de Leyva (~120km)
  const farM = haversineDistanceMeters(4.6669, -74.0114, 5.6339, -73.5236);
  assert.ok(farM > 110_000 && farM < 130_000, `expected ~120km, got ${farM}`);
});

test('evaluateGpsCheckIns automatically checks off destination inside radius and ignores poor accuracy', () => {
  const state = createDefaultMotoPassportState();

  // Far away in Chapinero (should not check in Alto de Patios)
  const farCheck = evaluateGpsCheckIns(state.places, 4.6486, -74.0628, 15, '2026-12-01T14:00:00.000Z');
  assert.equal(farCheck.newlyVisitedIds.length, 0);
  assert.ok(farCheck.nearestPending !== null);

  // Inside Alto de Patios radius (4.6669, -74.0114), but poor GPS accuracy (300m > 250m threshold)
  const noisyCheck = evaluateGpsCheckIns(state.places, 4.6669, -74.0114, 300, '2026-12-01T14:05:00.000Z');
  assert.equal(noisyCheck.newlyVisitedIds.length, 0);

  // Inside Alto de Patios radius with valid GPS accuracy (18m)
  const hitCheck = evaluateGpsCheckIns(state.places, 4.6675, -74.0118, 18, '2026-12-01T14:10:00.000Z');
  assert.deepEqual(hitCheck.newlyVisitedIds, ['place-patios']);
  const patios = hitCheck.updatedPlaces.find((p) => p.id === 'place-patios');
  assert.equal(patios?.visited, true);
  assert.equal(patios?.visitedByGps, true);
  assert.equal(patios?.visitCount, 1);
});

test('rodada GPS lifecycle tracks km, auto-checks off destinations, and archives history', () => {
  let state = createDefaultMotoPassportState();
  state = startRodadaSession(state, {
    title: 'Subida a Patios',
    targetPlaceId: 'place-patios',
    nowIso: '2026-12-01T13:00:00.000Z',
  });
  assert.equal(state.activeRodada?.active, true);
  assert.equal(state.activeRodada?.title, 'Subida a Patios');

  const fix1 = { lat: 4.6569, lng: -74.0114, accuracyM: 12, speedKmh: 38, timestampMs: 1_700_000_000_000 };
  const fix2 = { lat: 4.6669, lng: -74.0114, accuracyM: 10, speedKmh: 45, timestampMs: 1_700_000_090_000 }; // ~1.11km north -> right at Alto de Patios!

  const step = applyGpsFixToRodada(state, fix1, fix2, '2026-12-01T13:20:00.000Z');
  assert.ok(step.deltaKm > 1.0 && step.deltaKm < 1.25, `expected ~1.11 km, got ${step.deltaKm}`);
  assert.equal(step.newlyCheckedInPlaces.length, 1);
  assert.equal(step.newlyCheckedInPlaces[0].id, 'place-patios');
  assert.equal(step.nextState.activeRodada?.checkedInPlaceIds.includes('place-patios'), true);

  const finished = finishRodadaSession(step.nextState, {
    nowIso: '2026-12-01T13:30:00.000Z',
    vehicleLabel: 'Yamaha MT-03 · 321 cc',
  });
  assert.equal(finished.nextState.activeRodada, null);
  assert.equal(finished.completed?.durationMinutes, 30);
  assert.deepEqual(finished.completed?.visitedPlaceNames, ['Alto de Patios']);
  assert.equal(finished.nextState.rodadasHistory.length, 1);

  const rank = evaluateRiderRank(finished.nextState.places, finished.nextState.rodadasHistory);
  assert.equal(rank.visitedCount, 1);
  assert.equal(rank.level, 2);
  assert.equal(rank.title, 'Rutero Sabanero');
});

test('custom places, community rides, and state persistence roundtrip cleanly', () => {
  let state = createDefaultMotoPassportState();
  state = addCustomPassportPlace(state, {
    name: 'Mirador El Paraíso',
    region: 'Subachoque',
    category: 'mirador',
    difficulty: 'Media',
    latitude: 4.9281,
    longitude: -74.1732,
    altitudeM: 2800,
  });
  assert.equal(state.places[0].name, 'Mirador El Paraíso');
  assert.equal(state.places[0].isCustom, true);

  const firstRideId = state.communityRides[0].id;
  const initialCount = state.communityRides[0].ridersCount;
  state = toggleCommunityRideJoin(state, firstRideId);
  assert.equal(state.communityRides[0].joined, true);
  assert.equal(state.communityRides[0].ridersCount, initialCount + 1);

  state = createCommunityRide(state, {
    title: 'Rodada nocturna Sopó',
    dateLabel: 'Viernes',
    timeLabel: '7:30 p. m.',
    meetingPoint: 'Portal Norte',
    destinationName: 'Cabaña Alpina Sopó',
    difficulty: 'Suave',
  });
  assert.equal(state.communityRides[0].title, 'Rodada nocturna Sopó');
  assert.equal(state.communityRides[0].isUserCreated, true);

  const roundtripped = parseMotoPassportState(JSON.parse(JSON.stringify(state)));
  assert.equal(roundtripped.places[0].name, 'Mirador El Paraíso');
  assert.equal(roundtripped.communityRides[0].title, 'Rodada nocturna Sopó');
});
