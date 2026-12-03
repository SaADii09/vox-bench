# Step 2 Implementation Plan — Rust Audio Frame Ring-Buffer & Chaos Injector (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first (AGENTS.md).
> Scope: `services/relay-rs/src/**` ONLY. 20ms PCM framing, seeded packet-loss/jitter simulator,
> barge-in cancellation token, **≥12 unit tests** (`cargo test`). No new dependencies.

## 1. File Changes Inside `services/relay-rs/src/**`

| File | Change | Description |
|------|--------|-------------|
| `audio/ring_buffer.rs` | Full implementation | Replace `todo!()` with `Mutex<VecDeque<T>>` SPSC ring buffer; drop-oldest overflow; `drain_into(limit)` |
| `chaos/injector.rs` | Full implementation | Replace `todo!()`: `StdRng` Bernoulli loss, uniform jitter `[0, jitter_ms]`, `Arc<AtomicBool>` barge-in token latch |
| `chaos/config.rs` | Add `validate()` | Bounds check (`packet_loss_pct <= 100`, `jitter_ms <= 5000`) → `Result<(), ChaosConfigError>` |
| `chaos/mod.rs` | Exports | `ChaosConfigError`, `BargeInToken` |
| `audio/mod.rs` | Exports | `RingBufferDrainError` |
| `audio/frame.rs` | Tests only | 3 tests (constants, serde roundtrip, payload guard) — types unchanged |

Files NOT touched: `relay/`, `api/`, `timestamp/`, `main.rs`, `Cargo.toml` (no new deps), `tests/`, `benches/`.

## 2. Ring Buffer Design

`Mutex<VecDeque<T>>` over true lock-free SPSC: std-only, amortized O(1), no unsafe, deterministic, testable. Overflow policy: **drop-oldest** (FIFO overwrite; `push` returns `Ok(true)` when an item was evicted).

```rust
pub fn new(capacity: usize) -> Self
pub fn capacity(&self) -> usize
pub fn push(&self, item: T) -> Result<bool, RingBufferError>      // Ok(evicted?)
pub fn pop(&self) -> Result<T, RingBufferError>                  // Err(Empty)
pub fn len(&self) -> usize; pub fn is_empty(&self) -> bool
pub fn drain_into(&self, limit: usize) -> Result<Vec<T>, RingBufferDrainError>
```

## 3. Chaos Injector Design

- RNG: `rand::rngs::StdRng::seed_from_u64(config.seed)` — portable + deterministic across platforms (hard requirement).
- Packet loss (exact): `if pct == 0 { false } else if pct == 100 { true } else { rng.random::<f64>() < pct as f64 / 100.0 }` — independent Bernoulli per frame.
- Jitter (exact): `if jitter_ms == 0 { 0 } else { rng.gen_range(0..=jitter_ms) as u64 }` ms, inclusive bounds.
- Barge-in: `BargeInToken(Arc<AtomicBool>)` — `trigger()` / `is_triggered()` / `reset()`; injector's `check_barge_in()` reads-and-clears (one-shot); `barge_in_token()` returns a clone for external triggers.
- `reset()` re-seeds RNG from config seed + clears barge-in.

## 4. Frame Timing

No new files. Constants already in `audio/frame.rs` (24kHz / 20ms / 480 samples / 960 bytes). Relay pacing (`tokio::time::interval`) belongs to Step 3.

## 5. Unit Tests (19 total, hermetic, <1s)

Ring (8): `ring_push_pop_order`, `ring_capacity_overflow_drop_oldest`, `ring_wraparound_sequence` (push 100 into cap=10, pop → 90..99), `ring_len_is_empty`, `ring_pop_empty_error`, `ring_drain_into_limit`, `ring_drain_empty_error`, `ring_drain_zero_limit_error`.

Chaos (8): `chaos_loss_rate_zero_pct` (10k → 0 drops), `chaos_loss_rate_hundred_pct` (10k → 10k), `chaos_loss_rate_5pct_tolerance` (seed 42, 10k, within ±0.5%), `chaos_loss_rate_15pct_tolerance` (same), `chaos_determinism_same_seed_same_sequence` (two injectors, 1k calls, identical), `chaos_jitter_bounds` (jitter 50, 1k calls ≤ 50), `chaos_jitter_zero_returns_zero`, `chaos_barge_in_latch_and_reset`.

Frame (3): `frame_constants_coherence`, `frame_serde_roundtrip`, `frame_payload_length_guard`.

## 6. Verification (from `services/relay-rs`)

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --lib        # expect: 19 passed, 0 failed
```

## 7. Dispatch

Single `coder` dispatch for all of `services/relay-rs/src/{audio,chaos}/**` (one coherent compile unit — avoids cross-agent cargo target-lock/compile contamination). Orchestrator re-runs §6 after, then commits, updates PROGRESS, posts board update (state=in-progress — `state=ready-to-post` is RESERVED for final Go-Live per the 2026-12-03T20:11 directive), then proceeds to Step 3.

## 8. Risk Register

- rand 0.9 API drift → stub already uses stable `StdRng::seed_from_u64` + `rng.random::<f64>()`; `gen_range(0..=n)` inclusive confirmed for 0.9.
- Clippy pedantic lints on real code → clippy `--all-targets -D warnings` in the acceptance gate.
- StdRng portability is CRITICAL → determinism test locks it in.
- Mutex contention in live relay → Step 3 concern only; swap to crossbeam if it ever profiles hot.