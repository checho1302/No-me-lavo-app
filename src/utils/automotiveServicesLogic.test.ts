import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTOMOTIVE_CATEGORIES,
  INSURER_ROADSIDE_LINES_CO,
  OFFICIAL_EMERGENCY_NUMBERS_CO,
  ROAD_EMERGENCY_GUIDES_CO,
  buildGoogleMapsDirectionsUrl,
  buildWazeNavigationUrl,
  filterAndSortAutomotivePlaces,
  formatDistanceLabelEs,
  formatPriceLevelEs,
  haversineKm,
  normalizeGooglePlaceNew,
  normalizeOsmOverpassElement,
  sanitizeExternalHttpUrl,
  sanitizePhoneForTelHref,
  type AutomotiveFilterState,
  type AutomotivePlace,
} from './automotiveServicesLogic';

test('catalog includes all 14 requested automotive service categories', () => {
  const expectedIds = [
    'taller_mecanico',
    'montallantas',
    'lavadero',
    'combustible',
    'carga_electrica',
    'parqueadero',
    'cda',
    'peritaje',
    'concesionario',
    'repuestos',
    'grua',
    'asistencia_vial',
    'taller_especializado',
    'cambio_aceite',
  ];
  const actualIds = AUTOMOTIVE_CATEGORIES.map((c) => c.id);
  assert.equal(actualIds.length, 14);
  for (const id of expectedIds) {
    assert.ok(actualIds.includes(id as (typeof actualIds)[number]), `Missing category ${id}`);
  }
});

test('haversineKm and formatDistanceLabelEs compute accurate Colombian distances', () => {
  const chapinero = { lat: 4.6486, lng: -74.0628 };
  const usaquen = { lat: 4.7045, lng: -74.0315 };
  const dist = haversineKm(chapinero, usaquen);
  assert.ok(dist > 6.5 && dist < 8.0, `Expected ~7.1km, got ${dist}`);
  assert.equal(formatDistanceLabelEs(0.45), '450 m');
  assert.equal(formatDistanceLabelEs(3.25), '3,3 km');
});

test('sanitizeExternalHttpUrl blocks javascript and data URIs while allowing https', () => {
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<h1>x</h1>'), null);
  assert.equal(
    sanitizeExternalHttpUrl('https://maps.google.com/?cid=12345'),
    'https://maps.google.com/?cid=12345'
  );
  assert.equal(
    sanitizeExternalHttpUrl('//maps.google.com/maps/contrib/123'),
    'https://maps.google.com/maps/contrib/123'
  );
});

test('sanitizePhoneForTelHref formats valid numbers and rejects malformed strings', () => {
  assert.equal(sanitizePhoneForTelHref('+57 601 234 5678'), 'tel:+576012345678');
  assert.equal(sanitizePhoneForTelHref('#767'), 'tel:%23767');
  assert.equal(sanitizePhoneForTelHref('abc'), null);
});

test('normalizeGooglePlaceNew maps real Places API (New) payload without fabricating missing fields', () => {
  const origin = { lat: 4.6486, lng: -74.0628 };
  const normalized = normalizeGooglePlaceNew(
    {
      id: 'ChIJTestPlace12345',
      displayName: { text: 'Serviteca Calle 63' },
      location: { latitude: 4.651, longitude: -74.065 },
      formattedAddress: 'Cl. 63 #15-20, Bogotá',
      nationalPhoneNumber: '601 555 0100',
      rating: 4.6,
      userRatingCount: 128,
      priceLevel: 'PRICE_LEVEL_MODERATE',
      primaryType: 'tire_shop',
      types: ['tire_shop', 'car_repair'],
      currentOpeningHours: {
        openNow: true,
        weekdayDescriptions: ['lunes: 8:00–18:00'],
      },
      photos: [
        {
          name: 'places/ChIJTestPlace12345/photos/AUacShh3_ValidPhotoToken123',
          widthPx: 1200,
          heightPx: 800,
          authorAttributions: [
            { displayName: 'Usuario Maps', uri: '//maps.google.com/maps/contrib/999' },
          ],
        },
        {
          // Invalid traversal photo name must be rejected
          name: 'places/../secret/photos/bad',
        },
      ],
    },
    origin,
    'all'
  );

  assert.ok(normalized);
  assert.equal(normalized.category, 'montallantas');
  assert.equal(normalized.rating, 4.6);
  assert.equal(normalized.userRatingCount, 128);
  assert.equal(normalized.priceLevel, 'PRICE_LEVEL_MODERATE');
  assert.equal(formatPriceLevelEs(normalized.priceLevel), '$$ · Moderado');
  assert.equal(normalized.openNow, true);
  assert.equal(normalized.photos.length, 1);
  assert.equal(normalized.photos[0].authorAttributions[0].uri, 'https://maps.google.com/maps/contrib/999');
});

test('normalizeOsmOverpassElement preserves real tags and leaves ratings/prices strictly null', () => {
  const origin = { lat: 4.6486, lng: -74.0628 };
  const place = normalizeOsmOverpassElement(
    {
      type: 'node',
      id: 987654,
      lat: 4.65,
      lon: -74.062,
      tags: {
        name: 'Terpel Chapinero',
        amenity: 'fuel',
        'addr:street': 'Carrera 7',
        'addr:housenumber': '60-12',
        opening_hours: '24/7',
        'fuel:gasoline': 'yes',
      },
    },
    origin,
    'combustible'
  );

  assert.ok(place);
  assert.equal(place.provider, 'openstreetmap');
  assert.equal(place.category, 'combustible');
  assert.equal(place.rating, null);
  assert.equal(place.userRatingCount, null);
  assert.equal(place.priceLevel, null);
  assert.equal(place.openNow, true);
  assert.ok(place.formattedAddress?.includes('Carrera 7'));
  assert.ok(place.services.includes('Gasolina'));
});

test('filterAndSortAutomotivePlaces filters by category, distance, openNow, rating, price, and query', () => {
  const samplePlaces: AutomotivePlace[] = [
    {
      id: 'p1',
      name: 'Taller Automotriz Norte',
      category: 'taller_mecanico',
      provider: 'google_places',
      providerLabel: 'Google Maps Places',
      latitude: 4.65,
      longitude: -74.06,
      distanceKm: 1.2,
      formattedAddress: 'Cra 15 #80-10',
      phone: '601 111 2222',
      internationalPhone: null,
      websiteUri: null,
      googleMapsUri: null,
      directionsUri: null,
      rating: 4.7,
      userRatingCount: 95,
      priceLevel: 'PRICE_LEVEL_MODERATE',
      openNow: true,
      weekdayDescriptions: [],
      rawOpeningHours: null,
      businessStatus: 'OPERATIONAL',
      services: ['Frenos', 'Taller mecánico'],
      photos: [],
    },
    {
      id: 'p2',
      name: 'Lavadero Express',
      category: 'lavadero',
      provider: 'google_places',
      providerLabel: 'Google Maps Places',
      latitude: 4.70,
      longitude: -74.05,
      distanceKm: 6.5,
      formattedAddress: 'Calle 127 #20-10',
      phone: null,
      internationalPhone: null,
      websiteUri: null,
      googleMapsUri: null,
      directionsUri: null,
      rating: 3.8,
      userRatingCount: 15,
      priceLevel: 'PRICE_LEVEL_INEXPENSIVE',
      openNow: false,
      weekdayDescriptions: [],
      rawOpeningHours: null,
      businessStatus: 'OPERATIONAL',
      services: ['Lavadero de vehículos'],
      photos: [],
    },
  ];

  const baseFilters: AutomotiveFilterState = {
    category: 'all',
    query: '',
    radiusKm: 10,
    openNowOnly: false,
    minRating: 0,
    priceLevel: 'all',
    sortBy: 'distance',
  };

  assert.equal(filterAndSortAutomotivePlaces(samplePlaces, baseFilters).length, 2);
  assert.equal(
    filterAndSortAutomotivePlaces(samplePlaces, { ...baseFilters, openNowOnly: true }).length,
    1
  );
  assert.equal(
    filterAndSortAutomotivePlaces(samplePlaces, { ...baseFilters, minRating: 4.5 })[0].id,
    'p1'
  );
  assert.equal(
    filterAndSortAutomotivePlaces(samplePlaces, { ...baseFilters, radiusKm: 5 }).length,
    1
  );
  assert.equal(
    filterAndSortAutomotivePlaces(samplePlaces, { ...baseFilters, query: 'frenos' })[0].id,
    'p1'
  );
  assert.equal(
    filterAndSortAutomotivePlaces(samplePlaces, {
      ...baseFilters,
      priceLevel: 'PRICE_LEVEL_INEXPENSIVE',
    })[0].id,
    'p2'
  );
});

test('navigation URLs and Colombian emergency directory are valid and complete', () => {
  const gUrl = buildGoogleMapsDirectionsUrl({
    latitude: 4.651,
    longitude: -74.065,
    id: 'ChIJTestPlace12345',
  });
  assert.ok(gUrl.startsWith('https://www.google.com/maps/dir/'));
  assert.ok(gUrl.includes('destination_place_id=ChIJTestPlace12345'));

  const wUrl = buildWazeNavigationUrl({ latitude: 4.651, longitude: -74.065 });
  assert.ok(wUrl.startsWith('https://waze.com/ul'));

  assert.ok(OFFICIAL_EMERGENCY_NUMBERS_CO.some((n) => n.number === '123'));
  assert.ok(OFFICIAL_EMERGENCY_NUMBERS_CO.some((n) => n.number === '#767'));
  assert.ok(INSURER_ROADSIDE_LINES_CO.length >= 6);
  assert.ok(ROAD_EMERGENCY_GUIDES_CO.length >= 4);
});
