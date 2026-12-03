//! Hop timestamp types shared across the pipeline.

use std::sync::OnceLock;
use std::time::Instant;

pub mod hop;

pub use hop::HopTimestamps;

/// Process start instant, shared by every [`timestamp_ns`] call.
///
/// The origin is observed exactly once: [`start_instant`] pins it eagerly
/// (the binary calls it before it starts serving traffic) and every later
/// call reads the same instant, so all reported durations stay relative to
/// process start even though the [`Instant`] clock itself is only monotonic
/// within a single process.
static START_INSTANT: OnceLock<Instant> = OnceLock::new();

/// Pins (once) and returns the process start instant.
///
/// Idempotent: the first caller wins and every later caller observes the
/// same instant.
pub fn start_instant() -> Instant {
    *START_INSTANT.get_or_init(Instant::now)
}

/// Monotonic nanoseconds since the process start instant.
///
/// Values are non-decreasing within a process and carry no meaning across
/// processes or restarts.
pub fn timestamp_ns() -> u64 {
    start_instant().elapsed().as_nanos() as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn start_instant_is_stable() {
        let first = start_instant();
        let second = start_instant();
        assert_eq!(first, second);
    }

    #[test]
    fn timestamp_ns_is_monotonic() {
        let first = timestamp_ns();
        std::thread::sleep(std::time::Duration::from_millis(1));
        let second = timestamp_ns();
        assert!(
            second >= first,
            "timestamp_ns went backwards: {first} -> {second}"
        );
    }

    #[test]
    fn timestamp_ns_is_relative_to_start_instant() {
        let start = start_instant();
        let stamp = timestamp_ns();
        let elapsed = start.elapsed().as_nanos() as u64;
        assert!(
            stamp <= elapsed,
            "stamp {stamp} should not exceed elapsed {elapsed}"
        );
    }
}
