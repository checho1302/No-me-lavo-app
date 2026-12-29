import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateOilCardSummary,
  evaluateTaxesCardSummary,
  evaluateTiresCardSummary,
  hashOwnerDocumentDigest,
  maskOwnerDocumentNumber,
  validateTroppaAddVehicleForm,
  type TroppaAddVehicleFormValues,
} from './troppaVehicleFormLogic.ts';
import { createVehicleByPlate } from './garageLogic.ts';

function makeValidValues(overrides: Partial<TroppaAddVehicleFormValues> = {}): TroppaAddVehicleFormValues {
  return {
    mobilityTab: 'carro_moto',
    plate: 'BDQ25I',
    categoryId: 'motocicleta',
    modelYear: '2024',
    brand: 'Yamaha',
    line: 'MT-03',
    city: 'bogota',
    docType: 'CC',
    docNumber: '1020304050',
    acceptedHabeasData: true,
    confirmedOwnership: true,
    ...overrides,
  };
}

test('maskOwnerDocumentNumber hides all characters except last 3', () => {
  assert.equal(maskOwnerDocumentNumber('1020304050'), '*******050');
  assert.equal(maskOwnerDocumentNumber('123'), '***');
  assert.equal(maskOwnerDocumentNumber(''), '');
});

test('hashOwnerDocumentDigest produces deterministic non-plaintext digest', () => {
  const digestA = hashOwnerDocumentDigest('CC', '1020304050');
  const digestB = hashOwnerDocumentDigest('CC', '1020304050');
  const digestC = hashOwnerDocumentDigest('CE', '1020304050');
  assert.equal(digestA, digestB);
  assert.notEqual(digestA, digestC);
  assert.ok(digestA.startsWith('h1581_'));
  assert.ok(!digestA.includes('1020304050'));
});

test('validateTroppaAddVehicleForm requires both Habeas Data and ownership consents', () => {
  const missingHabeas = validateTroppaAddVehicleForm(
    makeValidValues({ acceptedHabeasData: false }),
    []
  );
  assert.equal(missingHabeas.valid, false);
  assert.match(missingHabeas.error ?? '', /Ley 1581/i);

  const missingOwner = validateTroppaAddVehicleForm(
    makeValidValues({ confirmedOwnership: false }),
    []
  );
  assert.equal(missingOwner.valid, false);
  assert.match(missingOwner.error ?? '', /propietario/i);
});

test('validateTroppaAddVehicleForm blocks brand-only or year-as-line registrations and accepts exact Colombian specs', () => {
  const brandOnly = validateTroppaAddVehicleForm(makeValidValues({ line: '' }), []);
  assert.equal(brandOnly.valid, false);
  assert.match(brandOnly.error ?? '', /línea|referencia comercial/i);

  const yearAsLine = validateTroppaAddVehicleForm(makeValidValues({ line: '2025' }), []);
  assert.equal(yearAsLine.valid, false);
  assert.match(yearAsLine.error ?? '', /año del modelo|línea comercial/i);

  const mt03 = validateTroppaAddVehicleForm(
    makeValidValues({
      categoryId: 'motocicleta',
      brand: 'Yamaha',
      line: 'MT-03',
      modelYear: '2025',
      displacementCc: '321',
      color: 'Negro',
    }),
    []
  );
  assert.equal(mt03.valid, true);
  assert.equal(mt03.resolvedVehicleType, 'moto');

  const corolla = validateTroppaAddVehicleForm(
    makeValidValues({
      plate: 'KLM456',
      categoryId: 'automovil',
      brand: 'Toyota',
      line: 'Corolla',
      modelYear: '2024',
      version: 'XEI',
      color: 'Blanco',
    }),
    []
  );
  assert.equal(corolla.valid, true);
  assert.equal(corolla.resolvedVehicleType, 'carro');
});

test('validateTroppaAddVehicleForm validates plates, duplicates, and micromobility tabs', () => {
  const okMoto = validateTroppaAddVehicleForm(makeValidValues(), []);
  assert.equal(okMoto.valid, true);
  assert.equal(okMoto.normalizedPlate, 'BDQ25I');
  assert.equal(okMoto.resolvedVehicleType, 'moto');

  const dup = validateTroppaAddVehicleForm(makeValidValues(), ['BDQ25I']);
  assert.equal(dup.valid, false);
  assert.match(dup.error ?? '', /ya está registrada/i);

  const okBike = validateTroppaAddVehicleForm(
    makeValidValues({ mobilityTab: 'bicicleta', plate: 'GW901' }),
    []
  );
  assert.equal(okBike.valid, true);
  assert.equal(okBike.normalizedPlate, 'GW901');
});

test('evaluateOilCardSummary, evaluateTiresCardSummary, and evaluateTaxesCardSummary return empty and active states', () => {
  assert.equal(evaluateOilCardSummary(null).subtitle, 'Sin datos.');
  assert.equal(evaluateTiresCardSummary(null).subtitle, 'Sin configurar.');
  assert.equal(evaluateTaxesCardSummary(null).subtitle, 'Sin datos.');

  const veh = createVehicleByPlate({
    plate: 'BDQ25I',
    type: 'moto',
    city: 'bogota',
  });
  veh.profile.odometer.currentKm = 12200;
  veh.profile.oilReminder = {
    intervalKm: 3000,
    lastChangeKm: 12000,
    lastChangeDate: '2026-07-01',
  };
  veh.meta.maintenanceReminders.push({
    id: 'tire-1',
    title: 'Revisión y cambio de llantas',
    category: 'llantas',
    dueDate: '2027-02-15',
    dueKm: null,
  });
  veh.meta.taxes.status = 'paid';
  veh.meta.taxes.year = 2026;

  const refDate = new Date(2026, 6, 15); // 2026-07-15
  const oil = evaluateOilCardSummary(veh);
  assert.equal(oil.unconfigured, false);
  assert.equal(oil.tone, 'lime');
  assert.match(oil.subtitle, /Al día/);

  const tires = evaluateTiresCardSummary(veh, refDate);
  assert.equal(tires.unconfigured, false);
  assert.equal(tires.tone, 'lime');
  assert.match(tires.subtitle, /Vigente · 215 días\./);

  const taxes = evaluateTaxesCardSummary(veh, refDate);
  assert.equal(taxes.unconfigured, false);
  assert.equal(taxes.tone, 'lime');
  assert.match(taxes.subtitle, /Al día/);
});
