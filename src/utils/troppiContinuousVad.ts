/**
 * Pure adaptive Voice Activity Detection (VAD), human-voice vs ambient-noise
 * discrimination, dynamic silence-threshold tuning (600–900 ms), and Spanish
 * thinking-pause heuristics for Troppi's continuous hands-free Gemini Live loop.
 *
 * Zero DOM/browser dependencies so it runs identically in browser hooks and Node.js tests.
 */

export const TROPPI_VAD_MIN_SILENCE_MS = 600;
export const TROPPI_VAD_MAX_SILENCE_MS = 900;
export const TROPPI_VAD_DEFAULT_SILENCE_MS = 750;
export const TROPPI_VAD_PREFIX_PADDING_MS = 180;

export type ContinuousVadNoiseProfile = 'auto' | 'carro' | 'moto';

export interface DynamicSilenceParams {
  ambientNoiseFloorRms: number;
  handsFreeDrivingMode?: boolean;
  drivingNoiseProfile?: ContinuousVadNoiseProfile;
  isThinkingPause?: boolean;
}

export interface AdaptiveFrameClassification {
  rms: number;
  zcr: number;
  noiseFloorRms: number;
  snrRatio: number;
  isHumanVoice: boolean;
  shouldTriggerLocalBargeIn: boolean;
  consecutiveSpeechFrames: number;
  recommendedSilenceDurationMs: number;
}

export interface ClassifyFrameOptions {
  isTroppiSpeaking: boolean;
  handsFreeDrivingMode?: boolean;
  drivingNoiseProfile?: ContinuousVadNoiseProfile;
  /** Minimum absolute RMS floor to trigger voice activity (default 0.022). */
  baseVoiceMinRms?: number;
  /** Minimum absolute RMS floor to allow barge-in while Troppi is speaking (default 0.055). */
  bargeInMinRms?: number;
  /** Consecutive human-voice frames required before interrupting Troppi locally (default 3). */
  requiredBargeInFrames?: number;
}

/**
 * Clamps any client-provided or computed silence duration strictly into [600, 900] ms.
 */
export function clampSilenceDurationMs(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return TROPPI_VAD_DEFAULT_SILENCE_MS;
  }
  return Math.round(
    Math.min(TROPPI_VAD_MAX_SILENCE_MS, Math.max(TROPPI_VAD_MIN_SILENCE_MS, value))
  );
}

/**
 * Computes a dynamic end-of-speech silence threshold strictly within 600–900 ms:
 * - Quiet room: ~650 ms (snappy low-latency reply)
 * - Normal indoor/office: ~750 ms
 * - Noisy street / car cabin: ~820 ms
 * - Motorcycle helmet / high noise / active thinking pause: ~880–900 ms
 */
export function computeDynamicSilenceDurationMs(params: DynamicSilenceParams): number {
  const floor = Number.isFinite(params.ambientNoiseFloorRms)
    ? Math.max(0, params.ambientNoiseFloorRms)
    : 0.015;

  let targetMs = TROPPI_VAD_DEFAULT_SILENCE_MS;

  if (floor < 0.012) {
    targetMs = 650;
  } else if (floor < 0.028) {
    targetMs = 740;
  } else if (floor < 0.05) {
    targetMs = 820;
  } else {
    targetMs = 870;
  }

  if (params.handsFreeDrivingMode) {
    if (params.drivingNoiseProfile === 'moto') {
      targetMs = Math.max(targetMs, 860);
    } else {
      targetMs = Math.max(targetMs, 800);
    }
  }

  if (params.isThinkingPause) {
    targetMs = Math.max(targetMs + 90, 880);
  }

  return clampSilenceDurationMs(targetMs);
}

/**
 * Computes root-mean-square energy of a PCM float frame in [0, 1].
 */
export function computeFrameRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / samples.length);
}

/**
 * Computes normalized zero-crossing rate in [0, 1].
 * Helps separate human speech (typically 0.012–0.34) from low-frequency engine rumble
 * (< 0.010) and high-frequency wind hiss / static (> 0.38).
 */
export function computeZeroCrossingRate(samples: Float32Array): number {
  if (samples.length < 2) return 0;
  let crossings = 0;
  let prev = samples[0];
  for (let i = 1; i < samples.length; i++) {
    const curr = samples[i];
    if ((prev >= 0 && curr < 0) || (prev < 0 && curr >= 0)) {
      crossings += 1;
    }
    prev = curr;
  }
  return crossings / (samples.length - 1);
}

const SPANISH_THINKING_PAUSE_TRAILING_PATTERNS: RegExp[] = [
  /\.{2,}$/,
  /\b(eh+|em+|emm+|mm+|mmm+|este+|pues|digamos|o\s+sea|a\s+ver|es\s+que|bueno)\s*$/i,
  /\b(y|o|pero|porque|aunque|entonces|si|cuando|donde|como|para|por|con|sobre|de|del|al|el|la|los|las|un|una|mi|tu|su|que)\s*$/i,
];

/**
 * Detects whether an in-progress Spanish (es-CO) transcript ends mid-thought or with
 * a natural hesitation/filler so the conversation engine stays patient instead of
 * interrupting the user prematurely.
 */
export function isLikelyThinkingPauseSpanish(rawTranscript: string): boolean {
  const text = rawTranscript.trim();
  if (!text) return false;

  // Explicit sentence/question punctuation marks a completed turn
  if (/[?!.]$/.test(text) && !/\.{2,}$/.test(text)) {
    return false;
  }

  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[,;:]+$/g, '')
    .trim();

  if (!normalized) return false;

  for (const pattern of SPANISH_THINKING_PAUSE_TRAILING_PATTERNS) {
    if (pattern.test(normalized)) {
      return true;
    }
  }

  return false;
}

/**
 * Stateful per-session adaptive VAD classifier that:
 * 1. Tracks the live ambient noise floor without letting speech corrupt it.
 * 2. Distinguishes human voice (SNR + vocal ZCR band) from steady cabin/wind/street noise.
 * 3. Prevents accidental barge-in interruptions from single clicks, bumps, or echo bursts
 *    by requiring sustained human speech frames before clearing Troppi's playback locally.
 */
export class AdaptiveSpeechNoiseClassifier {
  private noiseFloorRms: number;
  private consecutiveSpeechFrames = 0;
  private consecutiveBargeInFrames = 0;

  constructor(initialNoiseFloorRms = 0.012) {
    this.noiseFloorRms = Math.max(0.003, Math.min(0.15, initialNoiseFloorRms));
  }

  public getNoiseFloorRms(): number {
    return this.noiseFloorRms;
  }

  public resetBargeIn(): void {
    this.consecutiveBargeInFrames = 0;
  }

  public reset(): void {
    this.noiseFloorRms = 0.012;
    this.consecutiveSpeechFrames = 0;
    this.consecutiveBargeInFrames = 0;
  }

  public classifyFrame(
    samples: Float32Array,
    options: ClassifyFrameOptions
  ): AdaptiveFrameClassification {
    const rms = computeFrameRms(samples);
    const zcr = computeZeroCrossingRate(samples);

    const isMoto = options.handsFreeDrivingMode && options.drivingNoiseProfile === 'moto';
    const isDriving = Boolean(options.handsFreeDrivingMode);

    const baseVoiceMin = options.baseVoiceMinRms ?? (isMoto ? 0.036 : isDriving ? 0.028 : 0.02);
    const bargeInMin =
      options.bargeInMinRms ?? (isMoto ? 0.088 : isDriving ? 0.07 : 0.055);
    const requiredBargeInFrames =
      options.requiredBargeInFrames ?? (isMoto ? 4 : isDriving ? 3 : 3);

    const safeFloor = Math.max(this.noiseFloorRms, 0.004);
    const snrRatio = rms / safeFloor;

    // Human vocal band: rejects DC/sub-bass engine drone (<0.010) and pure high-freq wind hiss (>0.36)
    const withinVocalZcrBand = zcr >= 0.01 && zcr <= 0.36;

    const voiceSnrMin = isMoto ? 2.6 : isDriving ? 2.3 : 2.1;
    const isHumanVoice = rms >= baseVoiceMin && snrRatio >= voiceSnrMin && withinVocalZcrBand;

    // Update ambient noise floor ONLY when frame is not human speech and not Troppi playback bleed
    if (!isHumanVoice && !options.isTroppiSpeaking) {
      const alpha = rms < this.noiseFloorRms ? 0.08 : 0.03;
      this.noiseFloorRms = Math.max(
        0.003,
        Math.min(0.15, this.noiseFloorRms * (1 - alpha) + rms * alpha)
      );
    }

    if (isHumanVoice) {
      this.consecutiveSpeechFrames += 1;
    } else {
      this.consecutiveSpeechFrames = 0;
    }

    let shouldTriggerLocalBargeIn = false;
    if (options.isTroppiSpeaking) {
      // Stricter SNR & energy threshold while Troppi speaks to prevent echo/bump false interruptions
      const bargeInSnrMin = isMoto ? 3.2 : 2.7;
      const strongHumanSpeech =
        isHumanVoice && rms >= bargeInMin && snrRatio >= bargeInSnrMin;

      if (strongHumanSpeech) {
        this.consecutiveBargeInFrames += 1;
        if (this.consecutiveBargeInFrames >= requiredBargeInFrames) {
          shouldTriggerLocalBargeIn = true;
          this.consecutiveBargeInFrames = 0;
        }
      } else {
        this.consecutiveBargeInFrames = Math.max(0, this.consecutiveBargeInFrames - 1);
      }
    } else {
      this.consecutiveBargeInFrames = 0;
    }

    const recommendedSilenceDurationMs = computeDynamicSilenceDurationMs({
      ambientNoiseFloorRms: this.noiseFloorRms,
      handsFreeDrivingMode: options.handsFreeDrivingMode,
      drivingNoiseProfile: options.drivingNoiseProfile,
    });

    return {
      rms,
      zcr,
      noiseFloorRms: this.noiseFloorRms,
      snrRatio,
      isHumanVoice,
      shouldTriggerLocalBargeIn,
      consecutiveSpeechFrames: this.consecutiveSpeechFrames,
      recommendedSilenceDurationMs,
    };
  }
}
