/** Convert a nanosecond timestamp/duration to milliseconds. */
export function nsToMs(ns: number): number {
  return ns / 1_000_000;
}

/** Format a millisecond value for the TTFA waterfall.
 * Shows 0 decimals for >= 100 ms, 1 decimal for >= 10 ms, 2 below that.
 */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  if (Math.abs(ms) >= 100) return `${Math.round(ms)} ms`;
  if (Math.abs(ms) >= 10) return `${ms.toFixed(1)} ms`;
  return `${ms.toFixed(2)} ms`;
}

/** Clamp a number to the range [lo, hi]. */
export function clamp(value: number, lo: number, hi: number): number {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}