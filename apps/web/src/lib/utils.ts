/** Convert a nanosecond timestamp/duration to milliseconds. */
export function nsToMs(ns: number): number {
  return ns / 1_000_000;
}

/** Format a millisecond value for the TTFA waterfall.
 * Always shows exactly one decimal place.
 */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return "— ms";
  return `${ms.toFixed(1)} ms`;
}

/** Clamp a number to the range [lo, hi]. */
export function clamp(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}