/**
 * WaterfallLegend — labels for the dashed ghost bars and reference bands
 * in the TTFA waterfall.  All text explicitly says "ref" to make clear these
 * are reference targets from the README, not live measurements.
 */
import { BAND, BAND_LABELS, getBandLabel } from "@/lib/band-refs";

export interface WaterfallLegendProps {
  /** Measured total TTFA in ms, or null if not available. */
  totalMs: number | null;
}

/** Render the legend below the waterfall waterfall. */
export default function WaterfallLegend({ totalMs }: WaterfallLegendProps) {
  const humanGapLabel = getBandLabel(totalMs);

  const optimizedMin = BAND.optimizedRange[0];
  const optimizedMax = BAND.optimizedRange[1];
  const traditionalMin = BAND.traditionalRange[0];
  const traditionalMax = BAND.traditionalRange[1];

  const optimizedLabel =
    totalMs !== null && totalMs >= optimizedMin && totalMs <= optimizedMax
      ? BAND_LABELS.optimized
      : null;
  const traditionalLabel =
    totalMs !== null && totalMs >= traditionalMin && totalMs <= traditionalMax
      ? BAND_LABELS.traditional
      : null;

  // Gold label: shown when totalMs < 300ms (gold benchmark)
  const goldLabel = totalMs !== null && totalMs < BAND.goldMs
    ? BAND_LABELS[BAND.goldMs]
    : null;

  return (
    <div className="waterfall__legend">
      <span className="waterfall__legend-item">
        <span className="waterfall__legend-symbol">—</span>
        <span className="waterfall__legend-desc">
          Total TTFA{" "}
          {totalMs !== null ? `${formatMs(totalMs)}` : "—"} {"(ref)"}
        </span>
      </span>
      {humanGapLabel && (
        <span className="waterfall__legend-item">
          <span className="waterfall__legend-symbol">≈</span>
          <span className="waterfall__legend-desc">{humanGapLabel}</span>
        </span>
      )}
      {goldLabel && (
        <span className="waterfall__legend-item">
          <span className="waterfall__legend-symbol">✦</span>
          <span className="waterfall__legend-desc">{goldLabel}</span>
        </span>
      )}
      {optimizedLabel && (
        <span className="waterfall__legend-item">
          <span className="waterfall__legend-symbol">▲</span>
          <span className="waterfall__legend-desc">{optimizedLabel}</span>
        </span>
      )}
      {traditionalLabel && (
        <span className="waterfall__legend-item">
          <span className="waterfall__legend-symbol">▍</span>
          <span className="waterfall__legend-desc">{traditionalLabel}</span>
        </span>
      )}
    </div>
  );
}

/** Format ms for legend display. */
function formatMs(ms: number): string {
  if (Math.abs(ms) >= 100) return `${Math.round(ms)} ms`;
  if (Math.abs(ms) >= 10) return `${ms.toFixed(1)} ms`;
  return `${ms.toFixed(2)} ms`;
}