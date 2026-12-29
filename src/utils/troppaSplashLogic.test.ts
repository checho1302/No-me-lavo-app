import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRemainingSweepWaitMs,
  resolveNextSplashPhase,
  TROPPA_BRAND_GREEN,
  TROPPA_SPLASH_TIMING,
  TROPPA_WORDMARK_GLYPHS,
} from './troppaSplashLogic';

test('TROPPA_WORDMARK_GLYPHS spells lowercase "troppa" with monotonically increasing stagger delays', () => {
  const word = TROPPA_WORDMARK_GLYPHS.map((g) => g.char).join('');
  assert.equal(word, 'troppa');
  assert.equal(TROPPA_BRAND_GREEN, '#B5ED33');

  for (let i = 0; i < TROPPA_WORDMARK_GLYPHS.length; i++) {
    assert.ok(TROPPA_WORDMARK_GLYPHS[i].d.startsWith('M'), `glyph ${i} must be a valid SVG path`);
    if (i > 0) {
      assert.ok(
        TROPPA_WORDMARK_GLYPHS[i].traceDelayMs > TROPPA_WORDMARK_GLYPHS[i - 1].traceDelayMs,
        'traceDelayMs should progress smoothly from left to right'
      );
    }
  }
});

test('total nominal splash duration stays within the 2–3 second target range', () => {
  const totalNominalMs =
    TROPPA_SPLASH_TIMING.minSweepMs +
    TROPPA_SPLASH_TIMING.revealHoldMs +
    TROPPA_SPLASH_TIMING.exitDurationMs;
  assert.ok(
    totalNominalMs >= 2000 && totalNominalMs <= 3000,
    `Expected 2000..3000ms total splash duration, got ${totalNominalMs}ms`
  );
});

test('keeps animating continuously while appReady is false until safety ceiling', () => {
  assert.equal(
    resolveNextSplashPhase({
      phase: 'animating',
      elapsedMs: 2400,
      appReady: false,
      prefersReducedMotion: false,
    }),
    'animating'
  );

  assert.equal(
    resolveNextSplashPhase({
      phase: 'animating',
      elapsedMs: TROPPA_SPLASH_TIMING.maxWaitMs,
      appReady: false,
      prefersReducedMotion: false,
    }),
    'revealing'
  );
});

test('waits for minimum sweep duration even when appReady is immediately true', () => {
  assert.equal(
    resolveNextSplashPhase({
      phase: 'animating',
      elapsedMs: 500,
      appReady: true,
      prefersReducedMotion: false,
    }),
    'animating'
  );

  assert.equal(computeRemainingSweepWaitMs(500, false), TROPPA_SPLASH_TIMING.minSweepMs - 500);

  assert.equal(
    resolveNextSplashPhase({
      phase: 'animating',
      elapsedMs: TROPPA_SPLASH_TIMING.minSweepMs,
      appReady: true,
      prefersReducedMotion: false,
    }),
    'revealing'
  );
});

test('honors reduced motion with a short, non-blocking reveal window', () => {
  assert.equal(
    computeRemainingSweepWaitMs(0, true),
    TROPPA_SPLASH_TIMING.reducedMotionMinMs
  );
  assert.equal(
    resolveNextSplashPhase({
      phase: 'animating',
      elapsedMs: TROPPA_SPLASH_TIMING.reducedMotionMinMs,
      appReady: true,
      prefersReducedMotion: true,
    }),
    'revealing'
  );
});

test('does not regress phases once revealing, exiting, or done', () => {
  for (const phase of ['revealing', 'exiting', 'done'] as const) {
    assert.equal(
      resolveNextSplashPhase({
        phase,
        elapsedMs: 0,
        appReady: false,
        prefersReducedMotion: false,
      }),
      phase
    );
  }
});
