# VoxBench Benchmark Report

- **Generated:** 2026-12-04T01:12:11Z (from results file `results.json`)
- **Results source:** `results.json`
- **Schema version:** 1
- **Run status:** completed
- **Status note:** Offline-deterministic-mock run against local bench binary. All measurements from actual runs; mode=offline-deterministic-mock.

> **Honesty notice:** this report is generated from `benchmarks/results.json` by `harness/report.py`. Every value marked `TBD` is unmeasured — the offline-mock scaffold never fabricates numbers. All recorded values come from real runs (environment.mode: offline-deterministic-mock), never from live external APIs.

## Executive Summary

| Scenario | Packet Loss | Runs | TTFA p50 (ms) | TTFA p95 (ms) | TTFA p99 (ms) | Barge-in p50 (ms) | Barge-in p95 (ms) | Run Status |
|---|---|---|---|---|---|---|---|---|
| packet_loss_0 | 0% | 200/200 | 500.0 | 500.0 | 500.0 | 1052.8 | 2112.4 | completed |
| packet_loss_5 | 5% | 200/200 | 500.0 | 500.0 | 500.0 | 529.7 | 2119.6 | completed |
| packet_loss_15 | 15% | 200/200 | 500.0 | 500.0 | 500.0 | 529.6 | 2118.1 | completed |

## Scenario Sections

### packet_loss_0

Baseline: clean network path, 0% injected packet loss, no jitter.

- Runs: 200/200 · Packet loss: 0% · Jitter: 0 ms · Barge-in: enabled · Seed: 0

| Metric | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| TTFA (total time-to-first-audio) | 500.0 | 500.0 | 500.0 | 500.0 | 0.0 | 180 |
| Barge-in stop latency | 1052.8 | 2112.4 | 2112.7 | 1106.2 | 566.4 | 20 |

#### Per-Hop Breakdown

| Hop | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| Relay Ingest (`relay_ingest_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| VAD (`vad_ms`) | 50.0 | 50.0 | 50.0 | 50.0 | 0.0 | 180 |
| STT (`stt_ms`) | 300.0 | 300.0 | 300.0 | 300.0 | 0.0 | 180 |
| LLM First Token (`llm_first_token_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| TTS First Audio (`tts_first_audio_ms`) | 150.0 | 150.0 | 150.0 | 150.0 | 0.0 | 180 |
| Relay Egress (`relay_egress_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |

### packet_loss_5

Mild degradation: 5% injected packet loss with 5 ms jitter.

- Runs: 200/200 · Packet loss: 5% · Jitter: 5 ms · Barge-in: enabled · Seed: 5

| Metric | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| TTFA (total time-to-first-audio) | 500.0 | 500.0 | 500.0 | 500.0 | 0.0 | 180 |
| Barge-in stop latency | 529.7 | 2119.6 | 2124.3 | 1082.0 | 677.0 | 20 |

#### Per-Hop Breakdown

| Hop | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| Relay Ingest (`relay_ingest_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| VAD (`vad_ms`) | 50.0 | 50.0 | 50.0 | 50.0 | 0.0 | 180 |
| STT (`stt_ms`) | 300.0 | 300.0 | 300.0 | 300.0 | 0.0 | 180 |
| LLM First Token (`llm_first_token_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| TTS First Audio (`tts_first_audio_ms`) | 150.0 | 150.0 | 150.0 | 150.0 | 0.0 | 180 |
| Relay Egress (`relay_egress_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |

### packet_loss_15

Worst-case stress: 15% injected packet loss with 15 ms jitter (chaos slider max).

- Runs: 200/200 · Packet loss: 15% · Jitter: 15 ms · Barge-in: enabled · Seed: 15

| Metric | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| TTFA (total time-to-first-audio) | 500.0 | 500.0 | 500.0 | 500.0 | 0.0 | 180 |
| Barge-in stop latency | 529.6 | 2118.1 | 2118.9 | 844.1 | 526.9 | 20 |

#### Per-Hop Breakdown

| Hop | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |
|---|---|---|---|---|---|---|
| Relay Ingest (`relay_ingest_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| VAD (`vad_ms`) | 50.0 | 50.0 | 50.0 | 50.0 | 0.0 | 180 |
| STT (`stt_ms`) | 300.0 | 300.0 | 300.0 | 300.0 | 0.0 | 180 |
| LLM First Token (`llm_first_token_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |
| TTS First Audio (`tts_first_audio_ms`) | 150.0 | 150.0 | 150.0 | 150.0 | 0.0 | 180 |
| Relay Egress (`relay_egress_ms`) | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 180 |

## Reference Bands and VoxBench Targets

Rows tagged 'README published reference' come from the Published Internet Benchmark Reference in `README.md`; rows tagged 'VoxBench target' are project targets asserted by the benchmark definition, not published measurements.

| Target | Value | Source |
|---|---|---|
| Human conversational gap | ~200 ms (comfort up to ~500 ms) | README published reference |
| TTFA — enterprise gold standard | <300 ms | README published reference |
| TTFA — optimized 2025–2026 WebRTC stacks | 400–600 ms p50 | README published reference |
| TTFA — traditional cascading pipelines (2025) | ~1,300–1,600 ms | README published reference |
| Barge-in stop latency (VoxBench target) | <50 ms | VoxBench target |
| VAD hop reference band | ~50–100 ms | README published reference |
| STT hop reference band | ~100–150 ms | README published reference |
| LLM first-token hop reference band | ~150–300 ms | README published reference |
| TTS hop reference band | ~100–200 ms | README published reference |

## Methodology

- **Deterministic, offline-mock-only.** The harness runs entirely against local code and synthetic 20 ms PCM frames; no live service, network endpoint or API key is contacted, and no measurement is ever estimated or back-filled.
- **Seeded chaos.** Each scenario carries a fixed seed and the relay-rs chaos configuration (`jitter_ms`, `packet_loss_pct`, `barge_in_enabled`), so a re-run reproduces the same conditions exactly.
- **Scenario set (STEPS.md Step 4).** `packet_loss_0` (0%), `packet_loss_5` (5%), `packet_loss_15` (15%) — 200+ simulated voice turns each.
- **Metrics.** TTFA is time-to-first-audio per turn; barge-in stop latency is trigger-to-audio-silence. Percentiles use linear interpolation between closest ranks (`harness/metrics.py`); stdev is the sample standard deviation.
- **Environment.** Result header records CPU as `TBD` together with the verified toolchain versions probed at run time; uninstalled toolchains report `TBD` rather than a fabricated value.

## Reproducibility

Run from the `benchmarks/` directory:

```bash
# Run the benchmark (Step 4 target: 200+ runs per scenario)
python -m harness.runner --scenarios all --runs 200 --output results.json

# Regenerate this report from a results file
python -m harness.report --input results.json --output REPORT.md

# Non-destructive smoke check (defaults shown)
python -m harness.runner --runs 2 --output data/smoke.json
python -m harness.report --input data/smoke.json --output data/smoke.md
rm -f data/smoke.json data/smoke.md
```

### Environment recorded in this run

| Field | Value |
|---|---|
| cpu | Intel64 Family 6 Model 158 Stepping 9, GenuineIntel |
| os | Windows-11-10.0.22631-SP0 |
| python | 3.13.1 |
| rustc | rustc 1.99.1 (58cf8f9c3 2026-10-13) |
| cargo | cargo 1.99.1 (5f94df478 2026-08-27) |
| node | v26.14.0 |
| npm | 11.19.0 |
| notes | cpu=TBD when platform.processor() returns empty; uninstalled toolchains report TBD instead of being invented. |
| mode | offline-deterministic-mock |

---

_Template generated by `harness/report.py` (Step 1 scaffold). No benchmark numbers are recorded until STEPS.md Step 4 runs the offline-mock sweep._
