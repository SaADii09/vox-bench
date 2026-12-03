/**
 * Shared wire/display types for the VoxBench dashboard.
 *
 * These mirror the contracts implemented by services/relay-rs (Rust) and
 * services/voice-py (Python). All timestamps are nanoseconds.
 */

/** Exactly one frame of 20 ms PCM audio: 24 kHz, 16-bit mono. */
export const AUDIO_FRAME_SAMPLES = 480;
/** Raw wire size of one 20 ms PCM frame: 480 samples * 2 bytes. */
export const AUDIO_FRAME_BYTES = 960;

/**
 * Nanosecond hop timestamps recorded by the relay / voice pipeline per turn
 * (see SPEC.md §1 and README "Data Flow"). `barge_in_stop_ns` is 0 when no
 * barge-in fired for the turn.
 */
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

/** Deterministic chaos-injection knobs (mirror of relay `ChaosConfig`). */
export interface ChaosConfig {
  /** Extra one-way delay injected per frame, in milliseconds (0–500). */
  jitter_ms: number;
  /** Fraction of frames dropped, in percent (0–15). */
  packet_loss_pct: number;
  /** Whether barge-in kill injection is active. */
  barge_in_enabled: boolean;
  /** Seeded RNG seed — same seed ⇒ reproducible runs. */
  seed: number;
}

/** Default deterministic chaos seed used by the dashboard stub controls. */
export const DEFAULT_CHAOS_SEED = 0xc0ffee;

/**
 * One inbound audio frame received over the relay WebSocket.
 * `samples` holds the 16-bit PCM samples of a 20 ms frame.
 */
export interface AudioFrame {
  /** Monotonic sequence number, gaps indicate dropped frames. */
  seq: number;
  /** Relay ingest stamp (nanoseconds). */
  ingest_ns: number;
  /** Raw 16-bit PCM samples (480 samples / 960 bytes for a 20 ms frame). */
  samples: number[];
}

/** Connection status of the relay WebSocket client. */
export type RelayStatus = "idle" | "connecting" | "open" | "closed" | "error";