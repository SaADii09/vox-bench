//! 20ms PCM audio frame format and per-frame hop metadata.

use bytes::Bytes;
use serde::{Deserialize, Serialize};

/// Input sample rate in Hz.
pub const SAMPLE_RATE_HZ: u32 = 24_000;
/// Mono channel count.
pub const CHANNELS: u16 = 1;
/// Bits per sample (signed 16-bit little-endian PCM).
pub const BITS_PER_SAMPLE: u16 = 16;
/// Frame duration in milliseconds.
pub const FRAME_DURATION_MS: u32 = 20;
/// Samples per 20ms frame at 24kHz mono: `24_000 * 20 / 1000 = 480`.
pub const SAMPLES_PER_FRAME: usize = 480;
/// Bytes per 20ms frame (16-bit mono): `480 * 2 = 960`.
pub const BYTES_PER_FRAME: usize = 960;

/// Hop timestamps recorded alongside a frame.
///
/// Every field is optional: a frame observed before that hop stays `None`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct FrameMetadata {
    /// When the VAD finished its end-of-speech decision for this turn.
    pub vad_end_ns: Option<u64>,
    /// When the first LLM token arrived for this turn.
    pub first_token_ns: Option<u64>,
    /// When the first synthesized audio frame arrived for this turn.
    pub first_audio_ns: Option<u64>,
    /// When a barge-in stop was applied to this turn.
    pub barge_in_stop_ns: Option<u64>,
}

impl FrameMetadata {
    /// Empty metadata (all hops `None`).
    pub fn new() -> Self {
        Self::default()
    }
}

/// One 20ms PCM audio frame as carried over the wire.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AudioFrame {
    /// Monotonic per-session frame counter.
    pub sequence: u64,
    /// Raw PCM payload (`BYTES_PER_FRAME` bytes at rest).
    pub payload: Bytes,
    /// Relay ingest time in nanoseconds.
    pub ingest_ns: u64,
    /// Hop timestamps recorded alongside the payload.
    pub metadata: FrameMetadata,
}

impl AudioFrame {
    /// Builds a frame with empty hop metadata.
    pub fn new(sequence: u64, payload: Bytes, ingest_ns: u64) -> Self {
        Self {
            sequence,
            payload,
            ingest_ns,
            metadata: FrameMetadata::new(),
        }
    }
}
