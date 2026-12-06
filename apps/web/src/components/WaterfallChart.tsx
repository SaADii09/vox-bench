"use client";

import { useEffect, useRef } from "react";
import type { HopTimestamps } from "@/lib/types";
import { formatMs, nsToMs } from "@/lib/utils";

/**
 * Build a canvas-usable `rgba(...)` string from a hex token and an alpha value.
 * A token that does not parse as hex is returned unchanged — canvases also
 * accept `rgba()`/color-mix inputs directly.
 */
function withAlpha(token: string, alpha: number): string {
  const hex = token.trim().replace(/^#/, "");
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((c) => c + c)
          .join("")
      : hex;
  if (full.length !== 6 || !/^[0-9a-fA-F]{6}$/.test(full)) return token;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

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
/** Combined reference for the summary's STT+LLM slot: the offline mock folds
 * the LLM budget into the STT stage, so the bar carries both (ref 100-150 ms
 * STT + ref 150-300 ms LLM).
 */
const REFERENCE_STT_LLM = "ref ~250-450 ms";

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
 * Canvas column widths (CSS px). The label column hugs the left edge of every
 * row; the value column is the right-hand band the per-row metric strings are
 * right-aligned into. At narrow widths both shrink so the bar channel and the
 * value text always fit inside the canvas instead of colliding or clipping.
 */
const LABEL_WIDTH = 116;
const VALUE_WIDTH = 108;
/** Below this canvas width (CSS px) the columns shrink and values drop to 11px. */
const NARROW_CANVAS_WIDTH = 480;

/**
 * Compact row labels below the narrow-canvas breakpoint. The full names are
 * unchanged from ≥480px; at 375px the 84px label column would clip the two
 * 15-character names mid-token ("LLM First T…"), so they abbreviate to whole
 * tokens — unambiguous in an instrument whose vocabulary is already VAD/STT/
 * LLM/TTS. Everything else fits the column at 12px as-is.
 */
const COMPACT_LABELS: Record<string, string> = {
  "LLM First Token": "LLM 1st",
  "TTS First Audio": "TTS 1st",
};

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

/** One-line textual twin of the canvas, for humans and browser tests alike. */
interface TurnSummary {
  /** True once every hop of the turn is a real measurement. */
  measured: boolean;
  /** Summary text: measured numbers, or "ref"-prefixed reference bands. */
  text: string;
}

/**
 * Build the summary line from the same derivation the bars use, so the two can
 * never disagree. Without a complete turn the reference bands are shown
 * instead — each one already prefixed "ref" so a reference can never read as a measurement.
 */
function summarizeTurn(hops: HopTimestamps | null): TurnSummary {
  const { bars, totalMs } = deriveHopBars(hops);
  const vad = bars.find((bar) => bar.label === "VAD")?.ms ?? null;
  const sttLlm = bars.find((bar) => bar.label === "LLM First Token")?.ms ?? null;
  const tts = bars.find((bar) => bar.label === "TTS First Audio")?.ms ?? null;
  if (totalMs === null || vad === null || sttLlm === null || tts === null) {
    return {
      measured: false,
      text:
        `TTFA ${REFERENCE_TOTAL_LABEL} · VAD ${REFERENCE_VAD} · ` +
        `STT+LLM ${REFERENCE_STT_LLM} · TTS ${REFERENCE_TTS}`,
    };
  }
  return {
    measured: true,
    text:
      `TTFA ${formatMs(totalMs)} · VAD ${vad.toFixed(1)} · ` +
      `STT+LLM ${sttLlm.toFixed(1)} · TTS ${tts.toFixed(1)} (measured)`,
  };
}

/**
 * Per-hop TTFA waterfall. With no live turn it renders dashed ghost bars sized
 * to the published reference midpoints (clearly labelled as references) plus
 * the total-TTFA reference label; measured bars replace them turn by turn once
 * the relay and voice pipelines emit hop timestamps.
 *
 * A canvas cannot be asserted by a browser test, so the same numbers are also
 * rendered as a visible summary line below it (`data-testid="waterfall-summary"`)
 * with `data-measured="true|false"`. Before the first measured turn the
 * summary shows the published reference bands — every value prefixed "ref" —
 * so a reference can never read as a measurement.
 */
export default function WaterfallChart({
  hops,
  turnCount = 0,
}: {
  hops: HopTimestamps | null;
  /** Fully stamped turns received so far (drives `data-frames`). */
  turnCount?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Resolve token values from the document root once per effect tick.
    const style = window.getComputedStyle(document.documentElement);
    const accent = style.getPropertyValue("--vx-accent").trim();
    const muted = style.getPropertyValue("--vx-muted").trim();
    const mutedDim = withAlpha(muted, 0.6);
    const mutedBright = withAlpha(muted, 0.92);
    const text = style.getPropertyValue("--vx-text").trim();
    // Canvas font shorthands do NOT resolve CSS custom properties — read the
    // family next/font installed on the root and build a real family string.
    const mono =
      style.getPropertyValue("--font-mono").trim() ||
      'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

    const draw = (): void => {
      const { bars, totalMs } = deriveHopBars(hops);
      const dpr = window.devicePixelRatio || 1;
      const cssWidth = canvas.clientWidth || 320;
      const cssHeight = 34 + bars.length * 30 + 8;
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
      // Derive the columns from the real canvas width: at 375 px the shell
      // padding leaves ≈343 CSS px, and 84 + 62 + 12 still leaves ≈185 px of
      // bar channel, while "300.0 ms" at 11px mono ≈54 px fits inside 62 px.
      const labelW = cssWidth < NARROW_CANVAS_WIDTH ? 84 : LABEL_WIDTH;
      const valueW = cssWidth < NARROW_CANVAS_WIDTH ? 62 : VALUE_WIDTH;
      const valueFont =
        cssWidth < NARROW_CANVAS_WIDTH
          ? `11px ${mono}`
          : `12px ${mono}`;
      const maxBarWidth = Math.max(40, cssWidth - labelW - valueW - 12);

      // Header: total TTFA label (live value, or explicit reference text).
      ctx.textBaseline = "middle";
      ctx.font = `600 12px ${mono}`;
      ctx.textAlign = "left";
      ctx.fillStyle = text;
      ctx.fillText("Total TTFA", cssWidth < NARROW_CANVAS_WIDTH ? labelW : 116, 12);
      ctx.textAlign = "right";
      ctx.fillStyle
        = totalMs === null
          ? mutedDim
          : mutedBright;
      ctx.fillText(
        totalMs === null ? `— (${REFERENCE_TOTAL_LABEL})` : formatMs(totalMs),
        cssWidth - 8,
        12,
      );

      bars.forEach((bar, index) => {
        const y = 34 + index * 30;
        const barY = y + (30 - 12) / 2;
        const live = bar.ms !== null;

        ctx.textAlign = "left";
        ctx.font = `12px ${mono}`;
        ctx.fillStyle = text;
        const rowLabel =
          cssWidth < NARROW_CANVAS_WIDTH
            ? (COMPACT_LABELS[bar.label] ?? bar.label)
            : bar.label;
        ctx.fillText(rowLabel, 4, y + 30 / 2);

        if (live && bar.ms !== null) {
          const width = Math.max(2, (bar.ms / scale) * maxBarWidth);
          ctx.fillStyle = accent;
          ctx.fillRect(labelW, barY, width, 12);
          ctx.textAlign = "right";
          ctx.fillStyle = text;
          ctx.font = valueFont;
          ctx.fillText(formatMs(bar.ms), cssWidth - 8, y + 30 / 2);
        } else {
          // Ghost bar sized to the published reference midpoint (if any) —
          // dashed + dim so it can never read as a measurement.
          const mid = REFERENCE_MID[bar.label];
          if (mid !== undefined) {
            const width = Math.max(2, (mid / REFERENCE_TOTAL_MS) * maxBarWidth);
            ctx.save();
            ctx.setLineDash([4, 3]);
            ctx.strokeStyle = muted;
            ctx.strokeRect(labelW, barY, width, 12);
            ctx.restore();
          }
          ctx.textAlign = "right";
          ctx.fillStyle = muted;
          ctx.fillText(bar.reference, cssWidth - 8, y + 30 / 2);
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

  const summary = summarizeTurn(hops);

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
      <p
        className="waterfall__summary"
        data-testid="waterfall-summary"
        data-measured={summary.measured ? "true" : "false"}
        data-frames={turnCount}
      >
        {summary.text}
      </p>
      <p className="panel__hint">
        Dashed ghost bars are published reference targets from the README, not measurements.
        Live per-hop bars appear as relay hop timestamps arrive for each streamed turn.
      </p>
    </div>
  );
}