//! Integration test stub for `relay-rs`.
//!
//! Per the Step 1 scaffold plan this file is empty of real tests; Step 2 adds
//! the unit suite (>= 12 tests). Until then it only guards the public audio
//! frame constants against drift.

use relay_rs::audio;

/// The 20ms frame constants must stay coherent (24kHz * 20ms * 2 bytes).
#[test]
fn audio_frame_constants_stay_coherent() {
    assert_eq!(audio::SAMPLE_RATE_HZ, 24_000);
    assert_eq!(audio::SAMPLES_PER_FRAME, 480);
    assert_eq!(audio::BYTES_PER_FRAME, 960);
    assert_eq!(audio::BYTES_PER_FRAME, audio::SAMPLES_PER_FRAME * 2);
    assert_eq!(audio::CHANNELS, 1);
    assert_eq!(audio::BITS_PER_SAMPLE, 16);
    assert_eq!(audio::FRAME_DURATION_MS, 20);
}
