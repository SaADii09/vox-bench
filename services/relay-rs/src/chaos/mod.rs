//! Deterministic chaos injection (jitter, packet loss, barge-in).

pub mod config;
pub mod injector;

pub use config::{ChaosConfig, ChaosConfigError, DEFAULT_CHAOS_SEED};
pub use injector::{BargeInToken, ChaosInjector};
