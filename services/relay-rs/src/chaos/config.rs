//! Chaos injection configuration shared by the relay and the web control panel.

use serde::{Deserialize, Serialize};

/// Deterministic chaos seed used when none is supplied (`0xC0FFEE`).
pub const DEFAULT_CHAOS_SEED: u64 = 0xC0FFEE;

/// Runtime packet-loss / jitter / barge-in configuration.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ChaosConfig {
    /// Extra per-frame delay in milliseconds (deterministic).
    pub jitter_ms: u32,
    /// Percentage of frames to drop, `0..=100`.
    pub packet_loss_pct: u8,
    /// Whether barge-in interruption is active.
    pub barge_in_enabled: bool,
    /// Deterministic RNG seed.
    pub seed: u64,
}

impl Default for ChaosConfig {
    fn default() -> Self {
        Self {
            jitter_ms: 0,
            packet_loss_pct: 0,
            barge_in_enabled: false,
            seed: DEFAULT_CHAOS_SEED,
        }
    }
}
