import test from 'node:test';
import assert from 'node:assert/strict';
import { ActivityHandling, EndSensitivity, StartSensitivity } from '@google/genai';
import {
  AdaptiveSpeechNoiseClassifier,
  clampSilenceDurationMs,
  computeDynamicSilenceDurationMs,
  computeZeroCrossingRate,
  isLikelyThinkingPauseSpanish,
  TROPPI_VAD_DEFAULT_SILENCE_MS,
  TROPPI_VAD_MAX_SILENCE_MS,
  TROPPI_VAD_MIN_SILENCE_MS,
  TROPPI_VAD_PREFIX_PADDING_MS,
} from '../src/utils/troppiContinuousVad.ts';
import {
  buildLiveRealtimeInputConfig,
  buildTroppiLiveSystemInstruction,
  sanitizeLiveContextSnapshot,
  sanitizeSessionResumptionHandle,
} from './troppiLiveConversationService.ts';

function generateSineFrame(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude: number
): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
  }
  return out;
}

function generateHighFreqHissFrame(length: number, amplitude: number): Float32Array {
  // Alternating sign every sample -> ZCR = 1.0 (pure high-frequency wind hiss / static)
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = (i % 2 === 0 ? 1 : -1) * amplitude;
  }
  return out;
}

test('clampSilenceDurationMs enforces 600-900ms range with 750ms default', () => {
  assert.equal(clampSilenceDurationMs(undefined), TROPPI_VAD_DEFAULT_SILENCE_MS);
  assert.equal(clampSilenceDurationMs(NaN), TROPPI_VAD_DEFAULT_SILENCE_MS);
  assert.equal(clampSilenceDurationMs(120), TROPPI_VAD_MIN_SILENCE_MS);
  assert.equal(clampSilenceDurationMs(2400), TROPPI_VAD_MAX_SILENCE_MS);
  assert.equal(clampSilenceDurationMs(720), 720);
});

test('computeDynamicSilenceDurationMs adapts smoothly within 600-900ms by environment & thinking pauses', () => {
  const quiet = computeDynamicSilenceDurationMs({ ambientNoiseFloorRms: 0.006 });
  const normal = computeDynamicSilenceDurationMs({ ambientNoiseFloorRms: 0.02 });
  const noisy = computeDynamicSilenceDurationMs({ ambientNoiseFloorRms: 0.06 });
  const moto = computeDynamicSilenceDurationMs({
    ambientNoiseFloorRms: 0.02,
    handsFreeDrivingMode: true,
    drivingNoiseProfile: 'moto',
  });
  const thinking = computeDynamicSilenceDurationMs({
    ambientNoiseFloorRms: 0.01,
    isThinkingPause: true,
  });

  for (const val of [quiet, normal, noisy, moto, thinking]) {
    assert.ok(
      val >= TROPPI_VAD_MIN_SILENCE_MS && val <= TROPPI_VAD_MAX_SILENCE_MS,
      `Expected ${val}ms within 600-900ms`
    );
  }
  assert.ok(quiet < normal);
  assert.ok(normal < noisy);
  assert.ok(moto >= 860);
  assert.ok(thinking >= 880);
});

test('isLikelyThinkingPauseSpanish distinguishes hesitation pauses from completed Colombian Spanish questions', () => {
  assert.equal(isLikelyThinkingPauseSpanish('Oye Troppi, eh...'), true);
  assert.equal(isLikelyThinkingPauseSpanish('Quiero saber si mi moto tiene pico y placa pero'), true);
  assert.equal(isLikelyThinkingPauseSpanish('Pues o sea'), true);
  assert.equal(isLikelyThinkingPauseSpanish('Y entonces'), true);
  assert.equal(isLikelyThinkingPauseSpanish('¿Tengo pico y placa hoy en Bogotá?'), false);
  assert.equal(isLikelyThinkingPauseSpanish('Cuándo vence mi SOAT'), false);
  assert.equal(isLikelyThinkingPauseSpanish('Tengo multas pendientes en SIMIT'), false);
});

test('AdaptiveSpeechNoiseClassifier differentiates human voice from engine rumble and wind hiss', () => {
  const vad = new AdaptiveSpeechNoiseClassifier(0.01);

  // Sub-bass engine rumble (30 Hz at 16 kHz -> very low ZCR ~0.0037)
  const engineRumble = generateSineFrame(2048, 16000, 30, 0.09);
  assert.ok(computeZeroCrossingRate(engineRumble) < 0.01);
  const rumbleRes = vad.classifyFrame(engineRumble, { isTroppiSpeaking: false });
  assert.equal(rumbleRes.isHumanVoice, false);

  // High-frequency wind hiss (ZCR = 1.0)
  const windHiss = generateHighFreqHissFrame(2048, 0.09);
  const hissRes = vad.classifyFrame(windHiss, { isTroppiSpeaking: false });
  assert.equal(hissRes.isHumanVoice, false);

  // Reset to normal indoor floor and test clear human vocal tone (450 Hz -> ZCR ~0.056)
  const vadVoice = new AdaptiveSpeechNoiseClassifier(0.01);
  const voiceFrame = generateSineFrame(2048, 16000, 450, 0.08);
  const voiceRes = vadVoice.classifyFrame(voiceFrame, { isTroppiSpeaking: false });
  assert.equal(voiceRes.isHumanVoice, true);
  assert.ok(voiceRes.snrRatio > 3);
});

test('AdaptiveSpeechNoiseClassifier prevents accidental single-spike barge-in and triggers on sustained speech', () => {
  const vad = new AdaptiveSpeechNoiseClassifier(0.01);
  const silence = new Float32Array(2048);
  const voiceFrame = generateSineFrame(2048, 16000, 420, 0.14);

  // Single accidental spike while Troppi speaks must NOT interrupt
  const spike = vad.classifyFrame(voiceFrame, {
    isTroppiSpeaking: true,
    requiredBargeInFrames: 3,
  });
  assert.equal(spike.shouldTriggerLocalBargeIn, false);

  // Followed by silence decays counter
  vad.classifyFrame(silence, { isTroppiSpeaking: true, requiredBargeInFrames: 3 });

  // Sustained human speech across 3 consecutive frames triggers clean barge-in
  const f1 = vad.classifyFrame(voiceFrame, { isTroppiSpeaking: true, requiredBargeInFrames: 3 });
  const f2 = vad.classifyFrame(voiceFrame, { isTroppiSpeaking: true, requiredBargeInFrames: 3 });
  const f3 = vad.classifyFrame(voiceFrame, { isTroppiSpeaking: true, requiredBargeInFrames: 3 });
  assert.equal(f1.shouldTriggerLocalBargeIn, false);
  assert.equal(f2.shouldTriggerLocalBargeIn, false);
  assert.equal(f3.shouldTriggerLocalBargeIn, true);
});

test('buildLiveRealtimeInputConfig configures native Gemini Live VAD, semantic end-of-speech, and barge-in', () => {
  const defaultCfg = buildLiveRealtimeInputConfig();
  assert.equal(defaultCfg.activityHandling, ActivityHandling.START_OF_ACTIVITY_INTERRUPTS);
  assert.equal(defaultCfg.automaticActivityDetection?.disabled, false);
  assert.equal(
    defaultCfg.automaticActivityDetection?.startOfSpeechSensitivity,
    StartSensitivity.START_SENSITIVITY_HIGH
  );
  assert.equal(
    defaultCfg.automaticActivityDetection?.endOfSpeechSensitivity,
    EndSensitivity.END_SENSITIVITY_LOW
  );
  assert.equal(
    defaultCfg.automaticActivityDetection?.prefixPaddingMs,
    TROPPI_VAD_PREFIX_PADDING_MS
  );
  assert.equal(
    defaultCfg.automaticActivityDetection?.silenceDurationMs,
    TROPPI_VAD_DEFAULT_SILENCE_MS
  );

  // Clamps out-of-range client silence duration strictly into 600–900 ms
  const clampedLow = buildLiveRealtimeInputConfig({ silenceDurationMs: 100 });
  assert.equal(clampedLow.automaticActivityDetection?.silenceDurationMs, 600);
  const clampedHigh = buildLiveRealtimeInputConfig({ silenceDurationMs: 3000 });
  assert.equal(clampedHigh.automaticActivityDetection?.silenceDurationMs, 900);

  // Noisy motorcycle profile reduces start-of-speech sensitivity to reject wind false triggers
  const motoCfg = buildLiveRealtimeInputConfig({
    handsFreeDrivingMode: true,
    drivingNoiseProfile: 'moto',
  });
  assert.equal(
    motoCfg.automaticActivityDetection?.startOfSpeechSensitivity,
    StartSensitivity.START_SENSITIVITY_LOW
  );
  assert.equal(motoCfg.automaticActivityDetection?.silenceDurationMs, 860);
});

test('sanitizeSessionResumptionHandle validates handles and rejects unsafe payloads', () => {
  assert.equal(sanitizeSessionResumptionHandle(undefined), undefined);
  assert.equal(sanitizeSessionResumptionHandle('short'), undefined);
  assert.equal(sanitizeSessionResumptionHandle('bad handle with spaces'), undefined);
  assert.equal(sanitizeSessionResumptionHandle('bad\nhandle12345'), undefined);
  assert.equal(
    sanitizeSessionResumptionHandle('resumption_handle_abc123XYZ-987'),
    'resumption_handle_abc123XYZ-987'
  );
});

test('buildTroppiLiveSystemInstruction enforces continuous dialogue and thinking-pause awareness', () => {
  const ctx = sanitizeLiveContextSnapshot({ locationLabel: 'Bogotá' });
  const prompt = buildTroppiLiveSystemInstruction(ctx);
  assert.match(prompt, /CONVERSACIÓN CONTINUA AUTOMÁTICA/i);
  assert.match(prompt, /RESPETO A PAUSAS NATURALES E INTERRUPCIONES/i);
});
