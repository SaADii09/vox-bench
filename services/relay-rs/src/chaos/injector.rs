//! Deterministic chaos injector: seeded packet loss, jitter and barge-in.
//!
//! Every decision draws from a single [`StdRng`] stream seeded from
//! `config.seed`, so the same seed replays the same frame sequence on every
//! platform (a hard requirement for the benchmark harness).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use rand::rngs::StdRng;
use rand::{Rng, SeedableRng};

use crate::chaos::config::ChaosConfig;

/// One-shot barge-in cancellation token shared across tasks.
///
/// The flag is a latch: it stays set until [`BargeInToken::reset`] (or the
/// injector's one-shot [`ChaosInjector::check_barge_in`]) clears it.
#[derive(Debug, Clone, Default)]
pub struct BargeInToken(Arc<AtomicBool>);

impl BargeInToken {
    /// Creates a fresh, untriggered token.
    pub fn new() -> Self {
        Self::default()
    }

    /// Sets the barge-in latch.
    pub fn trigger(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    /// Whether the latch is currently set.
    pub fn is_triggered(&self) -> bool {
        self.0.load(Ordering::SeqCst)
    }

    /// Clears the barge-in latch.
    pub fn reset(&self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

/// Applies deterministic jitter, packet loss and barge-in decisions.
#[derive(Debug)]
pub struct ChaosInjector {
    rng: StdRng,
    config: ChaosConfig,
    barge_in: BargeInToken,
    frames_processed: u64,
}

impl ChaosInjector {
    /// Creates an injector seeded from `config.seed`.
    pub fn new(config: ChaosConfig) -> Self {
        Self {
            rng: StdRng::seed_from_u64(config.seed),
            barge_in: BargeInToken::new(),
            config,
            frames_processed: 0,
        }
    }

    /// Active chaos configuration.
    pub fn config(&self) -> &ChaosConfig {
        &self.config
    }

    /// Mutable handle to the seeded RNG.
    pub fn rng_mut(&mut self) -> &mut StdRng {
        &mut self.rng
    }

    /// Number of frames this injector has drawn a drop decision for.
    pub fn frames_processed(&self) -> u64 {
        self.frames_processed
    }

    /// Decides whether the next frame is dropped.
    ///
    /// Exact policy: `0%` never drops, `100%` always drops, otherwise an
    /// independent Bernoulli draw of `packet_loss_pct / 100` per frame.
    pub fn should_drop(&mut self) -> bool {
        self.frames_processed += 1;
        let pct = self.config.packet_loss_pct;
        if pct == 0 {
            false
        } else if pct == 100 {
            true
        } else {
            let threshold = f64::from(pct) / 100.0;
            self.rng.random::<f64>() < threshold
        }
    }

    /// Computes the deterministic jitter delay in milliseconds.
    ///
    /// Uniform over the inclusive range `0..=jitter_ms`; `jitter_ms == 0`
    /// short-circuits to `0` without touching the RNG stream.
    ///
    /// `random_range` (not the deprecated `gen_range` alias) keeps the crate
    /// clean under `clippy -D warnings`; the two consume the RNG identically.
    pub fn jitter_delay_ms(&mut self) -> u64 {
        let jitter_ms = self.config.jitter_ms;
        if jitter_ms == 0 {
            0
        } else {
            u64::from(self.rng.random_range(0..=jitter_ms))
        }
    }

    /// A clone of the barge-in token, for external (UI / control-plane) triggers.
    pub fn barge_in_token(&self) -> BargeInToken {
        self.barge_in.clone()
    }

    /// Reports whether a barge-in stop should fire, clearing the latch.
    ///
    /// One-shot: a second call returns `false` until the token is triggered again.
    pub fn check_barge_in(&mut self) -> bool {
        self.barge_in.0.swap(false, Ordering::SeqCst)
    }

    /// Re-seeds the injector from `config.seed` and clears the barge-in latch.
    ///
    /// The processed-frame counter is intentionally left monotonic.
    pub fn reset(&mut self) {
        self.rng = StdRng::seed_from_u64(self.config.seed);
        self.barge_in.reset();
    }

    /// Replaces the active configuration, re-seeding on a seed change.
    ///
    /// A new seed starts a new deterministic stream from its beginning, which
    /// keeps every replayed benchmark run reproducible. The processed-frame
    /// counter stays monotonic and the barge-in latch is preserved: a config
    /// update must never cancel an interruption the user already requested.
    pub fn set_config(&mut self, config: ChaosConfig) {
        if config.seed != self.config.seed {
            self.rng = StdRng::seed_from_u64(config.seed);
        }
        self.config = config;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn injector(packet_loss_pct: u8, jitter_ms: u32, seed: u64) -> ChaosInjector {
        ChaosInjector::new(ChaosConfig {
            jitter_ms,
            packet_loss_pct,
            barge_in_enabled: false,
            seed,
        })
    }

    #[test]
    fn chaos_loss_rate_zero_pct() {
        let mut injector = injector(0, 0, 42);
        let dropped = (0..10_000).filter(|_| injector.should_drop()).count();
        assert_eq!(dropped, 0);
        // Zero loss must not consume the RNG stream either.
        assert_eq!(injector.jitter_delay_ms(), 0);
    }

    #[test]
    fn chaos_loss_rate_hundred_pct() {
        let mut injector = injector(100, 0, 42);
        let dropped = (0..10_000).filter(|_| injector.should_drop()).count();
        assert_eq!(dropped, 10_000);
    }

    #[test]
    fn chaos_loss_rate_5pct_tolerance() {
        let mut injector = injector(5, 0, 42);
        let dropped = (0..10_000).filter(|_| injector.should_drop()).count();
        // 5% of 10k = 500; tolerance is +/-0.5 percentage points (500 +/- 50).
        assert!(
            (450..=550).contains(&dropped),
            "5% drop count {dropped} outside 450..=550"
        );
        assert_eq!(injector.frames_processed(), 10_000);
    }

    #[test]
    fn chaos_loss_rate_15pct_tolerance() {
        let mut injector = injector(15, 0, 42);
        let dropped = (0..10_000).filter(|_| injector.should_drop()).count();
        // 15% of 10k = 1500; tolerance is +/-0.5 percentage points (1500 +/- 50).
        assert!(
            (1450..=1550).contains(&dropped),
            "15% drop count {dropped} outside 1450..=1550"
        );
    }

    #[test]
    fn chaos_determinism_same_seed_same_sequence() {
        let mut first = injector(5, 50, 0xC0FFEE);
        let mut second = injector(5, 50, 0xC0FFEE);

        let first_drops: Vec<bool> = (0..1_000).map(|_| first.should_drop()).collect();
        let second_drops: Vec<bool> = (0..1_000).map(|_| second.should_drop()).collect();
        assert_eq!(first_drops, second_drops);

        let first_jitter: Vec<u64> = (0..1_000).map(|_| first.jitter_delay_ms()).collect();
        let second_jitter: Vec<u64> = (0..1_000).map(|_| second.jitter_delay_ms()).collect();
        assert_eq!(first_jitter, second_jitter);
    }

    #[test]
    fn chaos_jitter_bounds() {
        let mut injector = injector(0, 50, 42);
        for _ in 0..1_000 {
            let delay = injector.jitter_delay_ms();
            assert!(delay <= 50, "jitter {delay} exceeded 50ms bound");
        }
    }

    #[test]
    fn chaos_jitter_zero_returns_zero() {
        let mut injector = injector(0, 0, 42);
        for _ in 0..100 {
            assert_eq!(injector.jitter_delay_ms(), 0);
        }
    }

    #[test]
    fn chaos_barge_in_latch_and_reset() {
        let mut injector = injector(0, 0, 7);
        let token = injector.barge_in_token();

        assert!(!token.is_triggered());
        assert!(!injector.check_barge_in());

        token.trigger();
        assert!(token.is_triggered());
        assert!(injector.check_barge_in());
        // One-shot: the read cleared the latch.
        assert!(!injector.check_barge_in());

        token.trigger();
        assert!(injector.check_barge_in());
        assert!(!injector.check_barge_in());

        // reset() clears a pending latch.
        token.trigger();
        assert!(token.is_triggered());
        injector.reset();
        assert!(!token.is_triggered());
        assert!(!injector.check_barge_in());

        // The token itself remembers nothing across its own reset().
        token.trigger();
        assert!(token.is_triggered());
        token.reset();
        assert!(!token.is_triggered());
    }

    #[test]
    fn chaos_set_config_keeps_latch_and_replays_seed() {
        let mut live = injector(0, 0, 11);

        // Same seed, no re-seed: the running stream is untouched.
        live.set_config(ChaosConfig {
            jitter_ms: 10,
            packet_loss_pct: 0,
            barge_in_enabled: false,
            seed: 11,
        });
        let after = live.jitter_delay_ms();
        assert!(after <= 10);

        // A pending barge-in survives a config update.
        live.barge_in_token().trigger();
        live.set_config(ChaosConfig {
            jitter_ms: 0,
            packet_loss_pct: 100,
            barge_in_enabled: false,
            seed: 11,
        });
        assert!(
            live.check_barge_in(),
            "config updates must not cancel barge-in"
        );

        // A new seed replays its own deterministic stream.
        let mut reseeded = injector(5, 20, 0xC0FFEE);
        reseeded.set_config(ChaosConfig {
            jitter_ms: 20,
            packet_loss_pct: 5,
            barge_in_enabled: false,
            seed: 0xABCD,
        });
        let mut fresh = ChaosInjector::new(ChaosConfig {
            jitter_ms: 20,
            packet_loss_pct: 5,
            barge_in_enabled: false,
            seed: 0xABCD,
        });
        let first: Vec<bool> = (0..50).map(|_| reseeded.should_drop()).collect();
        let second: Vec<bool> = (0..50).map(|_| fresh.should_drop()).collect();
        assert_eq!(first, second);
    }
}
