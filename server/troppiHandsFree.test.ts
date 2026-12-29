import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyAudioDevices,
  detectTroppiHandsFreeCommand,
  evaluateDrivingSensitiveActionGuard,
  resolveDrivingAudioDspPreset,
  TROPPI_HANDS_FREE_NATIVE_PENDING,
} from '../src/utils/troppiHandsFreeLogic.ts';
import {
  areUserPreferencesEqual,
  DEFAULT_USER_PREFERENCES,
  sanitizeUserPreferences,
} from '../src/utils/userAccountLogic.ts';
import {
  buildTroppiLiveSystemInstruction,
  executeTroppiLiveTool,
  sanitizeLiveContextSnapshot,
} from './troppiLiveConversationService.ts';

test('detectTroppiHandsFreeCommand recognizes Hola Troppi, detente, repite, and termina la conversacion', () => {
  const wake1 = detectTroppiHandsFreeCommand('Hola, Troppi');
  assert.equal(wake1?.type, 'wake');
  assert.equal(wake1?.trailingUtterance, '');

  const wakeWithQuestion = detectTroppiHandsFreeCommand(
    'Hola Troppi, ¿tengo pico y placa hoy en Bogotá?'
  );
  assert.equal(wakeWithQuestion?.type, 'wake');
  assert.match(wakeWithQuestion?.trailingUtterance || '', /pico y placa hoy/i);

  const stop = detectTroppiHandsFreeCommand('Troppi, detente por favor');
  assert.equal(stop?.type, 'stop');

  const repeat = detectTroppiHandsFreeCommand('Troppi, repite');
  assert.equal(repeat?.type, 'repeat');

  const end = detectTroppiHandsFreeCommand('Troppi, termina la conversación');
  assert.equal(end?.type, 'end');

  const normalQuestion = detectTroppiHandsFreeCommand('¿Dónde hay una estación de servicio cerca?');
  assert.equal(normalQuestion, null);
});

test('evaluateDrivingSensitiveActionGuard blocks payments, deletions, and official filings while allowing safe driving queries', () => {
  const payAttempt = evaluateDrivingSensitiveActionGuard('Pagar el SOAT ahora con One Pay');
  assert.equal(payAttempt.blocked, true);
  assert.match(payAttempt.safeSpokenReply || '', /seguridad/i);

  const deleteAttempt = evaluateDrivingSensitiveActionGuard('Elimina mi moto del garaje');
  assert.equal(deleteAttempt.blocked, true);

  const filingAttempt = evaluateDrivingSensitiveActionGuard(
    'Radica el derecho de petición ante tránsito ya'
  );
  assert.equal(filingAttempt.blocked, true);

  const safeQuery1 = evaluateDrivingSensitiveActionGuard('¿Cuándo vence mi SOAT?');
  assert.equal(safeQuery1.blocked, false);

  const safeQuery2 = evaluateDrivingSensitiveActionGuard(
    '¿Hay algún CDA o taller mecánico abierto cerca?'
  );
  assert.equal(safeQuery2.blocked, false);
});

test('resolveDrivingAudioDspPreset tunes high-pass and barge-in thresholds for moto helmets vs car cabins', () => {
  const motoAuto = resolveDrivingAudioDspPreset('auto', 'moto');
  assert.equal(motoAuto.profile, 'moto');
  assert.ok(motoAuto.highPassHz >= 200);
  assert.ok(motoAuto.bargeInRmsThreshold > 0.1);

  const carAuto = resolveDrivingAudioDspPreset('auto', 'carro');
  assert.equal(carAuto.profile, 'carro');
  assert.ok(carAuto.highPassHz < motoAuto.highPassHz);

  const forcedMoto = resolveDrivingAudioDspPreset('moto', 'carro');
  assert.equal(forcedMoto.profile, 'moto');
});

test('classifyAudioDevices distinguishes vehicle audio systems, Bluetooth intercoms/headsets, and default audio', () => {
  const vehicle = classifyAudioDevices(
    [{ kind: 'audiooutput', deviceId: 'car-1', label: 'Mazda Connect Car Audio' }],
    true
  );
  assert.equal(vehicle.kind, 'vehicle_audio');
  assert.equal(vehicle.outputDeviceId, 'car-1');

  const motoBt = classifyAudioDevices(
    [{ kind: 'audioinput', deviceId: 'bt-1', label: 'Cardo Packtalk Bluetooth HFP' }],
    false
  );
  assert.equal(motoBt.kind, 'bluetooth_headset');
  assert.equal(motoBt.inputDeviceId, 'bt-1');

  const fallback = classifyAudioDevices(
    [{ kind: 'audioinput', deviceId: 'default', label: 'Internal Microphone' }],
    false
  );
  assert.equal(fallback.kind, 'device_default');
});

test('sanitizeUserPreferences persists hands-free preferences safely for Google account sync', () => {
  const sanitized = sanitizeUserPreferences({
    ...DEFAULT_USER_PREFERENCES,
    troppiHandsFreeEnabled: true,
    troppiHandsFreeWakeWord: false,
    troppiDrivingNoiseProfile: 'moto',
  });
  assert.equal(sanitized.troppiHandsFreeEnabled, true);
  assert.equal(sanitized.troppiHandsFreeWakeWord, false);
  assert.equal(sanitized.troppiDrivingNoiseProfile, 'moto');

  const invalidProfile = sanitizeUserPreferences({
    ...DEFAULT_USER_PREFERENCES,
    troppiDrivingNoiseProfile: 'avion' as never,
  });
  assert.equal(invalidProfile.troppiDrivingNoiseProfile, undefined);

  assert.equal(areUserPreferencesEqual(sanitized, { ...sanitized }), true);
  assert.equal(
    areUserPreferencesEqual(sanitized, { ...sanitized, troppiDrivingNoiseProfile: 'carro' }),
    false
  );
});

test('buildTroppiLiveSystemInstruction enforces brief driving safety rules and blocks sensitive ops when handsFreeDrivingMode is true', () => {
  const ctx = sanitizeLiveContextSnapshot({
    activeVehicle: {
      id: 'veh-moto-1',
      plate: 'XYZ45E',
      vehicleType: 'moto',
      brand: 'Yamaha',
      line: 'MT-03',
    },
    locationLabel: 'Medellín, Antioquia',
    handsFreeDrivingMode: true,
    drivingNoiseProfile: 'moto',
  });

  const prompt = buildTroppiLiveSystemInstruction(ctx);
  assert.match(prompt, /MODO CONDUCCIÓN MANOS LIBRES ACTIVO/i);
  assert.match(prompt, /Motociclista/i);
  assert.match(prompt, /CERO DISTRACCIÓN VISUAL/i);
  assert.match(prompt, /BLOQUEO ESTRICTO DE OPERACIONES SENSIBLES/i);
  assert.match(prompt, /Troppi, detente/i);
});

test('executeTroppiLiveTool supports road status, mobility alerts, gas stations, parking, workshops, and CDAs in driving mode', async () => {
  const ctx = sanitizeLiveContextSnapshot({
    locationLabel: 'Bogotá D.C.',
    weatherSummaryLine: 'Lluvia moderada en el norte de la ciudad',
    weatherTempLabel: '14°C',
    handsFreeDrivingMode: true,
    drivingNoiseProfile: 'carro',
  });

  const fuelRes = await executeTroppiLiveTool({
    name: 'consultar_clima_mapa_y_ubicacion',
    args: { topic: 'estacion_servicio' },
    context: ctx,
    authenticatedUid: null,
  });
  assert.equal(fuelRes.response.verified, true);
  assert.equal(fuelRes.response.drivingSafetyMode, true);
  assert.ok(
    fuelRes.citations?.some((c) => c.officialSourceUrl?.includes('google.com/maps/search'))
  );

  const roadsRes = await executeTroppiLiveTool({
    name: 'consultar_clima_mapa_y_ubicacion',
    args: { topic: 'estado_vias' },
    context: ctx,
    authenticatedUid: null,
  });
  assert.equal(roadsRes.response.verified, true);
  assert.ok(roadsRes.citations?.some((c) => c.normCitation.includes('#767')));

  assert.ok(TROPPI_HANDS_FREE_NATIVE_PENDING.length >= 3);
});
