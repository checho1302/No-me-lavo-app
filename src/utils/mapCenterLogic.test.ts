import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMapCenterDistanceMeters,
  getCenterToleranceMeters,
  isMapCenterAligned,
} from './mapCenterLogic';

test('computeMapCenterDistanceMeters returns 0 for identical coordinates and accurate meter distances', () => {
  const bogota = { lat: 4.635, lng: -74.085 };
  assert.equal(computeMapCenterDistanceMeters(bogota, bogota), 0);

  // ~1 km north (~0.009 deg)
  const north1km = { lat: 4.644, lng: -74.085 };
  const dist = computeMapCenterDistanceMeters(bogota, north1km);
  assert.ok(dist > 950 && dist < 1050, `Expected ~1000m, got ${dist}`);
});

test('getCenterToleranceMeters scales cleanly with zoom and clamps to at least 35m', () => {
  const z12 = getCenterToleranceMeters(4.635, 12);
  const z15 = getCenterToleranceMeters(4.635, 15);
  const z19 = getCenterToleranceMeters(4.635, 19);

  assert.ok(z12 > z15, 'Lower zoom should have a larger meter tolerance');
  assert.ok(z15 > z19, 'Mid zoom should have larger tolerance than street zoom');
  assert.equal(z19, 35, 'High zoom should clamp to minimum 35m tolerance');
});

test('isMapCenterAligned distinguishes centered vs panned-away map states', () => {
  const target = { lat: 4.635, lng: -74.085 };

  // Identical or tiny sub-pixel drift stays centered
  assert.equal(isMapCenterAligned(target, target, 12), true);
  assert.equal(isMapCenterAligned({ lat: 4.6352, lng: -74.0852 }, target, 15), true);

  // Panning ~500m away at zoom 15 marks map as off-center
  assert.equal(isMapCenterAligned({ lat: 4.64, lng: -74.085 }, target, 15), false);

  // Panning ~3km away at zoom 12 marks map as off-center
  assert.equal(isMapCenterAligned({ lat: 4.665, lng: -74.085 }, target, 12), false);

  // Panning back close to target re-aligns automatically
  assert.equal(isMapCenterAligned({ lat: 4.636, lng: -74.085 }, target, 12), true);
});
