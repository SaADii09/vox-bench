/**
 * Hop-timestamp utilities for VoxBench TTFA waterfall.
 *
 * - deriveHopDurations: compute per-hop ms from HopTimestamps, null-safe on
 *   partial hops, plus total TTFA.
 * - classifyBand: categorize a hop duration into a BandClass (human-gap / gold /
 *   optimized / traditional / unknown).
 */

import { nsToMs } from "./utils";
import type { HopTimestamps as THopTimestamps } from "./types";

/** Per-hop duration result. */
export interface HopDurations {
  /** Relay ingest stamp (origin, always 0 ms). */
  ingest_ms: number;
  /** VAD end-of-speech duration in ms. */
  vad_ms: number | null;
  /** STT duration in ms (null when not separately measurable). */
  stt_ms: number | null;
  /** LLM first-token duration in ms. */
  llm_ms: number | null;
  /** TTS first-audio duration in ms. */
  tts_ms: number | null;
  /** Total TTFA from ingest to first audio in ms. */
  total_ms: number | null;
}

/** Nanosecond hop timestamps recorded by the relay / voice pipeline per turn
 * (see SPEC.md §1 and README "Data Flow"). `barge_in_stop_ns` is 0 when no
 * barge-in fired for the turn. */
export interface HopTimestamps {
  /** Relay ingest stamp for the first frame of the turn. */
  ingest_ns: number;
  /** VAD end-of-speech stamp. */
  vad_end_ns: number;
  /** LLM first-token stamp. */
  first_token_ns: number;
  /** TTS first-audio stamp. */
  first_audio_ns: number;
  /** Barge-in interruption stop stamp (0 when no barge-in fired). */
  barge_in_stop_ns: number;
}

/** Band classification for a TTFA duration in milliseconds. */
export type BandClass =
  | "human-gap"
  | "gold"
  | "optimized"
  | "traditional"
  | "unknown";

/** Reference bands (single source of truth, from README). */
export const BAND_REFERENCES = {
  /** ~200 ms human gap between speakers. */
  humanGapMs: 200,
  /** < 300 ms gold benchmark. */
  goldMs: 300,
  /** 400-600 ms p50 optimized 2025-2026 stacks. */
  optimizedRange: [400, 600],
  /** 1300-1600 ms traditional stack. */
  traditionalRange: [1300, 1600],
};

/**
 * Derive per-hop TTFA durations (ms) from a HopTimestamps record.
 * Null-safe: if any stamp needed for a hop is <= 0, that hop's ms is null.
 * Total TTFA is first_audio_ns - ingest_ns.
 */
export function deriveHopDurations(
  hops: THopTimestamps | null,
): HopDurations {
  if (!hops) {
    return {
      ingest_ms: 0,
      vad_ms: null,
      stt_ms: null,
      llm_ms: null,
      tts_ms: null,
      total_ms: null,
    };
  }

  const ingestMs = 0; // origin stamp
  const vadEnd = hops.vad_end_ns;
  const firstToken = hops.first_token_ns;
  const firstAudio = hops.first_audio_ns;

  // VAD hop: vad_end - ingest
  const vadMs =
    vadEnd > 0 ? nsToMs(vadEnd - hops.ingest_ns) : null;

  // STT hop: currently null (not separately stamped)
  const sttMs: number | null = null;

  // LLM First Token hop: first_token - vad_end (if both positive)
  const llmMs =
    firstToken > 0 && vadEnd > 0
      ? nsToMs(firstToken - vadEnd)
      : null;

  // TTS First Audio hop: first_audio - first_token (if both positive)
  const ttsMs =
    firstAudio > 0 && firstToken > 0
      ? nsToMs(firstAudio - firstToken)
      : null;

  // Total TTFA: first_audio - ingest
  const totalMs =
    firstAudio > 0 ? nsToMs(firstAudio - hops.ingest_ns) : null;

  return {
    ingest_ms: ingestMs,
    vad_ms: vadMs,
    stt_ms: sttMs,
    llm_ms: llmMs,
    tts_ms: ttsMs,
    total_ms: totalMs,
  };
}

/**
 * classifyBand - categorize a TTFA duration (ms) into a BandClass.
 * Uses the reference bands from BAND_REFERENCES (single source of truth).
 */
export function classifyBand(ms: number | null): BandClass {
  if (ms === null || !Number.isFinite(ms)) return "unknown";

  const { humanGapMs, goldMs, optimizedRange, traditionalRange } = BAND_REFERENCES;

  if (ms < humanGapMs) {
    return "gold";
  }
  if (ms < goldMs) {
    return "human-gap";
  }
  if (ms >= optimizedRange[0] && ms <= optimizedRange[1]) {
    return "optimized";
  }
  if (ms >= traditionalRange[0] && ms <= traditionalRange[1]) {
    return "traditional";
  }
  return "unknown";
}