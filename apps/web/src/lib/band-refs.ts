/**
 * Single source of truth for reference bands used throughout the VoxBench UI.
 *
 * All values are derived from README.md "Published Internet Benchmark Reference"
 * and the 2025-2026 stack measurements.  Every label that appears in the UI
 * explicitly says "ref" so measured values are never confused with reference
 * bands.
 */
export const BAND = {
  /** ~200 ms human gap between speakers (reference only). */
  humanGapMs: 200,
  /** < 300 ms gold benchmark (reference only). */
  goldMs: 300,
  /** 400-600 ms p50 optimized 2025-2026 stacks (reference only). */
  optimizedRange: [400, 600],
  /** 1300-1600 ms traditional stack (reference only). */
  traditionalRange: [1300, 1600],
  /** Total TTFA reference label: "ref 400-600 ms p50 (<300 ms gold)". */
  totalReferenceLabel: "ref 400-600 ms p50 (<300 ms gold)",
  /** Human-gap reference label. */
  humanGapLabel: "ref ~200 ms",
  /** Gold reference label. */
  goldLabel: "ref <300 ms",
};

/** Human-readable band labels for UI display (all prefixed with "ref" to
 * indicate they are reference targets, not measurements). */
export const BAND_LABELS = {
  [BAND.humanGapMs]: BAND.humanGapLabel,
  [BAND.goldMs]: BAND.goldLabel,
  optimized: "ref 400-600 ms p50",
  traditional: "ref 1300-1600 ms traditional",
};

/** Return the band label for a given duration (ms), or null if the duration
 * falls outside all reference bands. */
export function getBandLabel(ms: number | null): string | null {
  if (ms === null || !Number.isFinite(ms)) return null;
  if (ms < BAND.goldMs) return BAND_LABELS[BAND.humanGapMs] ?? null;
  if (ms < BAND.optimizedRange[0]) return BAND.goldLabel;
  if (ms <= BAND.optimizedRange[1]) return BAND_LABELS.optimized;
  if (ms <= BAND.traditionalRange[1]) return BAND_LABELS.traditional;
  return null;
}