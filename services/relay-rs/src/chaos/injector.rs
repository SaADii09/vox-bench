//! Deterministic chaos injector skeleton.
//!
//! Step 1 wires the seeded RNG only; `should_drop` / `jitter_delay_ms` /
//! `check_barge_in` / `reset` bodies land in Step 2.

use rand::rngs::StdRng;
use rand::SeedableRng;

use crate::chaos::config::ChaosConfig;

/// Applies deterministic jitter, packet loss and barge-in decisions.
#[derive(Debug)]
pub struct ChaosInjector {
    rng: StdRng,
    config: ChaosConfig,
}

impl ChaosInjector {
    /// Creates an injector seeded from `config.seed`.
    pub fn new(config: ChaosConfig) -> Self {
        Self {
            rng: StdRng::seed_from_u64(config.seed),
            config,
        }
    }

    /// Active chaos configuration.
    pub fn config(&self) -> &ChaosConfig {
        &self.config
    }

    /// Mutable handle to the seeded RNG (Step 2 draws go through here).
    pub fn rng_mut(&mut self) -> &mut StdRng {
        &mut self.rng
    }

    /// Decides whether the next frame is dropped (`todo!()` until Step 2).
    pub fn should_drop(&mut self) -> bool {
        todo!()
    }

    /// Computes the deterministic jitter delay in milliseconds (Step 2).
    pub fn jitter_delay_ms(&mut self) -> u64 {
        todo!()
    }

    /// Reports whether a barge-in stop should fire (Step 2).
    pub fn check_barge_in(&mut self) -> bool {
        todo!()
    }

    /// Re-seeds the injector from `config.seed` (Step 2).
    pub fn reset(&mut self) {
        todo!()
    }
}
