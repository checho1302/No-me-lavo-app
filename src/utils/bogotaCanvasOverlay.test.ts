import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createViewportTransform,
  parseBogotaLocalitiesGeoJson,
  projectBogotaAreas,
} from './bogotaCanvasOverlay';
import {
  getMapDetailLevel,
  getReferenceMapBackgroundColor,
  getReferenceMapStyles,
  getReferenceMapTypeId,
} from './cleanMapStyles';

test('parseBogotaLocalitiesGeoJson excludes Sumapaz and dissolves shared internal edges', () => {
  const geo = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { LocNombre: 'Chapinero' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-74.08, 4.60],
              [-74.05, 4.60],
              [-74.05, 4.65],
              [-74.08, 4.65],
              [-74.08, 4.60],
            ],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { LocNombre: 'Usaquén' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-74.08, 4.65],
              [-74.05, 4.65],
              [-74.05, 4.70],
              [-74.08, 4.70],
              [-74.08, 4.65],
            ],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { locnombre: 'Sumapaz' },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-74.30, 4.00],
              [-74.10, 4.00],
              [-74.10, 4.30],
              [-74.30, 4.30],
              [-74.30, 4.00],
            ],
          ],
        },
      },
    ],
  };

  const parsed = parseBogotaLocalitiesGeoJson(geo);
  assert.ok(parsed);
  assert.equal(parsed.areas.length, 2);
  assert.deepEqual(
    parsed.areas.map((a) => a.name).sort(),
    ['CHAPINERO', 'USAQUÉN']
  );
  // Shared edge (-74.08,4.65)-(-74.05,4.65) is dissolved leaving 1 closed outer perimeter chain
  assert.equal(parsed.outline.length, 1);
  assert.equal(parsed.labels.length, 2);

  const projected = projectBogotaAreas(parsed);
  assert.equal(projected.rings.length, 2);
  assert.equal(projected.outline.length, 1);
  const tf = createViewportTransform(4.65, -74.065, { x: 400, y: 300 }, 12);
  assert.equal(tf.scale, 4096);
});

test('getReferenceMapStyles adapts palettes and street labels across light/dark and zoom levels', () => {
  assert.equal(getMapDetailLevel(12), 'city');
  assert.equal(getMapDetailLevel(14), 'street');

  assert.equal(getReferenceMapTypeId('dark', 12, false), 'roadmap');
  assert.equal(getReferenceMapTypeId('dark', 14, false), 'roadmap');
  assert.equal(getReferenceMapTypeId('dark', 12, true), 'roadmap');
  assert.equal(getReferenceMapTypeId('light', 12, false), 'roadmap');

  assert.equal(getReferenceMapBackgroundColor('light'), '#f3f3f1');
  assert.equal(getReferenceMapBackgroundColor('dark'), '#0a0c10');

  const cityLight = getReferenceMapStyles('light', 12);
  const streetDark = getReferenceMapStyles('dark', 15);

  const roadLabelCity = cityLight.find(
    (r) => r.featureType === 'road' && r.elementType === 'labels'
  );
  const roadLabelStreet = streetDark.find(
    (r) => r.featureType === 'road' && r.elementType === 'labels'
  );
  assert.deepEqual(roadLabelCity?.stylers, [{ visibility: 'off' }]);
  assert.deepEqual(roadLabelStreet?.stylers, [{ visibility: 'on' }]);
});
