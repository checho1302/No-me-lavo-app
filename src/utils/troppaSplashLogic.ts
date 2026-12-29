export type TroppaSplashPhase = 'animating' | 'revealing' | 'exiting' | 'done';

export interface TroppaWordmarkGlyph {
  readonly id: string;
  readonly char: string;
  readonly d: string;
  readonly traceDelayMs: number;
}

/** Official Troppa corporate brand green used across the existing application. */
export const TROPPA_BRAND_GREEN = '#B5ED33';

/**
 * Centered viewBox matching the authentic lowercase "troppa" wordmark
 * extracted directly from Plus Jakarta Sans ExtraBold (800, -0.045em tracking),
 * with symmetric bleed padding for soft green rim illumination.
 */
export const TROPPA_WORDMARK_VIEWBOX = '-8 0 431 168';

/**
 * Timing constants keeping the complete launch sequence within ~2.6s–2.9s
 * while continuing the luminous contour sweep seamlessly if hydration takes longer.
 */
export const TROPPA_SPLASH_TIMING = {
  minSweepMs: 1650,
  revealHoldMs: 800,
  exitDurationMs: 400,
  reducedMotionMinMs: 260,
  reducedMotionHoldMs: 480,
  maxWaitMs: 6500,
} as const;

/**
 * Exact vector glyph contours for lowercase "troppa" (Plus Jakarta Sans 800, -0.045em).
 * Staggered traceDelayMs produces a fluid left-to-right luminous pulse along every letter.
 */
export const TROPPA_WORDMARK_GLYPHS: readonly TroppaWordmarkGlyph[] = [
  {
    id: 't-0',
    char: 't',
    traceDelayMs: 0,
    d: 'M58.16 112.72Q46.28 112.72 39.74 106.30Q33.20 99.88 33.20 88.36L33.20 62.08L22.16 62.08L22.16 46.48L22.76 46.48Q27.80 46.48 30.50 43.96Q33.20 41.44 33.20 36.40L33.20 31.60L51.20 31.60L51.20 46.48L66.56 46.48L66.56 62.08L51.20 62.08L51.20 87.16Q51.20 90.52 52.40 92.74Q53.60 94.96 56.12 96.04Q58.64 97.12 62.36 97.12Q63.20 97.12 64.28 97.00Q65.36 96.88 66.56 96.76L66.56 112.00Q64.76 112.24 62.48 112.48Q60.20 112.72 58.16 112.72Z',
  },
  {
    id: 'r-1',
    char: 'r',
    traceDelayMs: 95,
    d: 'M71.72 112.00L71.72 46.48L88.52 46.48L88.52 62.20L87.32 59.92Q89.48 51.64 94.46 48.70Q99.44 45.76 106.28 45.76L110.12 45.76L110.12 61.36L104.48 61.36Q97.88 61.36 93.80 65.38Q89.72 69.40 89.72 76.72L89.72 112.00Z',
  },
  {
    id: 'o-2',
    char: 'o',
    traceDelayMs: 190,
    d: 'M145.16 113.44Q135.44 113.44 127.46 109.00Q119.48 104.56 114.74 96.82Q110.00 89.08 110.00 79.24Q110.00 69.28 114.74 61.60Q119.48 53.92 127.46 49.48Q135.44 45.04 145.16 45.04Q154.88 45.04 162.80 49.48Q170.72 53.92 175.46 61.60Q180.20 69.28 180.20 79.24Q180.20 89.08 175.46 96.82Q170.72 104.56 162.80 109.00Q154.88 113.44 145.16 113.44ZM145.16 97.24Q150.08 97.24 153.74 94.96Q157.40 92.68 159.50 88.60Q161.60 84.52 161.60 79.24Q161.60 73.96 159.50 69.94Q157.40 65.92 153.74 63.58Q150.08 61.24 145.16 61.24Q140.24 61.24 136.52 63.58Q132.80 65.92 130.70 69.94Q128.60 73.96 128.60 79.24Q128.60 84.52 130.70 88.60Q132.80 92.68 136.52 94.96Q140.24 97.24 145.16 97.24Z',
  },
  {
    id: 'p-3',
    char: 'p',
    traceDelayMs: 285,
    d: 'M185.36 136.00L185.36 46.48L202.16 46.48L202.16 58.96L200.60 55.36Q203.84 50.44 209.42 47.74Q215.00 45.04 222.20 45.04Q231.56 45.04 239.12 49.60Q246.68 54.16 251.12 61.90Q255.56 69.64 255.56 79.24Q255.56 88.72 251.18 96.52Q246.80 104.32 239.24 108.88Q231.68 113.44 222.08 113.44Q215.36 113.44 209.66 110.98Q203.96 108.52 200.48 103.72L203.36 100.00L203.36 136.00ZM219.92 97.24Q224.96 97.24 228.80 94.96Q232.64 92.68 234.80 88.60Q236.96 84.52 236.96 79.24Q236.96 73.96 234.80 69.94Q232.64 65.92 228.80 63.58Q224.96 61.24 219.92 61.24Q215.12 61.24 211.34 63.52Q207.56 65.80 205.46 69.88Q203.36 73.96 203.36 79.24Q203.36 84.52 205.46 88.60Q207.56 92.68 211.34 94.96Q215.12 97.24 219.92 97.24Z',
  },
  {
    id: 'p-4',
    char: 'p',
    traceDelayMs: 380,
    d: 'M260.72 136.00L260.72 46.48L277.52 46.48L277.52 58.96L275.96 55.36Q279.20 50.44 284.78 47.74Q290.36 45.04 297.56 45.04Q306.92 45.04 314.48 49.60Q322.04 54.16 326.48 61.90Q330.92 69.64 330.92 79.24Q330.92 88.72 326.54 96.52Q322.16 104.32 314.60 108.88Q307.04 113.44 297.44 113.44Q290.72 113.44 285.02 110.98Q279.32 108.52 275.84 103.72L278.72 100.00L278.72 136.00ZM295.28 97.24Q300.32 97.24 304.16 94.96Q308.00 92.68 310.16 88.60Q312.32 84.52 312.32 79.24Q312.32 73.96 310.16 69.94Q308.00 65.92 304.16 63.58Q300.32 61.24 295.28 61.24Q290.48 61.24 286.70 63.52Q282.92 65.80 280.82 69.88Q278.72 73.96 278.72 79.24Q278.72 84.52 280.82 88.60Q282.92 92.68 286.70 94.96Q290.48 97.24 295.28 97.24Z',
  },
  {
    id: 'a-5',
    char: 'a',
    traceDelayMs: 475,
    d: 'M356.36 113.44Q349.28 113.44 344.12 111.16Q338.96 108.88 336.20 104.62Q333.44 100.36 333.44 94.48Q333.44 88.96 335.96 84.70Q338.48 80.44 343.70 77.56Q348.92 74.68 356.72 73.48L376.76 70.24L376.76 83.44L359.96 86.44Q356.12 87.16 354.08 88.90Q352.04 90.64 352.04 93.88Q352.04 96.88 354.32 98.56Q356.60 100.24 359.96 100.24Q364.40 100.24 367.76 98.32Q371.12 96.40 372.98 93.10Q374.84 89.80 374.84 85.84L374.84 68.80Q374.84 65.08 371.90 62.56Q368.96 60.04 363.92 60.04Q359.12 60.04 355.46 62.68Q351.80 65.32 350.12 69.64L335.72 62.80Q337.64 57.28 341.84 53.32Q346.04 49.36 351.92 47.20Q357.80 45.04 364.76 45.04Q373.04 45.04 379.40 48.04Q385.76 51.04 389.30 56.38Q392.84 61.72 392.84 68.80L392.84 112.00L376.04 112.00L376.04 101.44L380.12 100.72Q377.24 105.04 373.76 107.86Q370.28 110.68 365.96 112.06Q361.64 113.44 356.36 113.44Z',
  },
] as const;

export interface SplashPhaseInput {
  phase: TroppaSplashPhase;
  elapsedMs: number;
  appReady: boolean;
  prefersReducedMotion: boolean;
}

/**
 * Computes how many milliseconds remain before the splash may transition
 * from its luminous contour sweep into the official solid Troppa reveal.
 */
export function computeRemainingSweepWaitMs(
  elapsedMs: number,
  prefersReducedMotion: boolean
): number {
  const minDuration = prefersReducedMotion
    ? TROPPA_SPLASH_TIMING.reducedMotionMinMs
    : TROPPA_SPLASH_TIMING.minSweepMs;
  return Math.max(0, minDuration - Math.max(0, elapsedMs));
}

/**
 * Pure state-transition resolver for the Troppa launch splash screen.
 * Keeps the luminous sweep active while the app is still hydrating, then
 * advances cleanly to 'revealing' once both minimum sweep time and appReady
 * (or the safety ceiling) are satisfied.
 */
export function resolveNextSplashPhase(input: SplashPhaseInput): TroppaSplashPhase {
  const { phase, elapsedMs, appReady, prefersReducedMotion } = input;
  if (phase !== 'animating') {
    return phase;
  }

  const safeElapsed = Math.max(0, elapsedMs);
  if (safeElapsed >= TROPPA_SPLASH_TIMING.maxWaitMs) {
    return 'revealing';
  }

  if (!appReady) {
    return 'animating';
  }

  const remaining = computeRemainingSweepWaitMs(safeElapsed, prefersReducedMotion);
  return remaining === 0 ? 'revealing' : 'animating';
}
