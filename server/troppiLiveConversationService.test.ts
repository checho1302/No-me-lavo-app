import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTroppiLiveSystemInstruction,
  executeTroppiLiveTool,
  sanitizeLiveContextSnapshot,
  TROPPI_LIVE_FUNCTION_DECLARATIONS,
} from './troppiLiveConversationService.ts';
import { decodeBase64Pcm16ToFloat32 } from '../src/hooks/useTroppiLiveConversation.ts';
import { int16PcmToBase64 } from '../src/utils/troppiVoiceAudio.ts';

const SAMPLE_CONTEXT = sanitizeLiveContextSnapshot({
  activeVehicle: {
    id: 'veh-1',
    plate: 'abc123',
    vehicleType: 'carro',
    brand: 'Mazda',
    line: 'CX-30',
    year: '2022',
    cityCode: 'bogota',
    serviceType: 'particular',
    powertrain: 'hibrido',
    soatExpiryDate: '2027-03-15',
    soatDaysRemaining: 87,
    soatInsurer: 'Seguros SURA',
    rtmExpiryDate: null,
    finesCount: 0,
    finesTotalCop: 0,
    marketValueCop: 98_500_000,
    ownersCount: 1,
    accidentsCount: 0,
    legalAlertsCount: 0,
    hasActivePledge: false,
  },
  savedVehicles: [
    { id: 'veh-1', plate: 'ABC123', vehicleType: 'carro', brand: 'Mazda', line: 'CX-30', year: '2022' },
    { id: 'veh-2', plate: 'XYZ45E', vehicleType: 'moto', brand: 'Yamaha', line: 'MT-03', year: '2024' },
  ],
  driverDocs: {
    driverLicenseExpiryDate: '2030-05-01',
    driverLicenseCategory: 'B1',
    allRiskExpiryDate: '2027-04-01',
    allRiskInsurer: 'Bolívar',
  },
  locationLabel: 'Chapinero, Bogotá',
  weatherSummaryLine: 'Lluvia ligera esperada en 25 minutos',
  weatherTempLabel: '16°C',
  recentTurns: [{ role: 'user', text: 'Hola Troppi' }],
});

test('TROPPI_LIVE_FUNCTION_DECLARATIONS exposes all 7 verified Troppa backend tools', () => {
  const names = TROPPI_LIVE_FUNCTION_DECLARATIONS.map((d) => d.name);
  assert.equal(names.length, 7);
  assert.ok(names.includes('consultar_vehiculo_garaje_y_documentos'));
  assert.ok(names.includes('evaluar_pico_y_placa_hoy'));
  assert.ok(names.includes('consultar_legislacion_transito_colombia'));
  assert.ok(names.includes('consultar_derechos_y_procedimientos_transito'));
  assert.ok(names.includes('consultar_inteligencia_vehicular_cache'));
  assert.ok(names.includes('consultar_multas_y_seguros_oficiales'));
  assert.ok(names.includes('consultar_clima_mapa_y_ubicacion'));
});

test('buildTroppiLiveSystemInstruction enforces natural Colombian Spanish, original Gemini Live voice, and zero-hallucination rules', async () => {
  const liveMod = await import('./troppiLiveConversationService.ts');
  assert.equal(liveMod.TROPPI_LIVE_VOICE_NAME, 'Zephyr');

  const prompt = buildTroppiLiveSystemInstruction(SAMPLE_CONTEXT);
  assert.match(prompt, /ABC123/);
  assert.match(prompt, /Mazda/);
  assert.match(prompt, /Chapinero, Bogotá/);
  assert.match(prompt, /NUNCA inventes/i);
  assert.match(prompt, /es-CO/);
  assert.match(prompt, /tono serio y profesional/i);
});

test('executeTroppiLiveTool serves Garage, Pico y Placa, Legal RAG, Rights, Cache, Fines, and Google Maps without paid credits', async () => {
  // 1. Garage & Documents
  const garageRes = await executeTroppiLiveTool({
    name: 'consultar_vehiculo_garaje_y_documentos',
    args: { focus: 'soat' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(garageRes.response.verified, true);
  assert.equal(garageRes.response.paidCreditsConsumed, 0);
  assert.equal(garageRes.response.savedGarageVehiclesCount, 2);

  // 2. Pico y Placa
  const picoRes = await executeTroppiLiveTool({
    name: 'evaluar_pico_y_placa_hoy',
    args: { plate: 'ABC123', cityCode: 'bogota' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(picoRes.response.verified, true);
  assert.equal(picoRes.response.cityCode, 'bogota');
  assert.ok(picoRes.response.evaluation);

  // 3. Colombian Traffic Law (Ley 769 de 2002)
  const legalRes = await executeTroppiLiveTool({
    name: 'consultar_legislacion_transito_colombia',
    args: { question: '¿Cuál es el descuento por curso pedagógico en un comparendo?' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(legalRes.response.verified, true);
  assert.ok(Array.isArray(legalRes.citations) && legalRes.citations.length > 0);
  assert.match(String(legalRes.response.summaryAnswer), /Ley 769|136/i);

  // 4. Rights & Procedures
  const rightsRes = await executeTroppiLiveTool({
    name: 'consultar_derechos_y_procedimientos_transito',
    args: { question: '¿Cómo impugnar una fotomulta?', topic: 'como_impugnar' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(rightsRes.response.verified, true);
  assert.ok(Array.isArray(rightsRes.citations) && rightsRes.citations.length > 0);

  // 5. Vehicle Intelligence Cache (PlacApi/Verifik)
  const cacheRes = await executeTroppiLiveTool({
    name: 'consultar_inteligencia_vehicular_cache',
    args: { plate: 'ABC123' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: 'test-uid-123',
  });
  assert.equal(cacheRes.response.verified, true);
  assert.equal(cacheRes.response.paidCreditsConsumed, 0);

  // 6. Fines & Insurance Official Directory
  const finRes = await executeTroppiLiveTool({
    name: 'consultar_multas_y_seguros_oficiales',
    args: { category: 'ambos' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(finRes.response.verified, true);
  assert.ok(Array.isArray(finRes.response.officialFinesPortals));
  assert.ok(Array.isArray(finRes.response.authorizedSoatProviders));

  // 7. Weather & Google Maps
  const mapRes = await executeTroppiLiveTool({
    name: 'consultar_clima_mapa_y_ubicacion',
    args: { placeQuery: 'CDA tecnomecanica' },
    context: SAMPLE_CONTEXT,
    authenticatedUid: null,
  });
  assert.equal(mapRes.response.verified, true);
  assert.ok(
    mapRes.citations?.[0]?.officialSourceUrl?.startsWith('https://www.google.com/maps/search/')
  );
});

test('decodeBase64Pcm16ToFloat32 round-trips 16-bit PCM accurately for 24kHz progressive playback', () => {
  const original = new Int16Array([0, 16384, -16384, 32767, -32768]);
  const b64 = int16PcmToBase64(original);
  const decoded = decodeBase64Pcm16ToFloat32(b64);
  assert.equal(decoded.length, original.length);
  assert.ok(Math.abs(decoded[0] - 0) < 1e-4);
  assert.ok(Math.abs(decoded[1] - 0.5) < 1e-3);
  assert.ok(Math.abs(decoded[2] + 0.5) < 1e-3);
  assert.ok(Math.abs(decoded[3] - 1.0) < 1e-3);
  assert.ok(Math.abs(decoded[4] + 1.0) < 1e-3);
});
