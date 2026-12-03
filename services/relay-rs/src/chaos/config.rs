//! Chaos injection configuration shared by the relay and the web control panel.

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Deterministic chaos seed used when none is supplied (`0xC0FFEE`).
pub const DEFAULT_CHAOS_SEED: u64 = 0xC0FFEE;

/// Maximum accepted extra per-frame delay in milliseconds.
pub const MAX_JITTER_MS: u32 = 5000;

/// Maximum accepted packet-loss percentage.
pub const MAX_PACKET_LOSS_PCT: u8 = 100;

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

impl ChaosConfig {
    /// Checks the configuration against the documented relay limits.
    ///
    /// `packet_loss_pct` must be at most `100` and `jitter_ms` at most `5000`.
    pub fn validate(&self) -> Result<(), ChaosConfigError> {
        if self.packet_loss_pct > MAX_PACKET_LOSS_PCT {
            return Err(ChaosConfigError::PacketLossOutOfRange {
                pct: self.packet_loss_pct,
            });
        }
        if self.jitter_ms > MAX_JITTER_MS {
            return Err(ChaosConfigError::JitterOutOfRange { ms: self.jitter_ms });
        }
        Ok(())
    }
}

/// Chaos configuration validation failures.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum ChaosConfigError {
    /// `packet_loss_pct` exceeded `100`.
    #[error("packet_loss_pct must be between 0 and 100 (got {pct})")]
    PacketLossOutOfRange {
        /// The rejected percentage.
        pct: u8,
    },
    /// `jitter_ms` exceeded `5000`.
    #[error("jitter_ms must be between 0 and 5000 (got {ms})")]
    JitterOutOfRange {
        /// The rejected jitter in milliseconds.
        ms: u32,
    },
}
