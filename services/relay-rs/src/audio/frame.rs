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

/// Number of binary PCM frames between two `HopTimestamps` metadata frames.
///
/// The relay's send loop alternates one binary frame per JSON metadata frame
/// at this cadence, so `1` means "metadata follows every PCM frame".
pub const METADATA_INTERVAL: usize = 1;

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_constants_coherence() {
        assert_eq!(SAMPLE_RATE_HZ, 24_000);
        assert_eq!(CHANNELS, 1);
        assert_eq!(BITS_PER_SAMPLE, 16);
        assert_eq!(FRAME_DURATION_MS, 20);

        // 24_000 Hz * 20 ms = 480 samples.
        let expected_samples = SAMPLE_RATE_HZ as usize * FRAME_DURATION_MS as usize / 1_000;
        assert_eq!(SAMPLES_PER_FRAME, expected_samples);
        assert_eq!(SAMPLES_PER_FRAME, 480);

        // 480 samples * 2 bytes * 1 channel = 960 bytes.
        let bytes_per_sample = BITS_PER_SAMPLE as usize / 8;
        assert_eq!(
            BYTES_PER_FRAME,
            SAMPLES_PER_FRAME * bytes_per_sample * CHANNELS as usize
        );
        assert_eq!(BYTES_PER_FRAME, 960);

        let metadata = FrameMetadata::new();
        assert_eq!(metadata, FrameMetadata::default());
        assert_eq!(metadata.vad_end_ns, None);
    }

    #[test]
    fn frame_serde_roundtrip() {
        let payload = Bytes::from(vec![0x5Au8; BYTES_PER_FRAME]);
        let mut frame = AudioFrame::new(7, payload, 1_000_000);
        frame.metadata.vad_end_ns = Some(1_100_000);
        frame.metadata.first_token_ns = Some(1_120_000);
        frame.metadata.first_audio_ns = Some(1_250_000);
        frame.metadata.barge_in_stop_ns = None;

        let json = serde_json::to_string(&frame).expect("serialize AudioFrame");
        let back: AudioFrame = serde_json::from_str(&json).expect("deserialize AudioFrame");
        assert_eq!(frame, back);
        assert_eq!(back.payload.len(), BYTES_PER_FRAME);
        assert_eq!(back.sequence, 7);
        assert_eq!(back.ingest_ns, 1_000_000);

        // FrameMetadata survives the same round trip standalone.
        let meta_json = serde_json::to_string(&frame.metadata).expect("serialize FrameMetadata");
        let meta_back: FrameMetadata =
            serde_json::from_str(&meta_json).expect("deserialize FrameMetadata");
        assert_eq!(frame.metadata, meta_back);
        assert_eq!(
            meta_back,
            FrameMetadata {
                vad_end_ns: Some(1_100_000),
                first_token_ns: Some(1_120_000),
                first_audio_ns: Some(1_250_000),
                barge_in_stop_ns: None,
            }
        );
    }

    #[test]
    fn frame_payload_length_guard() {
        // Canonical size is accepted and preserved.
        let exact = AudioFrame::new(0, Bytes::from(vec![0u8; BYTES_PER_FRAME]), 42);
        assert_eq!(exact.payload.len(), BYTES_PER_FRAME);

        // Short, empty and oversized payloads stay distinguishable by length,
        // so callers must guard `payload.len()` against BYTES_PER_FRAME.
        for len in [0usize, BYTES_PER_FRAME - 1, BYTES_PER_FRAME + 1] {
            let frame = AudioFrame::new(1, Bytes::from(vec![0xABu8; len]), 42);
            assert_eq!(frame.payload.len(), len);
            assert_ne!(frame.payload.len(), BYTES_PER_FRAME);
        }

        // Truncation is detectable after a round trip too.
        let truncated = AudioFrame::new(2, Bytes::from(vec![0xABu8; 10]), 0);
        let json = serde_json::to_string(&truncated).expect("serialize short frame");
        let back: AudioFrame = serde_json::from_str(&json).expect("deserialize short frame");
        assert_eq!(back.payload.len(), 10);
        assert_ne!(back.payload.len(), BYTES_PER_FRAME);
    }
}
