/**
 * Pure audio processing, PCM/WAV encoding, Voice Activity Detection (VAD),
 * and microphone error mapping utilities for Troppi Colombian Spanish voice input.
 */

export const TARGET_VOICE_SAMPLE_RATE = 16000;

/**
 * Downsamples mono Float32 PCM audio from any device AudioContext sample rate
 * (commonly 44100 Hz or 48000 Hz) to 16 kHz signed 16-bit little-endian PCM.
 */
export function downsampleFloat32To16kPcmInt16(
  samples: Float32Array,
  inputSampleRate: number,
  targetSampleRate = TARGET_VOICE_SAMPLE_RATE
): Int16Array {
  if (samples.length === 0) return new Int16Array(0);
  const safeInputRate =
    Number.isFinite(inputSampleRate) && inputSampleRate > 0
      ? inputSampleRate
      : targetSampleRate;

  if (Math.abs(safeInputRate - targetSampleRate) < 1) {
    const out = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const ratio = safeInputRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Int16Array(outputLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.min(
      samples.length,
      Math.round((offsetResult + 1) * ratio)
    );
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += samples[i];
      count++;
    }
    const averaged = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, averaged));
    out[offsetResult] =
      clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

/**
 * Converts a Uint8Array to base64 safely without exceeding JS call-stack limits.
 */
export function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

/**
 * Encodes raw Int16 little-endian PCM samples into base64 for Gemini Live API.
 */
export function int16PcmToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  return uint8ArrayToBase64(bytes);
}

/**
 * Encodes accumulated 16 kHz mono Int16 PCM chunks into a standards-compliant
 * RIFF/WAVE base64 audio payload for REST transcription fallback.
 */
export function encodePcm16ToWavBase64(
  chunks: Int16Array[],
  sampleRate = TARGET_VOICE_SAMPLE_RATE
): string {
  let totalSamples = 0;
  for (const chunk of chunks) {
    totalSamples += chunk.length;
  }

  const dataByteLength = totalSamples * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // Linear PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // Byte rate = sampleRate * channels * bytesPerSample
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let writeOffset = 44;
  for (const chunk of chunks) {
    for (let i = 0; i < chunk.length; i++) {
      view.setInt16(writeOffset, chunk[i], true);
      writeOffset += 2;
    }
  }

  return uint8ArrayToBase64(new Uint8Array(buffer));
}

/**
 * Computes normalized Root-Mean-Square (RMS) acoustic energy [0..1] for a PCM frame.
 */
export function computeRmsEnergy(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSquares += v * v;
  }
  return Math.sqrt(sumSquares / samples.length);
}

export interface VoicePauseDetectorConfig {
  /** Minimum RMS energy required to count as voice above quiet background. */
  minSpeechRms?: number;
  /** Multiplier above adaptive background noise floor to detect voice. */
  noiseFloorMultiplier?: number;
  /** Consecutive speech duration (ms) needed to confirm user started speaking. */
  minSpeechConfirmMs?: number;
  /** Continuous silence after speech (ms) to auto-finalize the question. */
  pauseFinalizeMs?: number;
  /** Auto-stop if user never speaks after activating microphone (ms). */
  noSpeechTimeoutMs?: number;
  /** Hard maximum recording duration (ms) so microphone never stays open. */
  maxDurationMs?: number;
}

export interface VoicePauseUpdate {
  isSpeechFrame: boolean;
  speechDetected: boolean;
  normalizedLevel: number;
  shouldAutoFinalize: boolean;
  shouldTimeoutNoSpeech: boolean;
  shouldTimeoutMaxDuration: boolean;
}

/**
 * Adaptive Voice Activity Detection (VAD) and automatic pause detector.
 * Calibrates to ambient background noise (street, car cabin, office) and
 * finalizes the question naturally once the user finishes speaking.
 */
export class VoicePauseDetector {
  private readonly minSpeechRms: number;
  private readonly noiseFloorMultiplier: number;
  private readonly minSpeechConfirmMs: number;
  private readonly pauseFinalizeMs: number;
  private readonly noSpeechTimeoutMs: number;
  private readonly maxDurationMs: number;

  private startedAtMs = 0;
  private noiseFloor = 0.008;
  private speechDetected = false;
  private consecutiveSpeechMs = 0;
  private lastSpeechAtMs = 0;
  private lastFrameAtMs = 0;

  constructor(config: VoicePauseDetectorConfig = {}) {
    this.minSpeechRms = config.minSpeechRms ?? 0.016;
    this.noiseFloorMultiplier = config.noiseFloorMultiplier ?? 2.3;
    this.minSpeechConfirmMs = config.minSpeechConfirmMs ?? 120;
    this.pauseFinalizeMs = config.pauseFinalizeMs ?? 1850;
    this.noSpeechTimeoutMs = config.noSpeechTimeoutMs ?? 8500;
    this.maxDurationMs = config.maxDurationMs ?? 55_000;
  }

  reset(nowMs = Date.now()): void {
    this.startedAtMs = nowMs;
    this.lastFrameAtMs = nowMs;
    this.lastSpeechAtMs = 0;
    this.noiseFloor = 0.008;
    this.speechDetected = false;
    this.consecutiveSpeechMs = 0;
  }

  /**
   * Allows external ASR transcript activity (e.g., incoming Gemini Live interim text)
   * to keep the speech window active even if microphone gain is very soft.
   */
  markTranscriptActivity(nowMs = Date.now()): void {
    this.speechDetected = true;
    this.lastSpeechAtMs = nowMs;
  }

  update(rms: number, nowMs = Date.now()): VoicePauseUpdate {
    if (this.startedAtMs === 0) {
      this.reset(nowMs);
    }

    const deltaMs = Math.max(0, Math.min(500, nowMs - this.lastFrameAtMs));
    this.lastFrameAtMs = nowMs;
    const elapsedMs = nowMs - this.startedAtMs;

    const adaptiveThreshold = Math.max(
      this.minSpeechRms,
      Math.min(0.08, this.noiseFloor * this.noiseFloorMultiplier)
    );
    const isSpeechFrame = rms >= adaptiveThreshold;

    if (isSpeechFrame) {
      this.consecutiveSpeechMs += deltaMs;
      if (this.consecutiveSpeechMs >= this.minSpeechConfirmMs) {
        this.speechDetected = true;
      }
      if (this.speechDetected) {
        this.lastSpeechAtMs = nowMs;
      }
    } else {
      this.consecutiveSpeechMs = 0;
      // Gently track background noise floor during quiet frames (especially first 300ms)
      const alpha = elapsedMs < 350 ? 0.25 : 0.04;
      this.noiseFloor = this.noiseFloor * (1 - alpha) + rms * alpha;
    }

    const silenceAfterSpeechMs =
      this.speechDetected && this.lastSpeechAtMs > 0 ? nowMs - this.lastSpeechAtMs : 0;

    const shouldAutoFinalize =
      this.speechDetected && silenceAfterSpeechMs >= this.pauseFinalizeMs;
    const shouldTimeoutNoSpeech =
      !this.speechDetected && elapsedMs >= this.noSpeechTimeoutMs;
    const shouldTimeoutMaxDuration = elapsedMs >= this.maxDurationMs;

    const normalizedLevel = Math.max(0, Math.min(1, rms / 0.14));

    return {
      isSpeechFrame,
      speechDetected: this.speechDetected,
      normalizedLevel,
      shouldAutoFinalize,
      shouldTimeoutNoSpeech,
      shouldTimeoutMaxDuration,
    };
  }
}

export function buildTroppiVoiceWsUrl(): string {
  if (typeof window === 'undefined') {
    return 'ws://localhost:3000/api/v1/troppi/voice/live';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/api/v1/troppi/voice/live`;
}

export function mapMicrophoneErrorToSpanish(error: unknown): string {
  const errName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name || '')
      : '';
  const errMsg =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message || '')
      : typeof error === 'string'
        ? error
        : '';

  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    /permission denied|not allowed/i.test(errMsg)
  ) {
    return 'Permiso de micrófono denegado. Habilita el micrófono en la configuración de tu navegador para hablar con Troppi.';
  }
  if (
    errName === 'NotFoundError' ||
    errName === 'DevicesNotFoundError' ||
    /requested device not found/i.test(errMsg)
  ) {
    return 'No se encontró un micrófono disponible en tu dispositivo.';
  }
  if (
    errName === 'NotReadableError' ||
    errName === 'TrackStartError' ||
    /could not start audio source/i.test(errMsg)
  ) {
    return 'El micrófono está siendo usado por otra aplicación. Ciérrala e intenta nuevamente.';
  }
  if (errName === 'SecurityError') {
    return 'El navegador bloqueó el acceso al micrófono por seguridad. Verifica que estés en una conexión segura (HTTPS).';
  }
  if (errName === 'AbortError') {
    return 'La grabación de voz fue interrumpida.';
  }
  if (/network|offline|failed to fetch|websocket/i.test(errMsg)) {
    return 'Se perdió la conexión durante el reconocimiento de voz. Verifica tu internet e intenta nuevamente.';
  }
  return 'No fue posible activar el micrófono en este momento. Puedes escribir tu pregunta o intentar de nuevo.';
}
