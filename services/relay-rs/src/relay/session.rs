//! Relay session bookkeeping.

use std::collections::VecDeque;
use std::sync::Arc;

use tokio::sync::{mpsc, Mutex};

use crate::audio::AudioFrame;
use crate::chaos::ChaosInjector;
use crate::timestamp::{timestamp_ns, HopTimestamps};

/// Hop records retained per session for `GET /v1/sessions/{id}`.
///
/// The deque is bounded so a long-lived benchmark session cannot grow the
/// registry without limit; the relay only ever needs the recent window.
pub const MAX_HOP_HISTORY: usize = 256;

/// One live relay session.
///
/// Every shared gate is a `tokio::sync::Mutex` because relay loops hold it
/// across `.await` (jitter sleeps, channel sends): a `std::sync::Mutex`
/// guard is not `Send` and would not compile inside those futures, and it
/// would also stall the async runtime if a holder ever blocked.
#[derive(Debug, Clone)]
pub struct Session {
    /// Session identifier (uuid v4).
    pub id: String,
    /// Seeded chaos injector shared with the session's relay loops.
    pub chaos: Arc<Mutex<ChaosInjector>>,
    /// Outbound channel of audio frames for this session.
    pub tx: mpsc::UnboundedSender<AudioFrame>,
    /// Rolling log of per-frame hop timestamps (bounded, oldest first).
    pub hop_timestamps: Arc<Mutex<VecDeque<HopTimestamps>>>,
    /// Creation time in nanoseconds since process start.
    pub created_at: u64,
}

impl Session {
    /// Spawns a session around a fresh injector plus its outbound channel.
    ///
    /// Returns the session and the receiving half of its outbound channel.
    /// The channel starts with no receiver (there is no socket yet), so the
    /// `/ws/stream` connection that later claims the session rebinds
    /// [`Session::tx`] to its own socket and drains it from there.
    pub fn spawn(
        id: String,
        injector: ChaosInjector,
    ) -> (Self, mpsc::UnboundedReceiver<AudioFrame>) {
        let (tx, rx) = mpsc::unbounded_channel();
        let session = Self {
            id,
            chaos: Arc::new(Mutex::new(injector)),
            tx,
            hop_timestamps: Arc::new(Mutex::new(VecDeque::new())),
            created_at: timestamp_ns(),
        };
        (session, rx)
    }

    /// Records the relay ingest hop for one frame, trimming the window.
    pub async fn record_ingest(&self, ingest_ns: u64) {
        let mut hops = self.hop_timestamps.lock().await;
        if hops.len() >= MAX_HOP_HISTORY {
            hops.pop_front();
        }
        hops.push_back(HopTimestamps {
            ingest_ns,
            ..HopTimestamps::default()
        });
    }

    /// Stamps the barge-in stop time onto the most recent ingest record.
    pub async fn record_barge_in_stop(&self, ingest_ns: u64, barge_in_stop_ns: u64) {
        let mut hops = self.hop_timestamps.lock().await;
        if let Some(hop) = hops.iter_mut().rev().find(|hop| hop.ingest_ns == ingest_ns) {
            hop.barge_in_stop_ns = barge_in_stop_ns;
        }
    }

    /// Most recent hop records, oldest first (diagnostics for the web UI).
    pub async fn recent_hops(&self, limit: usize) -> Vec<HopTimestamps> {
        let hops = self.hop_timestamps.lock().await;
        hops.iter().rev().take(limit).rev().copied().collect()
    }

    /// Number of retained hop records.
    pub async fn hop_count(&self) -> usize {
        self.hop_timestamps.lock().await.len()
    }

    /// Snapshot of the session's chaos configuration.
    pub async fn chaos_config(&self) -> crate::chaos::ChaosConfig {
        self.chaos.lock().await.config().clone()
    }

    /// Triggers this session's barge-in latch (one-shot).
    pub async fn trigger_barge_in(&self) {
        self.chaos.lock().await.barge_in_token().trigger();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chaos::ChaosConfig;
    use crate::relay::voice_sink::{OfflineEcho, VoiceSink};

    fn test_injector() -> ChaosInjector {
        ChaosInjector::new(ChaosConfig::default())
    }

    #[tokio::test]
    async fn spawn_records_creation_and_open_channel() {
        let (session, _rx) = Session::spawn("sess-1".to_string(), test_injector());

        assert_eq!(session.id, "sess-1");
        assert!(session.created_at > 0, "created_at should be stamped");
        assert_eq!(session.hop_count().await, 0);

        // The channel shipped with the session is still usable.
        let (observer_tx, mut observer_rx) = mpsc::unbounded_channel();
        let sink = OfflineEcho::new(observer_tx);
        sink.send(crate::audio::AudioFrame::new(0, bytes::Bytes::new(), 1))
            .await
            .expect("channel is open while `_rx` is alive");
        session
            .tx
            .send(crate::audio::AudioFrame::new(1, bytes::Bytes::new(), 2))
            .expect("session tx accepts frames");
        assert_eq!(observer_rx.recv().await.map(|f| f.sequence), Some(0));
    }

    #[tokio::test]
    async fn hop_history_is_bounded_and_stamped() {
        let (session, _rx) = Session::spawn("sess-2".to_string(), test_injector());

        for hop in 0..(MAX_HOP_HISTORY + 5) as u64 {
            session.record_ingest(1_000 + hop).await;
        }

        // Bounded window, oldest evicted first.
        let hops = session.recent_hops(MAX_HOP_HISTORY).await;
        assert_eq!(hops.len(), MAX_HOP_HISTORY);
        assert_eq!(hops[0].ingest_ns, 1_005);
        assert_eq!(hops[MAX_HOP_HISTORY - 1].ingest_ns, 1_005 + 255);

        // `recent_hops` never returns more than the window holds.
        assert_eq!(session.recent_hops(usize::MAX).await.len(), MAX_HOP_HISTORY);
    }

    #[tokio::test]
    async fn barge_in_stop_stamps_the_matching_hop() {
        let (session, _rx) = Session::spawn("sess-3".to_string(), test_injector());
        session.record_ingest(4242).await;
        session.record_barge_in_stop(4242, 9_999).await;

        let hops = session.recent_hops(8).await;
        assert_eq!(hops.len(), 1);
        assert_eq!(hops[0].ingest_ns, 4242);
        assert_eq!(hops[0].barge_in_stop_ns, 9_999);
    }

    #[tokio::test]
    async fn trigger_barge_in_fires_the_session_latch() {
        let (session, _rx) = Session::spawn("sess-4".to_string(), test_injector());

        assert!(!session.chaos.lock().await.check_barge_in());
        session.trigger_barge_in().await;
        assert!(
            session.chaos.lock().await.check_barge_in(),
            "one-shot latch should report exactly once"
        );
        assert!(!session.chaos.lock().await.check_barge_in());
    }
}
