import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARIMAGES_REFERENCE_BENCHMARK_VEHICLES,
  COLOMBIAN_MOTORCYCLE_COVERAGE_BENCHMARK,
  mapRuntColorToCarImagesColor,
  normalizeCarImagesMake,
  normalizeVehicleForCarImages,
  sanitizeCarImagesPersistedRef,
  sanitizeVehicle3DPersistedRef,
} from './carImagesNormalization.ts';

test('normalizes official provider example BMW 3 Series 2022 with exact SDK attributes', () => {
  const result = normalizeVehicleForCarImages({
    vehicleType: 'carro',
    brand: 'BMW',
    line: '3 Series',
    year: '2022',
    color: 'Gris Mineral',
  });

  assert.equal(result.eligible, true);
  assert.ok(result.query);
  assert.equal(result.query.make, 'BMW');
  assert.equal(result.query.model, '3 Series');
  assert.equal(result.query.year, '2022');
  assert.equal(result.query.type, 'any');
  assert.equal(result.query.view, 'side');
  assert.equal(result.query.color, 'grey');
  assert.equal(result.sdkAttributes?.['data-ci-make'], 'BMW');
  assert.equal(result.sdkAttributes?.['data-ci-model'], '3 Series');
  assert.equal(result.sdkAttributes?.['data-ci-year'], '2022');
  assert.equal(result.sdkAttributes?.['data-ci-type'], 'any');
  assert.equal(result.sdkAttributes?.['data-ci-view'], 'side');
  assert.equal(result.sdkAttributes?.['data-ci-color'], 'grey');
  assert.equal(result.sdkAttributes?.['data-ci-format'], 'webp');
});

test('normalizes all reference cars and all 10 Colombian motorcycles accurately without confusion', () => {
  for (const spec of [
    ...CARIMAGES_REFERENCE_BENCHMARK_VEHICLES,
    ...COLOMBIAN_MOTORCYCLE_COVERAGE_BENCHMARK,
  ]) {
    const res = normalizeVehicleForCarImages(spec.input);
    assert.equal(res.eligible, true, `Expected ${spec.label} to be eligible`);
    assert.equal(res.query?.make, spec.expectedMake, `Make mismatch for ${spec.label}`);
    assert.equal(res.query?.model, spec.expectedModel, `Model mismatch for ${spec.label}`);
    assert.equal(res.query?.year, spec.expectedYear, `Year mismatch for ${spec.label}`);
    assert.equal(res.query?.type, 'any', `Type must be 'any' for ${spec.label}`);
    assert.equal(res.query?.isMotorcycle, spec.isMotorcycle, `Moto flag mismatch for ${spec.label}`);
    if (spec.isMotorcycle) {
      // Motorcycles ignore color in CarImages API — do not force an unsupported color attribute
      assert.equal(res.sdkAttributes?.['data-ci-color'], undefined);
    }
  }
});

test('blocks brand-only or year-only queries so generic brand models are never fetched', () => {
  const brandOnly = normalizeVehicleForCarImages({
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: '',
    model: '',
    year: '2023',
  });
  assert.equal(brandOnly.eligible, false);
  assert.equal(brandOnly.reason, 'missing_model');
  assert.equal(brandOnly.sdkAttributes, null);

  const yearAsModel = normalizeVehicleForCarImages({
    vehicleType: 'carro',
    brand: 'Renault',
    line: '2022',
    model: '2022',
    year: '2022',
  });
  assert.equal(yearAsModel.eligible, false);
  assert.equal(yearAsModel.reason, 'missing_model');

  const brandEcho = normalizeVehicleForCarImages({
    vehicleType: 'moto',
    brand: 'YAMAHA',
    line: 'YAMAHA',
    year: '2022',
  });
  assert.equal(brandEcho.eligible, false);
});

test('separates Yamaha MT-03 from MT-07 and keeps distinct render keys', () => {
  const mt03 = normalizeVehicleForCarImages({
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'MT 03',
    year: '2023',
  });
  const mt07 = normalizeVehicleForCarImages({
    vehicleType: 'moto',
    brand: 'Yamaha',
    line: 'MT-07',
    year: '2023',
  });

  assert.equal(mt03.query?.model, 'MT-03');
  assert.equal(mt07.query?.model, 'MT-07');
  assert.notEqual(mt03.renderKey, mt07.renderKey);
});

test('maps Colombian Spanish colors accurately and omits unsupported hues', () => {
  assert.equal(mapRuntColorToCarImagesColor('Blanco Perla'), 'white');
  assert.equal(mapRuntColorToCarImagesColor('Negro Nebulosa'), 'black');
  assert.equal(mapRuntColorToCarImagesColor('Plata Brillante'), 'silver');
  assert.equal(mapRuntColorToCarImagesColor('Gris Máquina'), 'grey');
  assert.equal(mapRuntColorToCarImagesColor('Azul Cobalto'), 'blue');
  assert.equal(mapRuntColorToCarImagesColor('Vinotinto Metalizado'), 'red');
  assert.equal(mapRuntColorToCarImagesColor('Verde Lima'), undefined);
  assert.equal(mapRuntColorToCarImagesColor('Amarillo Taxi'), undefined);
});

test('canonicalizes Colombian RUNT distributor brand names', () => {
  assert.equal(normalizeCarImagesMake('RENAULT-SOFASA'), 'Renault');
  assert.equal(normalizeCarImagesMake('INCOLMOTOS YAMAHA'), 'Yamaha');
  assert.equal(normalizeCarImagesMake('AUTECO BAJAJ'), 'Bajaj');
  assert.equal(normalizeCarImagesMake('BMW MOTORRAD'), 'BMW');
  assert.equal(normalizeCarImagesMake('MERCEDES BENZ'), 'Mercedes-Benz');
});

test('sanitizes persisted CarImages 2D and 3D references safely', () => {
  const ref2d = sanitizeCarImagesPersistedRef({
    provider: 'carimages_api',
    make: 'BMW',
    model: '3 Series',
    year: '2022',
    type: 'any',
    view: 'side',
    color: 'grey',
    width: 800,
    format: 'webp',
    renderKey: 'ci_v1|bmw|3_series|2022|any|side|grey|800|webp',
    verifiedFound: true,
    verifiedAt: '2026-12-29T00:00:00.000Z',
    storagePath: '../etc/passwd', // traversal must be dropped
  });
  assert.ok(ref2d);
  assert.equal(ref2d.make, 'BMW');
  assert.equal(ref2d.storagePath, undefined);

  const ref3d = sanitizeVehicle3DPersistedRef({
    provider: 'carimages_api_3d',
    make: 'BMW',
    model: '3 Series',
    year: '2022',
    available: true,
    checkedAt: '2026-12-29T00:00:00.000Z',
    defaultView: '3-4',
  });
  assert.ok(ref3d);
  assert.equal(ref3d.available, true);
  assert.equal(ref3d.defaultView, '3-4');
});

test('extracts full 11-attribute vehicle identity and blocks Mazda CX-30 confusion with CX-5, Mazda 3, or wrong generation', async () => {
  const { extractVehicleIdentityProfile, areVehicleIdentitiesCompatible } = await import(
    './carImagesNormalization.ts'
  );

  const cx30Expected = extractVehicleIdentityProfile({
    vehicleType: 'carro',
    vehicleClassLabel: 'Camioneta / SUV',
    brand: 'MAZDA',
    line: 'CX-30 GRAND TOURING 2.0 SKYACTIV-G',
    year: '2024',
    generation: '1st Gen (DM)',
    version: 'Grand Touring',
    trimLevel: 'Grand Touring',
    bodywork: 'SUV',
    color: 'Rojo Alma Cristal',
    displacementCc: '1998',
    engineSpec: '2.0 Skyactiv-G',
  });

  assert.equal(cx30Expected.brand, 'Mazda');
  assert.equal(cx30Expected.line, 'CX-30');
  assert.equal(cx30Expected.year, '2024');
  assert.equal(cx30Expected.generation, '1st Gen (DM)');
  assert.equal(cx30Expected.trimLevel, 'Grand Touring');
  assert.equal(cx30Expected.mappedStandardColor, 'red');
  assert.equal(cx30Expected.displacementCc, 1998);

  const exactMatch = areVehicleIdentitiesCompatible(cx30Expected, {
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    year: '2024',
    generation: '1st Gen (DM)',
    version: 'Grand Touring',
    trimLevel: 'Grand Touring',
    bodywork: 'SUV',
    color: 'red',
    engineSpec: '2.0 Skyactiv-G',
  });
  assert.equal(exactMatch.compatible, true);
  assert.equal(exactMatch.exactVersionConfirmed, true);
  assert.equal(exactMatch.requiresUserConfirmation, false);

  // MUST reject Mazda CX-5
  const vsCx5 = areVehicleIdentitiesCompatible(cx30Expected, {
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-5',
    year: '2024',
    color: 'red',
  });
  assert.equal(vsCx5.compatible, false);
  assert.equal(vsCx5.lineMatch, false);

  // MUST reject Mazda 3
  const vsMazda3 = areVehicleIdentitiesCompatible(cx30Expected, {
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'Mazda 3',
    year: '2024',
    color: 'red',
  });
  assert.equal(vsMazda3.compatible, false);
  assert.equal(vsMazda3.lineMatch, false);

  // MUST reject wrong generation
  const vsWrongGen = areVehicleIdentitiesCompatible(cx30Expected, {
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    year: '2024',
    generation: '2nd Gen',
    color: 'red',
  });
  assert.equal(vsWrongGen.compatible, false);
  assert.equal(vsWrongGen.generationMatch, false);
});

test('blocks Bajaj Pulsar NS 200 confusion with Pulsar NS 160, RS 200, or generic motorcycle', async () => {
  const { extractVehicleIdentityProfile, areVehicleIdentitiesCompatible } = await import(
    './carImagesNormalization.ts'
  );

  const ns200Expected = extractVehicleIdentityProfile({
    vehicleType: 'moto',
    vehicleClassLabel: 'Motocicleta',
    brand: 'AUTECO BAJAJ',
    line: 'PULSAR NS 200 FI ABS',
    year: '2024',
    color: 'Gris Grafito',
    displacementCc: '199',
    bodywork: 'Naked',
  });

  assert.equal(ns200Expected.brand, 'Bajaj');
  assert.equal(ns200Expected.line, 'Pulsar NS 200');
  assert.equal(ns200Expected.displacementCc, 199);

  // MUST reject Pulsar NS 160
  const vsNs160 = areVehicleIdentitiesCompatible(ns200Expected, {
    vehicleType: 'moto',
    brand: 'Bajaj',
    line: 'Pulsar NS 160',
    year: '2024',
    displacementCc: '160',
  });
  assert.equal(vsNs160.compatible, false);
  assert.equal(vsNs160.lineMatch, false);
  assert.equal(vsNs160.displacementMatch, false);

  // MUST reject Pulsar RS 200
  const vsRs200 = areVehicleIdentitiesCompatible(ns200Expected, {
    vehicleType: 'moto',
    brand: 'Bajaj',
    line: 'Pulsar RS 200',
    year: '2024',
    displacementCc: '200',
  });
  assert.equal(vsRs200.compatible, false);
  assert.equal(vsRs200.lineMatch, false);

  // MUST reject generic motorcycle without line
  const vsGenericMoto = areVehicleIdentitiesCompatible(ns200Expected, {
    vehicleType: 'moto',
    brand: 'Bajaj',
    line: 'Motocicleta',
    year: '2024',
  });
  assert.equal(vsGenericMoto.compatible, false);

  // CarImages moto limitation: exact NS 200 match without color confirmation requests user confirmation
  const carImagesMotoMatch = areVehicleIdentitiesCompatible(
    ns200Expected,
    {
      vehicleType: 'moto',
      brand: 'Bajaj',
      line: 'Pulsar NS 200',
      year: '2024',
      displacementCc: '200',
    },
    { providerIgnoresMotoColor: true }
  );
  assert.equal(carImagesMotoMatch.compatible, true);
  assert.equal(carImagesMotoMatch.colorMatch, 'unverified');
  assert.equal(carImagesMotoMatch.requiresUserConfirmation, true);
});

