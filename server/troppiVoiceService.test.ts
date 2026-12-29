import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COLOMBIAN_VOICE_VOCABULARY,
  detectTroppiConversationTone,
  normalizeColombianVoiceTranscript,
  synthesizeTroppiSpeech,
  validateColombianAudioPayload,
} from './troppiVoiceService.ts';
import {
  computeRmsEnergy,
  downsampleFloat32To16kPcmInt16,
  encodePcm16ToWavBase64,
  mapMicrophoneErrorToSpanish,
  VoicePauseDetector,
} from '../src/utils/troppiVoiceAudio.ts';
import { buildTroppiSpokenScript } from '../src/utils/troppiSpeechScript.ts';
import {
  areUserPreferencesEqual,
  DEFAULT_USER_PREFERENCES,
  sanitizeUserPreferences,
} from '../src/utils/userAccountLogic.ts';

test('normalizeColombianVoiceTranscript normalizes Colombian transit terminology and strips wrappers', () => {
  assert.equal(
    normalizeColombianVoiceTranscript('"Hola tropi, cuando vence mi soat y la tecno mecanica?"'),
    'Hola Troppi, cuando vence mi SOAT y la tecnomecánica?'
  );
  assert.equal(
    normalizeColombianVoiceTranscript('Transcripción: Tengo foto multas en el simit o en el runt segun la ley siete sesenta y nueve'),
    'Tengo fotomultas en el SIMIT o en el RUNT segun la Ley 769'
  );
  assert.equal(
    normalizeColombianVoiceTranscript('  Cual es el avaluo comercial y tengo piko y plaka hoy  '),
    'Cual es el avalúo comercial y tengo pico y placa hoy'
  );
  assert.ok(COLOMBIAN_VOICE_VOCABULARY.includes('SOAT'));
  assert.ok(COLOMBIAN_VOICE_VOCABULARY.includes('tecnomecánica'));
  assert.ok(COLOMBIAN_VOICE_VOCABULARY.includes('comparendo'));
});

test('encodePcm16ToWavBase64 produces a valid RIFF/WAVE payload accepted by server magic-byte validation', () => {
  // Simulate 0.25s of 48 kHz mono audio downsampled to 16 kHz PCM
  const raw48k = new Float32Array(12000);
  for (let i = 0; i < raw48k.length; i++) {
    raw48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.4;
  }
  const pcm16 = downsampleFloat32To16kPcmInt16(raw48k, 48000, 16000);
  assert.equal(pcm16.length, 4000);

  const wavBase64 = encodePcm16ToWavBase64([pcm16], 16000);
  const validation = validateColombianAudioPayload(wavBase64, 'audio/wav');
  assert.equal(validation.ok, true);
  if (validation.ok) {
    assert.equal(validation.normalizedMime, 'audio/wav');
    assert.equal(validation.buffer.length, 44 + 4000 * 2);
  }
});

test('validateColombianAudioPayload accepts codec-qualified WebM and rejects spoofed or unsupported formats', () => {
  // Valid minimal EBML header + padding >= 100 bytes
  const webmBuf = Buffer.alloc(160);
  webmBuf[0] = 0x1a;
  webmBuf[1] = 0x45;
  webmBuf[2] = 0xdf;
  webmBuf[3] = 0xa3;
  const webmOk = validateColombianAudioPayload(
    webmBuf.toString('base64'),
    'audio/webm;codecs=opus'
  );
  assert.equal(webmOk.ok, true);

  // Spoofed text masquerading as audio/wav
  const spoofed = validateColombianAudioPayload(
    Buffer.from('not-real-audio-'.repeat(12)).toString('base64'),
    'audio/wav'
  );
  assert.equal(spoofed.ok, false);
  if (!spoofed.ok) {
    assert.equal(spoofed.status, 400);
  }

  // Unsupported MIME
  const badMime = validateColombianAudioPayload(webmBuf.toString('base64'), 'application/pdf');
  assert.equal(badMime.ok, false);
  if (!badMime.ok) {
    assert.equal(badMime.status, 400);
  }
});

test('VoicePauseDetector detects speech, auto-finalizes after natural pause, and times out on silence', () => {
  const detector = new VoicePauseDetector({
    minSpeechRms: 0.015,
    minSpeechConfirmMs: 100,
    pauseFinalizeMs: 1500,
    noSpeechTimeoutMs: 5000,
    maxDurationMs: 20_000,
  });

  // 1. Speech followed by pause -> auto-finalize
  detector.reset(1000);
  const quiet = detector.update(0.004, 1100);
  assert.equal(quiet.speechDetected, false);
  assert.equal(quiet.shouldAutoFinalize, false);

  detector.update(0.08, 1200);
  const speaking = detector.update(0.09, 1320);
  assert.equal(speaking.speechDetected, true);
  assert.equal(speaking.shouldAutoFinalize, false);

  const briefPause = detector.update(0.005, 2100);
  assert.equal(briefPause.shouldAutoFinalize, false);

  const completedPause = detector.update(0.005, 2900);
  assert.equal(completedPause.shouldAutoFinalize, true);

  // 2. Pure silence -> noSpeechTimeout so microphone never stays open
  detector.reset(10_000);
  detector.update(0.003, 12_000);
  const timedOut = detector.update(0.003, 15_100);
  assert.equal(timedOut.speechDetected, false);
  assert.equal(timedOut.shouldTimeoutNoSpeech, true);

  // 3. RMS energy helper sanity
  assert.equal(computeRmsEnergy(new Float32Array(0)), 0);
  assert.ok(computeRmsEnergy(new Float32Array([0.5, -0.5, 0.5, -0.5])) > 0.49);
});

test('mapMicrophoneErrorToSpanish returns clear Colombian Spanish error messages', () => {
  assert.match(
    mapMicrophoneErrorToSpanish({ name: 'NotAllowedError', message: 'Permission denied' }),
    /Permiso de micrófono denegado/i
  );
  assert.match(
    mapMicrophoneErrorToSpanish({ name: 'NotFoundError', message: 'No device' }),
    /No se encontró un micrófono/i
  );
  assert.match(
    mapMicrophoneErrorToSpanish(new Error('WebSocket network disconnected')),
    /conexión/i
  );
});

test('buildTroppiSpokenScript preserves legal norm explanation verbally while removing raw URLs and markdown', () => {
  const writtenLegal = [
    '⚖️ Según el Art. 136 de la Ley 769 de 2002 (mod. Ley 1383 de 2010), tienes derecho a un descuento del 50% si realizas el curso pedagógico en los primeros 5 días hábiles.',
    '• Sanción base: 15 SMLDV.',
    '• Referencia: Sentencia C-038 de 2020.',
    '📚 Fuentes oficiales:',
    '- Ley 769 de 2002: https://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html',
    'Esta orientación es informativa y no sustituye asesoría jurídica profesional.',
  ].join('\n');

  const spoken = buildTroppiSpokenScript(writtenLegal, {
    isLegal: true,
    citations: [{ normCitation: 'Ley 769 de 2002', articleNumber: '136' }],
  });

  assert.match(spoken, /artículo 136 de la Ley 769 de 2002/i);
  assert.match(spoken, /salarios mínimos diarios legales vigentes/i);
  assert.match(spoken, /Sentencia C 038/i);
  assert.doesNotMatch(spoken, /https?:\/\//i);
  assert.match(spoken, /citas completas y los enlaces oficiales/i);
});

test('buildTroppiSpokenScript formats vehicular answers cleanly without emojis or abbreviations', () => {
  const writtenVehicle = '🚗 Tu RTM vence en 18 días.\n• Odómetro: 42.000 Km · Avalúo: 54.000.000 COP';
  const spoken = buildTroppiSpokenScript(writtenVehicle, { isLegal: false });
  assert.match(spoken, /revisión tecnomecánica vence en 18 días/i);
  assert.match(spoken, /kilómetros/i);
  assert.match(spoken, /pesos colombianos/i);
  assert.doesNotMatch(spoken, /[🚗•]/);
});

test('synthesizeTroppiSpeech validates empty and invalid text payloads safely', async () => {
  const emptyRes = await synthesizeTroppiSpeech({ text: '   ' });
  assert.equal(emptyRes.ok, false);
  if (!emptyRes.ok) {
    assert.equal(emptyRes.status, 400);
  }

  const nonStringRes = await synthesizeTroppiSpeech({ text: 12345 });
  assert.equal(nonStringRes.ok, false);
  if (!nonStringRes.ok) {
    assert.equal(nonStringRes.status, 400);
  }
});

test('sanitizeUserPreferences preserves troppiAutoPlayVoice boolean for Google account sync', () => {
  const disabled = sanitizeUserPreferences(
    { ...DEFAULT_USER_PREFERENCES, troppiAutoPlayVoice: false },
    DEFAULT_USER_PREFERENCES
  );
  assert.equal(disabled.troppiAutoPlayVoice, false);

  const enabled = sanitizeUserPreferences(
    { ...DEFAULT_USER_PREFERENCES, troppiAutoPlayVoice: true },
    DEFAULT_USER_PREFERENCES
  );
  assert.equal(enabled.troppiAutoPlayVoice, true);
  assert.equal(areUserPreferencesEqual(disabled, enabled), false);
});

function withVoiceEnv(
  vars: Record<string, string | undefined>,
  fn: () => Promise<void> | void
) {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(vars)) {
    prev[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  const restore = () => {
    for (const key of Object.keys(prev)) {
      if (prev[key] === undefined) delete process.env[key];
      else process.env[key] = prev[key];
    }
  };
  try {
    const res = fn();
    if (res && typeof (res as Promise<void>).then === 'function') {
      return (res as Promise<void>).finally(restore);
    }
    restore();
    return res;
  } catch (err) {
    restore();
    throw err;
  }
}

test('detectTroppiConversationTone adapts between natural Colombian tone and serious legal/emergency tone', () => {
  assert.equal(
    detectTroppiConversationTone('Tu SOAT vence en 12 días. Te ayudo a revisarlo.'),
    'colombian_friendly'
  );
  assert.equal(
    detectTroppiConversationTone('Según el artículo 136 de la Ley 769 de 2002 sobre comparendos.'),
    'serious_legal_emergency'
  );
  assert.equal(
    detectTroppiConversationTone('Hubo un accidente en la autopista, llama a la línea 123.'),
    'serious_legal_emergency'
  );
  assert.equal(
    detectTroppiConversationTone('Aquí tienes el resumen de tu vehículo.', true),
    'serious_legal_emergency'
  );
});

test('extractSpeakableSentences splits complete sentences for low-latency live TTS without breaking abbreviations', async () => {
  const { extractSpeakableSentences } = await import('./troppiVoiceService.ts');
  const first = extractSpeakableSentences(
    'Según el Art. 136 de la Ley 769, tienes 5 días hábiles. Tu SOAT está vigente hasta marzo! ¿Quieres revisar algo más'
  );
  assert.equal(first.readySentences.length, 2);
  assert.equal(first.readySentences[0], 'Según el Art. 136 de la Ley 769, tienes 5 días hábiles.');
  assert.equal(first.readySentences[1], 'Tu SOAT está vigente hasta marzo!');
  assert.equal(first.remainder, '¿Quieres revisar algo más');
});

test('TroppiVoiceService restores Gemini 3.8 Flash Lite TTS default voice and validates missing GEMINI_API_KEY safely', async () => {
  const voiceMod = await import('./troppiVoiceService.ts');
  assert.equal(voiceMod.TROPPI_VOICE_TTS_MODEL, 'gemini-3.8-flash-lite-tts');
  assert.equal(voiceMod.TROPPI_TTS_DEFAULT_VOICE, 'Zephyr');

  await withVoiceEnv(
    {
      GEMINI_API_KEY: undefined,
    },
    async () => {
      const synthRes = await synthesizeTroppiSpeech({
        text: 'Tu SOAT está vigente hasta el próximo mes.',
      });
      assert.equal(synthRes.ok, false);
      if (!synthRes.ok) {
        assert.equal(synthRes.status, 503);
        assert.equal(synthRes.code, 'tts_unavailable');
      }
    }
  );
});




