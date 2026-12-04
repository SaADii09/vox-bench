//! Virtual voice sink: the offline stand-in for `voice-py`'s pipeline.
//!
//! The benchmark needs *reproducible* per-hop timings without any network
//! hop, so this sink replays the voice service's offline mock pipeline
//! in-process: an ingested frame sleeps through the VAD → STT → LLM → TTS
//! stages and emerges with the hop timestamps stamped on its metadata.
//!
//! It is selected per relay process through
//! [`crate::api::AppState::virtual_latencies`]; when that profile is `None`
//! the live connections keep the default [`crate::relay::voice_sink::OfflineEcho`]
//! loopback, so the Step 3 test suite is untouched.

use async_trait::async_trait;
use tokio::sync::mpsc;
use tokio::time::{sleep, Duration};

use crate::audio::AudioFrame;
use crate::relay::voice_sink::VoiceSink;

/// Per-stage latencies of the virtual (mock) voice pipeline, in milliseconds.
///
/// The defaults mirror `voice_py.config`'s offline mock settings, so a bench
/// run without keys configured measures the same hop budget the real service
/// uses in CI:
///
/// | field | env var | default |
/// |-------|---------|---------|
/// | [`vad_ms`](Self::vad_ms) | `MOCK_VAD_LATENCY_MS` | 50 |
/// | [`stt_ms`](Self::stt_ms) | `MOCK_STT_LATENCY_MS` | 100 |
/// | [`llm_ms`](Self::llm_ms) | `MOCK_LLM_LATENCY_MS` | 200 |
/// | [`tts_ms`](Self::tts_ms) | `MOCK_TTS_LATENCY_MS` | 150 |
///
/// The `llm_ms` half of the budget is accounted for *inside*
/// [`stt_ms`](Self::stt_ms): the offline mock has no separate LLM stage, so
/// [`VirtualLatencies::total_ms`] stays the sum of all four fields while
/// [`VoiceSink::send`] only sleeps `stt_ms + llm_ms` once.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct VirtualLatencies {
    /// End-of-speech decision latency (VAD stage).
    pub vad_ms: u64,
    /// Speech-to-text latency (STT stage).
    pub stt_ms: u64,
    /// LLM first-token latency (folded into the STT stage, see the type docs).
    pub llm_ms: u64,
    /// Speech synthesis latency (TTS stage, before the first audio frame).
    pub tts_ms: u64,
}

impl Default for VirtualLatencies {
    fn default() -> Self {
        Self {
            vad_ms: 50,
            stt_ms: 100,
            llm_ms: 200,
            tts_ms: 150,
        }
    }
}

impl VirtualLatencies {
    /// End-to-end mock-pipeline budget: `vad + stt + llm + tts`.
    ///
    /// This is the deterministic `first_audio_ns - ingest_ns` offset a frame
    /// acquires in [`VirtualVoiceSink::send`] — 500 ms with the defaults.
    pub fn total_ms(&self) -> u64 {
        self.vad_ms + self.stt_ms + self.llm_ms + self.tts_ms
    }
}

/// Hermetic mock pipeline: sleeps the configured stages, then stamps the hop
/// timestamps and forwards the frame to the session outbound channel.
///
/// It is otherwise identical to [`crate::relay::voice_sink::OfflineEcho`]:
/// the receiver half is drained by the `/ws/stream` send loop, so a frame that
/// streams in is mangled by chaos, delayed by the mock pipeline and written
/// back to the same client with its hop metadata.
#[derive(Debug, Clone)]
pub struct VirtualVoiceSink {
    tx: mpsc::UnboundedSender<AudioFrame>,
    latencies: VirtualLatencies,
}

impl VirtualVoiceSink {
    /// Wraps the outbound channel of one live session.
    pub fn new(tx: mpsc::UnboundedSender<AudioFrame>, latencies: VirtualLatencies) -> Self {
        Self { tx, latencies }
    }

    /// A sink with no live receiver: [`VoiceSink::send`] reports failure.
    ///
    /// This is the process default, so a mis-wired bench deployment fails
    /// loudly instead of silently swallowing audio frames.
    pub fn detached(latencies: VirtualLatencies) -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        drop(rx);
        Self { tx, latencies }
    }
}

#[async_trait]
impl VoiceSink for VirtualVoiceSink {
    async fn send(&self, mut frame: AudioFrame) -> anyhow::Result<()> {
        // Stage 1 — VAD: the turn is decided to be over.
        sleep_ms(self.latencies.vad_ms).await;
        let vad_end_ns = frame.ingest_ns + self.latencies.vad_ms * 1_000_000;

        // Stage 2 — STT + LLM: the offline mock has no separate LLM stage, so
        // the token stream arrives after both budgets have elapsed.
        sleep_ms(self.latencies.stt_ms + self.latencies.llm_ms).await;
        let first_token_ns =
            vad_end_ns + (self.latencies.stt_ms + self.latencies.llm_ms) * 1_000_000;

        // Stage 3 — TTS: the first synthesized frame leaves the pipeline.
        sleep_ms(self.latencies.tts_ms).await;
        let first_audio_ns = first_token_ns + self.latencies.tts_ms * 1_000_000;

        frame.metadata.vad_end_ns = Some(vad_end_ns);
        frame.metadata.first_token_ns = Some(first_token_ns);
        frame.metadata.first_audio_ns = Some(first_audio_ns);

        self.tx
            .send(frame)
            .map_err(|_| anyhow::anyhow!("virtual sink outbound channel closed"))
    }
}

/// Sleeps one pipeline stage; a zero-length stage is free.
///
/// `tokio::time::sleep(0)` completes immediately too, but skipping the await
/// keeps the zero-latency profile a genuine no-op for its stages.
async fn sleep_ms(ms: u64) {
    if ms > 0 {
        sleep(Duration::from_millis(ms)).await;
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use bytes::Bytes;

    use super::*;
    use crate::audio::BYTES_PER_FRAME;

    /// One 20ms PCM frame ingested at `ingest_ns`.
    fn frame(sequence: u64, ingest_ns: u64) -> AudioFrame {
        AudioFrame::new(
            sequence,
            Bytes::from(vec![0x5Au8; BYTES_PER_FRAME]),
            ingest_ns,
        )
    }

    #[test]
    fn defaults_mirror_voice_py_mock_latency_settings() {
        let latencies = VirtualLatencies::default();
        assert_eq!(latencies.vad_ms, 50, "MOCK_VAD_LATENCY_MS");
        assert_eq!(latencies.stt_ms, 100, "MOCK_STT_LATENCY_MS");
        assert_eq!(latencies.llm_ms, 200, "MOCK_LLM_LATENCY_MS");
        assert_eq!(latencies.tts_ms, 150, "MOCK_TTS_LATENCY_MS");
        assert_eq!(latencies.total_ms(), 500, "50 + 100 + 200 + 150");
    }

    // The sleeps are real wall-clock time (tokio's `test-util`/`start_paused`
    // feature is deliberately off), but the assertions are on the stamped hop
    // offsets, which are pure arithmetic — so the tests stay exact regardless
    // of scheduling.
    #[tokio::test]
    async fn default_profile_stamps_exact_hop_offsets() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let sink = VirtualVoiceSink::new(tx, VirtualLatencies::default());

        sink.send(frame(1, 1_000_000))
            .await
            .expect("frame survives the mock pipeline");

        let out = rx.recv().await.expect("forwarded frame");
        assert_eq!(out.sequence, 1);
        assert_eq!(out.payload.len(), BYTES_PER_FRAME, "payload is untouched");
        assert_eq!(
            out.metadata.vad_end_ns,
            Some(1_000_000 + 50_000_000),
            "vad end is ingest + 50 ms"
        );
        assert_eq!(
            out.metadata.first_token_ns,
            Some(1_000_000 + 350_000_000),
            "first token is vad end + stt (100) + llm (200)"
        );
        assert_eq!(
            out.metadata.first_audio_ns,
            Some(1_000_000 + 500_000_000),
            "first audio is first token + 150 ms"
        );
        assert_eq!(
            out.metadata.first_audio_ns.unwrap_or_default() - out.ingest_ns,
            500_000_000,
            "TTFA offset equals the 500 ms default budget"
        );
        assert_eq!(
            out.metadata.barge_in_stop_ns, None,
            "the virtual pipeline never writes a barge-in stop"
        );
    }

    #[tokio::test]
    async fn zero_latencies_stamp_the_ingest_time() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let zero = VirtualLatencies {
            vad_ms: 0,
            stt_ms: 0,
            llm_ms: 0,
            tts_ms: 0,
        };
        let sink = VirtualVoiceSink::new(tx, zero);
        assert_eq!(zero.total_ms(), 0, "a free profile costs nothing");

        sink.send(frame(9, 777_000))
            .await
            .expect("zero-latency profile forwards");

        let out = rx.recv().await.expect("forwarded frame");
        assert_eq!(
            out.metadata.vad_end_ns,
            Some(777_000),
            "no VAD stage to wait for"
        );
        assert_eq!(
            out.metadata.first_token_ns,
            Some(777_000),
            "no STT + LLM stage to wait for"
        );
        assert_eq!(
            out.metadata.first_audio_ns,
            Some(777_000),
            "no TTS stage to wait for"
        );
        assert_eq!(out.sequence, 9);
    }

    #[tokio::test]
    async fn custom_latencies_are_additive() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let latencies = VirtualLatencies {
            vad_ms: 5,
            stt_ms: 7,
            llm_ms: 11,
            tts_ms: 13,
        };
        let sink = VirtualVoiceSink::new(tx, latencies);

        sink.send(frame(2, 4_000_000))
            .await
            .expect("custom profile forwards");

        let out = rx.recv().await.expect("forwarded frame");
        assert_eq!(
            out.metadata.vad_end_ns,
            Some(4_000_000 + 5_000_000),
            "5 ms VAD"
        );
        assert_eq!(
            out.metadata.first_token_ns,
            Some(4_000_000 + 5_000_000 + 18_000_000),
            "7 ms STT + 11 ms LLM"
        );
        assert_eq!(
            out.metadata.first_audio_ns,
            Some(4_000_000 + 5_000_000 + 18_000_000 + 13_000_000),
            "13 ms TTS"
        );
        assert_eq!(latencies.total_ms(), 36, "5 + 7 + 11 + 13");
    }

    #[tokio::test]
    async fn virtual_sink_works_as_a_dyn_trait_object() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let (proxy_tx, mut proxy_rx) = mpsc::unbounded_channel::<Arc<dyn VoiceSink>>();

        let sink: Arc<dyn VoiceSink> =
            Arc::new(VirtualVoiceSink::new(tx, VirtualLatencies::default()));
        proxy_tx
            .send(sink)
            .expect("sink handed to the task boundary");

        let received = proxy_rx.recv().await.expect("sink crossed the channel");
        received
            .send(frame(3, 2_000_000))
            .await
            .expect("dyn dispatch survives the round trip");

        let out = rx.recv().await.expect("forwarded frame");
        assert_eq!(out.sequence, 3);
        assert_eq!(
            out.metadata.first_audio_ns.unwrap_or_default() - out.ingest_ns,
            500_000_000,
            "the default profile still applies behind the trait object"
        );
    }

    #[tokio::test]
    async fn detached_sink_reports_closed_channel() {
        let sink = VirtualVoiceSink::detached(VirtualLatencies::default());
        let error = sink
            .send(frame(7, 1_000_000))
            .await
            .expect_err("no outbound target");
        assert!(
            error.to_string().contains("outbound channel closed"),
            "unexpected error: {error}"
        );
    }
}
