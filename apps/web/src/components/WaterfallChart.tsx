"use client";

import { useEffect, useRef } from "react";
import type { HopTimestamps } from "@/lib/types";
import { formatMs, nsToMs } from "@/lib/utils";

/**
 * Published per-hop reference targets — README §"Published Internet Benchmark
 * Reference". These are STATIC LABELS describing the reference band only; they
 * are never shown as measured values.
 */
const REFERENCE_VAD = "ref ~50-100 ms";
const REFERENCE_STT = "ref ~100-150 ms";
const REFERENCE_LLM = "ref ~150-300 ms";
const REFERENCE_TTS = "ref ~100-200 ms";
/** Reference midpoints (ms) used to size the dashed ghost bars. */
const REFERENCE_MID: Record<string, number> = {
  VAD: 75,
  STT: 125,
  "LLM First Token": 225,
  "TTS First Audio": 150,
};
/** Reference total (ms) — README: 400-600 ms p50 for optimized 2025-2026 stacks. */
const REFERENCE_TOTAL_MS = 500;
const REFERENCE_TOTAL_LABEL = "ref 400-600 ms p50 (<300 ms gold)";

interface HopBar {
  label: string;
  /** Measured duration in ms; null means the hop is not measurable yet. */
  ms: number | null;
  /** Static reference/target note — never a measurement. */
  reference: string;
}

const PLACEHOLDER_BARS: HopBar[] = [
  { label: "Relay Ingest", ms: null, reference: "origin stamp" },
  { label: "VAD", ms: null, reference: REFERENCE_VAD },
  { label: "STT", ms: null, reference: REFERENCE_STT },
  { label: "LLM First Token", ms: null, reference: REFERENCE_LLM },
  { label: "TTS First Audio", ms: null, reference: REFERENCE_TTS },
  { label: "Relay Egress", ms: null, reference: "not yet stamped" },
];

/**
 * Derive the per-hop waterfall bars from a recorded turn.
 *
 * The relay currently records four stamps (ingest → vad_end → first_token →
 * first_audio); Steps 2-3 add dedicated STT-end and relay-egress stamps. Until
 * then the vad_end → first_token window is attributed to the LLM First Token
 * bar (it still contains the STT hop) and Relay Egress stays unmeasured — the
 * gap is surfaced honestly instead of being split by guesswork.
 */
export function deriveHopBars(hops: HopTimestamps | null): {
  bars: HopBar[];
  totalMs: number | null;
} {
  if (
    !hops ||
    ![hops.ingest_ns, hops.vad_end_ns, hops.first_token_ns, hops.first_audio_ns].every(
      (value) => value > 0,
    )
  ) {
    return { bars: PLACEHOLDER_BARS, totalMs: null };
  }
  return {
    bars: [
      { label: "Relay Ingest", ms: 0, reference: "origin stamp" },
      { label: "VAD", ms: nsToMs(hops.vad_end_ns - hops.ingest_ns), reference: REFERENCE_VAD },
      { label: "STT", ms: null, reference: REFERENCE_STT },
      {
        label: "LLM First Token",
        ms: nsToMs(hops.first_token_ns - hops.vad_end_ns),
        reference: REFERENCE_LLM,
      },
      {
        label: "TTS First Audio",
        ms: nsToMs(hops.first_audio_ns - hops.first_token_ns),
        reference: REFERENCE_TTS,
      },
      { label: "Relay Egress", ms: null, reference: "not yet stamped" },
    ],
    totalMs: nsToMs(hops.first_audio_ns - hops.ingest_ns),
  };
}

const ROW_HEIGHT = 30;
const HEADER_HEIGHT = 34;
const LABEL_WIDTH = 116;
const VALUE_WIDTH = 108;

/**
 * Per-hop TTFA waterfall. With no live turn it renders dashed ghost bars sized
 * to the published reference midpoints (clearly labelled as references) plus
 * the total-TTFA reference label; measured bars replace them turn by turn once
 * the relay and voice pipelines emit hop timestamps.
 */
export default function WaterfallChart({ hops }: { hops: HopTimestamps | null }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = (): void => {
      const { bars, totalMs } = deriveHopBars(hops);
      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth || 320;
      const cssHeight = HEADER_HEIGHT + bars.length * ROW_HEIGHT + 8;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      const pixelWidth = Math.max(1, Math.floor(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.floor(cssHeight * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const measured = bars
        .map((bar) => bar.ms)
        .filter((ms): ms is number => ms !== null && ms > 0);
      const scale = Math.max(totalMs ?? 0, ...measured, 1);
      const maxBarWidth = Math.max(40, cssWidth - LABEL_WIDTH - VALUE_WIDTH - 12);

      // Header: total TTFA label (live value, or explicit reference text).
      ctx.textBaseline = "middle";
      ctx.font = "600 12px ui-monospace, Menlo, Consolas, monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(230, 237, 243, 0.92)";
      ctx.fillText("Total TTFA", LABEL_WIDTH, 12);
      ctx.textAlign = "right";
      ctx.fillStyle = totalMs === null ? "rgba(230, 237, 243, 0.6)" : "#4cc2ff";
      ctx.fillText(
        totalMs === null ? `— (${REFERENCE_TOTAL_LABEL})` : formatMs(totalMs),
        cssWidth - 8,
        12,
      );

      bars.forEach((bar, index) => {
        const y = HEADER_HEIGHT + index * ROW_HEIGHT;
        const barY = y + (ROW_HEIGHT - 12) / 2;
        const live = bar.ms !== null;

        ctx.textAlign = "left";
        ctx.font = "12px ui-monospace, Menlo, Consolas, monospace";
        ctx.fillStyle = live ? "rgba(230, 237, 243, 0.92)" : "rgba(230, 237, 243, 0.6)";
        ctx.fillText(bar.label, 4, y + ROW_HEIGHT / 2);

        if (live && bar.ms !== null) {
          const width = Math.max(2, (bar.ms / scale) * maxBarWidth);
          ctx.fillStyle = "#4cc2ff";
          ctx.fillRect(LABEL_WIDTH, barY, width, 12);
          ctx.textAlign = "right";
          ctx.fillStyle = "rgba(230, 237, 243, 0.92)";
          ctx.fillText(formatMs(bar.ms), cssWidth - 8, y + ROW_HEIGHT / 2);
        } else {
          // Ghost bar sized to the published reference midpoint (if any) —
          // dashed + dim so it can never read as a measurement.
          const mid = REFERENCE_MID[bar.label];
          if (mid !== undefined) {
            const width = Math.max(2, (mid / REFERENCE_TOTAL_MS) * maxBarWidth);
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = "rgba(139, 152, 169, 0.55)";
            ctx.strokeRect(LABEL_WIDTH, barY, width, 12);
            ctx.restore();
          }
          ctx.textAlign = "right";
          ctx.fillStyle = "rgba(139, 152, 169, 0.85)";
          ctx.fillText(bar.reference, cssWidth - 8, y + ROW_HEIGHT / 2);
        }
      });
    };

    draw();

    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = requestAnimationFrame(draw);
    });
    observer.observe(canvas);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frameRef.current);
    };
  }, [hops]);

  return (
    <div className="waterfall">
      <canvas
        ref={canvasRef}
        className="waterfall__canvas"
        data-testid="waterfall-canvas"
        role="img"
        aria-label={
          hops
            ? "Per-hop TTFA waterfall with live measured bars"
            : "Per-hop TTFA waterfall awaiting the first turn; dashed ghost bars show published reference targets only"
        }
      />
      <p className="panel__hint">
        Dashed ghost bars are published reference targets from the README, not measurements.
        Live per-hop bars appear once relay/voice hop timestamps arrive (Steps 2-3).
      </p>
    </div>
  );
}