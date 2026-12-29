import React, { useEffect, useRef, useState } from 'react';
import {
  computeRemainingSweepWaitMs,
  resolveNextSplashPhase,
  TROPPA_BRAND_GREEN,
  TROPPA_SPLASH_TIMING,
  TROPPA_WORDMARK_GLYPHS,
  TROPPA_WORDMARK_VIEWBOX,
  type TroppaSplashPhase,
} from '../utils/troppaSplashLogic';

export interface TroppaSplashScreenProps {
  /** Signals that initial auth/app hydration is complete so the splash can finish smoothly. */
  appReady: boolean;
  /** Optional callback fired right after the splash unmounts completely. */
  onComplete?: () => void;
}

function detectPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Full-screen #000000 brand launch splash screen for Troppa.
 * Renders the authentic lowercase "troppa" vector wordmark with a fluid,
 * studio-grade green luminous edge sweep over dark letter interiors,
 * transitioning cleanly into the official solid Troppa logo and fading out.
 */
export const TroppaSplashScreen: React.FC<TroppaSplashScreenProps> = ({
  appReady,
  onComplete,
}) => {
  const [prefersReducedMotion] = useState<boolean>(detectPrefersReducedMotion);
  const [phase, setPhase] = useState<TroppaSplashPhase>(() =>
    prefersReducedMotion && appReady ? 'revealing' : 'animating'
  );
  const startedAtRef = useRef<number>(Date.now());
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Phase 1 -> Phase 2 ('animating' -> 'revealing'): waits for both min sweep and appReady
  useEffect(() => {
    if (phase !== 'animating') return;

    const elapsed = Date.now() - startedAtRef.current;
    const immediateNext = resolveNextSplashPhase({
      phase,
      elapsedMs: elapsed,
      appReady,
      prefersReducedMotion,
    });

    if (immediateNext !== phase) {
      setPhase(immediateNext);
      return;
    }

    const timers: number[] = [];

    if (appReady) {
      const waitMs = computeRemainingSweepWaitMs(elapsed, prefersReducedMotion);
      timers.push(
        window.setTimeout(() => {
          setPhase('revealing');
        }, waitMs)
      );
    } else {
      // Safety ceiling so slow/offline cold start never traps the user on the splash screen
      const remainingCeiling = Math.max(0, TROPPA_SPLASH_TIMING.maxWaitMs - elapsed);
      timers.push(
        window.setTimeout(() => {
          setPhase('revealing');
        }, remainingCeiling)
      );
    }

    return () => {
      for (const id of timers) window.clearTimeout(id);
    };
  }, [phase, appReady, prefersReducedMotion]);

  // Phase 2 -> Phase 3 ('revealing' -> 'exiting'): hold crisp official logo briefly
  useEffect(() => {
    if (phase !== 'revealing') return;
    const holdMs = prefersReducedMotion
      ? TROPPA_SPLASH_TIMING.reducedMotionHoldMs
      : TROPPA_SPLASH_TIMING.revealHoldMs;
    const timer = window.setTimeout(() => {
      setPhase('exiting');
    }, holdMs);
    return () => window.clearTimeout(timer);
  }, [phase, prefersReducedMotion]);

  // Phase 3 -> Done ('exiting' -> 'done'): dissolve smoothly and unmount completely
  useEffect(() => {
    if (phase !== 'exiting') return;
    const exitMs = prefersReducedMotion ? 180 : TROPPA_SPLASH_TIMING.exitDurationMs;
    const timer = window.setTimeout(() => {
      setPhase('done');
      onCompleteRef.current?.();
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [phase, prefersReducedMotion]);

  if (phase === 'done') {
    return null;
  }

  const isRevealingOrExiting = phase === 'revealing' || phase === 'exiting';
  const isExiting = phase === 'exiting';

  return (
    <div
      role="presentation"
      aria-label="troppa"
      data-testid="troppa-splash-screen"
      data-splash-phase={phase}
      className={`troppa-splash-overlay fixed inset-0 z-[9999] flex items-center justify-center bg-[#000000] select-none overflow-hidden ${
        isExiting ? 'troppa-splash-exiting' : ''
      }`}
    >
      <div
        className={`troppa-splash-stage w-[min(76vw,340px)] sm:w-[min(56vw,400px)] ${
          isRevealingOrExiting ? 'troppa-splash-stage-reveal' : ''
        }`}
      >
        <svg
          viewBox={TROPPA_WORDMARK_VIEWBOX}
          width="100%"
          className="block w-full h-auto overflow-visible"
          role="img"
          aria-label="troppa"
        >
          <defs>
            {/* Soft, restrained studio-grade green rim bloom (no garish neon blowout) */}
            <filter
              id="troppa-rim-glow"
              x="-25%"
              y="-45%"
              width="150%"
              height="190%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur in="SourceGraphic" stdDeviation="2.2" result="blurTight" />
              <feGaussianBlur in="SourceGraphic" stdDeviation="5.6" result="blurWide" />
              <feColorMatrix
                in="blurWide"
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.62 0"
                result="blurWideSoft"
              />
              <feMerge>
                <feMergeNode in="blurWideSoft" />
                <feMergeNode in="blurTight" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Incandescent traveling light-beam gradient along illuminated stroke segments */}
            <linearGradient id="troppa-beam-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={TROPPA_BRAND_GREEN} stopOpacity="0.88" />
              <stop offset="50%" stopColor="#F0FFC4" stopOpacity="1" />
              <stop offset="100%" stopColor={TROPPA_BRAND_GREEN} stopOpacity="0.92" />
            </linearGradient>

            {/* Traveling luminance spotlight curve boosting contour edge glow as light sweeps across */}
            <linearGradient id="troppa-wave-sweep" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="22%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="48%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="68%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>

            {/*
              Exterior-rim knockout mask:
              Punches out the solid interior of every letter (including any font stem/bowl
              overlaps) so ONLY the clean exterior perimeter and inner counters receive the
              luminous edge stroke while interiors stay pure obsidian black (#000000).
            */}
            <mask
              id="troppa-exterior-rim-mask"
              maskUnits="userSpaceOnUse"
              x="-24"
              y="-16"
              width="464"
              height="200"
            >
              <rect x="-24" y="-16" width="464" height="200" fill="#FFFFFF" />
              <g fill="#000000" fillRule="nonzero">
                {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
                  <path key={`mask-${glyph.id}`} d={glyph.d} />
                ))}
              </g>
            </mask>

            {/* Moving slanted sweep spotlight window for fluid left-to-right contour illumination */}
            <mask
              id="troppa-sweep-window-mask"
              maskUnits="userSpaceOnUse"
              x="-24"
              y="-16"
              width="464"
              height="200"
            >
              <g transform="skewX(-14)">
                <rect
                  x="-210"
                  y="-24"
                  width="210"
                  height="216"
                  fill="url(#troppa-wave-sweep)"
                  className="troppa-splash-wave-rect"
                />
              </g>
            </mask>

            {/* Directional left-to-right fill reveal mask for final official Troppa wordmark */}
            <clipPath id="troppa-solid-reveal-clip">
              <rect
                x="-8"
                y="0"
                width="431"
                height="168"
                className={`troppa-splash-fill-clip ${
                  isRevealingOrExiting ? 'troppa-splash-fill-clip-open' : ''
                }`}
              />
            </clipPath>
          </defs>

          {/* LAYER 1: Fine dim corporate green continuous outline keeping full "troppa" readable */}
          <g
            mask="url(#troppa-exterior-rim-mask)"
            className={`troppa-splash-base-outline ${
              isRevealingOrExiting ? 'troppa-splash-outline-settle' : ''
            }`}
          >
            {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
              <path
                key={`base-${glyph.id}`}
                d={glyph.d}
                fill="none"
                stroke={TROPPA_BRAND_GREEN}
                strokeOpacity="0.40"
                strokeWidth="2.8"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          </g>

          {/* LAYER 2: Smooth left-to-right luminous wave boosting edge brightness + soft green bloom */}
          {!prefersReducedMotion && (
            <g
              mask="url(#troppa-exterior-rim-mask)"
              className={`troppa-splash-glow-layer ${
                isRevealingOrExiting ? 'troppa-splash-glow-fade' : ''
              }`}
            >
              <g mask="url(#troppa-sweep-window-mask)" filter="url(#troppa-rim-glow)">
                {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
                  <path
                    key={`wave-glow-${glyph.id}`}
                    d={glyph.d}
                    fill="none"
                    stroke={TROPPA_BRAND_GREEN}
                    strokeOpacity="0.96"
                    strokeWidth="5.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
                {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
                  <path
                    key={`wave-core-${glyph.id}`}
                    d={glyph.d}
                    fill="none"
                    stroke="#EEFFC2"
                    strokeOpacity="0.98"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ))}
              </g>
            </g>
          )}

          {/* LAYER 3: Sequential per-letter contour pulse (stroke-dasharray / stroke-dashoffset) */}
          {!prefersReducedMotion && (
            <g
              mask="url(#troppa-exterior-rim-mask)"
              className={`troppa-splash-trace-layer ${
                isRevealingOrExiting ? 'troppa-splash-glow-fade' : ''
              }`}
            >
              {/* Soft green perimeter glow tracing smoothly around each letter */}
              <g filter="url(#troppa-rim-glow)">
                {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
                  <path
                    key={`glow-${glyph.id}`}
                    d={glyph.d}
                    pathLength={1000}
                    fill="none"
                    stroke={TROPPA_BRAND_GREEN}
                    strokeWidth="4.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="troppa-splash-trace-glow"
                    style={{ animationDelay: `${glyph.traceDelayMs}ms` }}
                  />
                ))}
              </g>

              {/* Crisp luminous core filament traveling fluidly along each letter's edge */}
              {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
                <path
                  key={`core-${glyph.id}`}
                  d={glyph.d}
                  pathLength={1000}
                  fill="none"
                  stroke="url(#troppa-beam-grad)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="troppa-splash-trace-core"
                  style={{ animationDelay: `${glyph.traceDelayMs}ms` }}
                />
              ))}
            </g>
          )}

          {/* LAYER 4: Dark #000000 interior mask during outline sweep -> Official solid Troppa reveal */}
          <g fill="#000000" fillRule="nonzero">
            {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
              <path key={`dark-${glyph.id}`} d={glyph.d} />
            ))}
          </g>

          <g
            clipPath="url(#troppa-solid-reveal-clip)"
            className={`troppa-splash-official-fill ${
              isRevealingOrExiting ? 'troppa-splash-official-fill-visible' : ''
            }`}
          >
            {TROPPA_WORDMARK_GLYPHS.map((glyph) => (
              <path
                key={`solid-${glyph.id}`}
                d={glyph.d}
                fill={TROPPA_BRAND_GREEN}
                fillRule="nonzero"
              />
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
};
