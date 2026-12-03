//! Benchmark stub — real frame-path benchmarks land in Step 3+.

use criterion::{criterion_group, criterion_main, Criterion};

fn bench_placeholder(_bench: &mut Criterion) {
    // Intentionally empty: Step 3 adds the 20ms frame-path benchmarks.
}

criterion_group!(placeholder_benches, bench_placeholder);
criterion_main!(placeholder_benches);
