//! Voice sink: where an ingested frame goes after the relay's chaos stage.
//!
//! Two implementations cover the whole benchmark matrix:
//!
//! * [`OfflineEcho`] (Step 3, the default) — the hermetic loopback: each
//!   frame is pushed straight back into the owning session's outbound
//!   channel, so a client that streams in receives its own chaos-mangled
//!   stream. Nothing leaves the process, which is what keeps CI, the
//!   benchmark harness and the packet-loss assertions fully deterministic.
//! * `LiveVoiceSink` (Step 5 TODO) — forwards frames over
//!   `tokio-tungstenite` to `voice-py`'s `/v1/stream/ws` and returns the
//!   synthesized audio / token stream to the relay. It swaps in through
//!   [`crate::api::AppState::voice_sink`]; the trait signature is identical,
//!   so nothing downstream of the sink has to change.
//!
//! The trait is `async` and `dyn`-compatible (`async_trait`) so
//! `AppState` can hold one `Arc<dyn VoiceSink>` for the whole process.

use async_trait::async_trait;
use tokio::sync::mpsc;

use crate::audio::AudioFrame;

/// Outbound destination for relayed audio frames.
///
/// The `Debug` supertrait keeps [`crate::api::AppState`] derivable while it
/// carries one sink per process.
#[async_trait]
pub trait VoiceSink: Send + Sync + std::fmt::Debug {
    /// Forwards one frame; an error means the frame could not be delivered.
    async fn send(&self, frame: AudioFrame) -> anyhow::Result<()>;
}

/// Hermetic in-process loopback: forwards frames to the session outbound tx.
///
/// The receiver half is drained by the `/ws/stream` send loop, which writes
/// the PCM payload (and its hop metadata) back to the client.
#[derive(Debug, Clone)]
pub struct OfflineEcho {
    tx: mpsc::UnboundedSender<AudioFrame>,
}

impl OfflineEcho {
    /// Wraps the outbound channel of one live session.
    pub fn new(tx: mpsc::UnboundedSender<AudioFrame>) -> Self {
        Self { tx }
    }

    /// A sink with no live receiver: [`VoiceSink::send`] reports failure.
    ///
    /// This is the process default, so a mis-wired deployment fails loudly
    /// instead of silently swallowing audio frames.
    pub fn detached() -> Self {
        let (tx, rx) = mpsc::unbounded_channel();
        drop(rx);
        Self { tx }
    }
}

#[async_trait]
impl VoiceSink for OfflineEcho {
    async fn send(&self, frame: AudioFrame) -> anyhow::Result<()> {
        self.tx
            .send(frame)
            .map_err(|_| anyhow::anyhow!("offline-echo loopback channel closed"))
    }
}

#[cfg(test)]
mod tests {
    use bytes::Bytes;

    use super::*;
    use crate::audio::BYTES_PER_FRAME;

    fn frame(sequence: u64) -> AudioFrame {
        AudioFrame::new(sequence, Bytes::from(vec![0x5Au8; BYTES_PER_FRAME]), 1_000)
    }

    #[tokio::test]
    async fn offline_echo_loops_frame_back() {
        let (tx, mut rx) = mpsc::unbounded_channel();
        let sink = OfflineEcho::new(tx);

        sink.send(frame(1)).await.expect("loopback ack");
        sink.send(frame(2)).await.expect("loopback ack");

        let first = rx.recv().await.expect("first frame");
        let second = rx.recv().await.expect("second frame");
        assert_eq!(first.sequence, 1);
        assert_eq!(second.sequence, 2);
        assert_eq!(second.payload.len(), BYTES_PER_FRAME);
    }

    #[tokio::test]
    async fn detached_sink_reports_closed_channel() {
        let sink = OfflineEcho::detached();
        let error = sink.send(frame(7)).await.expect_err("no loopback target");
        assert!(
            error.to_string().contains("loopback channel closed"),
            "unexpected error: {error}"
        );
    }
}
