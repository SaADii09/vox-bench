//! Relay session bookkeeping.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use tokio::sync::mpsc;

use crate::audio::AudioFrame;
use crate::chaos::ChaosInjector;
use crate::timestamp::HopTimestamps;

/// One live relay session: an outbound frame channel plus its hop log.
#[derive(Debug)]
pub struct Session {
    /// Session identifier.
    pub id: String,
    /// Seeded chaos injector shared with the session's send loop.
    pub chaos: Arc<Mutex<ChaosInjector>>,
    /// Outbound channel of audio frames for this session.
    pub tx: mpsc::UnboundedSender<AudioFrame>,
    /// Rolling log of per-frame hop timestamps.
    pub hop_timestamps: Arc<Mutex<VecDeque<HopTimestamps>>>,
    /// Creation time in nanoseconds.
    pub created_at: u64,
}

impl Session {
    /// Builds a session skeleton around an already-spawned injector and channel.
    pub fn new(
        id: String,
        chaos: Arc<Mutex<ChaosInjector>>,
        tx: mpsc::UnboundedSender<AudioFrame>,
        created_at: u64,
    ) -> Self {
        Self {
            id,
            chaos,
            tx,
            hop_timestamps: Arc::new(Mutex::new(VecDeque::new())),
            created_at,
        }
    }
}
