//! Per-frame nanosecond hop timestamps (the waterfall breakdown inputs).

use serde::{Deserialize, Serialize};

/// Nanosecond timestamps for one frame's journey through the pipeline.
///
/// `0` means "hop not observed yet"; the relay fills fields as hops complete.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HopTimestamps {
    /// Relay ingest time.
    pub ingest_ns: u64,
    /// VAD end-of-speech decision time.
    pub vad_end_ns: u64,
    /// First LLM token time.
    pub first_token_ns: u64,
    /// First synthesized audio time.
    pub first_audio_ns: u64,
    /// Barge-in stop time.
    pub barge_in_stop_ns: u64,
}
