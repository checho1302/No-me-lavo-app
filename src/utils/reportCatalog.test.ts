import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ALLOWED_REPORT_TYPES,
  QUICK_REPORT_CATEGORIES,
  buildQuickReportDescription,
  formatRelativeTimeEs,
  getReportCategoryConfig,
  getReportTypeLabel,
  resolveReportVisualCategory,
} from './reportCatalog';
import { validateCitizenReportInput } from './weatherLogic';

test('QUICK_REPORT_CATEGORIES exposes all 14 intuitive categories with subtypes', () => {
  assert.equal(QUICK_REPORT_CATEGORIES.length, 14);
  const ids = new Set(QUICK_REPORT_CATEGORIES.map((c) => c.id));
  for (const expected of [
    'trafico',
    'policia',
    'accidente',
    'alerta_seguridad',
    'peligro',
    'carril_bloqueado',
    'cierre',
    'error_mapa',
    'animal',
    'mal_tiempo',
    'combustible',
    'asistencia_ruta',
    'lugar',
    'depuracion',
  ] as const) {
    assert.ok(ids.has(expected), `Missing category ${expected}`);
    assert.ok(ALL_ALLOWED_REPORT_TYPES.includes(expected));
  }
  for (const cat of QUICK_REPORT_CATEGORIES) {
    assert.ok(cat.subtypes.length >= 2, `Category ${cat.id} should have at least 2 quick subtypes`);
  }
});

test('buildQuickReportDescription produces valid descriptions for 1-tap reports without manual typing', () => {
  const autoDesc = buildQuickReportDescription({
    categoryId: 'trafico',
    subtypeLabel: 'Pesado',
    locality: 'Chapinero',
  });
  assert.equal(autoDesc, 'Tráfico: Pesado reportado en Chapinero.');
  assert.equal(
    validateCitizenReportInput({
      type: 'trafico',
      description: autoDesc,
      locality: 'Chapinero',
    }).valid,
    true
  );

  const customDesc = buildQuickReportDescription({
    categoryId: 'peligro',
    subtypeLabel: 'Hueco en la vía',
    locality: 'Usaquén',
    customNote: 'Hueco grande en la Autopista Norte con 127',
  });
  assert.equal(customDesc, 'Hueco grande en la Autopista Norte con 127');

  const shortNote = buildQuickReportDescription({
    categoryId: 'policia',
    subtypeLabel: 'Retén',
    locality: 'Suba',
    customNote: 'Av 68',
  });
  assert.ok(shortNote.includes('Av 68') && shortNote.length >= 6);
});

test('resolveReportVisualCategory and getReportTypeLabel handle legacy weather reports cleanly', () => {
  assert.equal(resolveReportVisualCategory('lluvia_fuerte'), 'mal_tiempo');
  assert.equal(resolveReportVisualCategory('granizo'), 'mal_tiempo');
  assert.equal(resolveReportVisualCategory('policia'), 'policia');

  assert.equal(getReportCategoryConfig('encharcamiento').id, 'mal_tiempo');
  assert.equal(getReportTypeLabel('lluvia_fuerte'), 'Lluvia fuerte');
  assert.equal(getReportTypeLabel('trafico', 'Pesado'), 'Tráfico · Pesado');
});

test('formatRelativeTimeEs formats minutes, hours, and days cleanly', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(formatRelativeTimeEs('2026-12-01T11:59:45Z', now), 'Ahora');
  assert.equal(formatRelativeTimeEs('2026-12-01T11:45:00Z', now), 'Hace 15 min');
  assert.equal(formatRelativeTimeEs('2026-12-01T09:00:00Z', now), 'Hace 3 h');
  assert.equal(formatRelativeTimeEs('2026-11-29T12:00:00Z', now), 'Hace 2 d');
});
