import test from 'node:test';
import assert from 'node:assert/strict';
import { getSosCategoryMeta, normalizePlate, validateSosAlertInput } from './sosLogic';

test('normalizePlate strips symbols and uppercases Colombian motorcycle plates', () => {
  assert.equal(normalizePlate('abc-12d'), 'ABC12D');
  assert.equal(normalizePlate('  xyz 98f  '), 'XYZ98F');
  assert.equal(normalizePlate('ab1234567890'), 'AB123456');
  assert.equal(normalizePlate(null), '');
});

test('validateSosAlertInput validates accident help requests cleanly', () => {
  assert.equal(
    validateSosAlertInput({
      type: 'accidente',
      locality: 'Chapinero',
      description: 'Caída en piso húmedo sobre la Carrera 7 con Calle 53, necesito apoyo.',
    }).valid,
    true
  );

  assert.equal(
    validateSosAlertInput({
      type: 'accidente',
      locality: 'Chapinero',
      description: 'ayuda',
    }).valid,
    false
  );

  assert.equal(
    validateSosAlertInput({
      type: 'invalido',
      locality: 'Chapinero',
      description: 'Emergencia en carretera norte',
    }).valid,
    false
  );
});

test('validateSosAlertInput requires valid motorcycle model and plate for stolen bike alerts', () => {
  assert.equal(
    validateSosAlertInput({
      type: 'moto_robada',
      locality: 'Kennedy',
      description: 'Se la llevaron hace 10 minutos cerca al parqueadero.',
      motorcycleModel: 'Yamaha MT-07 Negra',
      plate: 'xyz-98f',
    }).valid,
    true
  );

  assert.equal(
    validateSosAlertInput({
      type: 'moto_robada',
      locality: 'Kennedy',
      description: 'Se la llevaron hace 10 minutos cerca al parqueadero.',
      motorcycleModel: 'Yamaha MT-07 Negra',
      plate: '12',
    }).valid,
    false
  );

  assert.equal(
    validateSosAlertInput({
      type: 'moto_robada',
      locality: 'Kennedy',
      description: 'Se la llevaron hace 10 minutos cerca al parqueadero.',
      motorcycleModel: '',
      plate: 'ABC12D',
    }).valid,
    false
  );
});

test('getSosCategoryMeta returns Spanish labels for all SOS types', () => {
  assert.equal(getSosCategoryMeta('accidente').shortLabel, 'Accidente');
  assert.equal(getSosCategoryMeta('moto_robada').shortLabel, 'Moto robada');
  assert.equal(getSosCategoryMeta('varada').shortLabel, 'Varada');
  assert.equal(getSosCategoryMeta('emergencia_medica').shortLabel, 'Médica');
});
