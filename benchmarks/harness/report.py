"""Render benchmarks/REPORT.md from a results JSON file.

Usage (from the ``benchmarks/`` directory)::

    python -m harness.report                                        # results.json -> REPORT.md
    python -m harness.report --input data/smoke.json --output data/smoke.md

The module imports ``compute_summary`` package-relatively so both
``python -m harness.report`` and ``import harness.report`` work. It reads
the runner's output, groups the runs by scenario, computes p50/p95/p99/
mean/stdev for TTFA, barge-in stop latency and each per-hop segment
(``harness.metrics.summarize``), and writes a markdown report.

Honesty contract: unmeasured values render as ``TBD``. Scenarios that
have not been run yet (e.g. the committed ``results.json`` stub with an
empty ``results`` object) still appear as ``TBD`` rows — the generator
never invents numbers.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .metrics import compute_summary, format_value, summarize
from .scenarios import SCENARIOS, SCENARIO_ORDER

__all__ = [
    "HOP_LABELS",
    "render_report",
    "main",
]

#: Per-hop display names for the breakdown table (SPEC.md §1 hop struct).
HOP_LABELS: dict[str, str] = {
    "relay_ingest_ms": "Relay Ingest",
    "vad_ms": "VAD",
    "stt_ms": "STT",
    "llm_first_token_ms": "LLM First Token",
    "tts_first_audio_ms": "TTS First Audio",
    "relay_egress_ms": "Relay Egress",
}

#: Metric rows shown in each scenario section.
_METRIC_LABELS: dict[str, str] = {
    "ttfa": "TTFA (total time-to-first-audio)",
    "barge_in": "Barge-in stop latency",
}


def _load(path: Path) -> dict[str, Any]:
    """Load a results JSON file, failing loudly (exit 2) when unusable."""
    text = path.read_text(encoding="utf-8")
    try:
        document = json.loads(text)
    except json.JSONDecodeError as exc:
        raise SystemExit(f"error: {path} is not valid JSON: {exc}") from exc
    if not isinstance(document, dict):
        raise SystemExit(f"error: {path} must contain a JSON object")
    return document


def _scenario_names(document: dict[str, Any]) -> list[str]:
    """Canonical scenario order, then any extra names present in the file."""
    names = list(SCENARIO_ORDER)
    for name in SCENARIOS:
        if name not in names:
            names.append(name)
    for name in document.get("results", {}) or {}:
        if name not in names:
            names.append(name)
    for name in document.get("scenarios", {}) or {}:
        if name not in names:
            names.append(name)
    return names


def _hop_stats(runs: list[dict]) -> dict[str, dict[str, Any]]:
    """Summarize every per-hop metric present in the scenario's runs."""
    stats: dict[str, dict[str, Any]] = {}
    for hop in HOP_LABELS:
        values = [run.get("hops", {}).get(hop) for run in runs]
        stats[hop] = summarize([v for v in values if v is not None])
    return stats


def _fmt_runs(block: dict[str, Any] | None) -> str:
    if not block:
        return "TBD (not run yet)"
    completed = block.get("runs_completed", 0)
    requested = block.get("runs_requested", 0)
    return f"{completed}/{requested}"


def render_report(document: dict[str, Any], input_path: Path) -> str:
    """Render the full REPORT.md markdown text for a results document."""
    schema_version = document.get("schema_version", "TBD")
    generated_at = document.get("generated_at") or "TBD"
    status = document.get("status") or "TBD"
    status_note = document.get("status_note") or ""
    environment = document.get("environment") or {}

    lines: list[str] = []
    lines.append("# VoxBench Benchmark Report")
    lines.append("")
    lines.append(f"- **Generated:** {generated_at} (from results file `{input_path}`)")
    lines.append(f"- **Results source:** `{input_path}`")
    lines.append(f"- **Schema version:** {schema_version}")
    lines.append(f"- **Run status:** {status}")
    if status_note:
        lines.append(f"- **Status note:** {status_note}")
    lines.append("")
    lines.append(
        "> **Honesty notice:** this report is generated from "
        "`benchmarks/results.json` by `harness/report.py`. Every value marked "
        "`TBD` is unmeasured — the offline-mock scaffold never fabricates "
        "numbers. All recorded values come from real runs (environment.mode: "
        "offline-deterministic-mock), never from live external APIs."
    )
    lines.append("")

    # ---- Executive Summary -------------------------------------------------
    lines.append("## Executive Summary")
    lines.append("")
    lines.append("| Scenario | Packet Loss | Runs | TTFA p50 (ms) | TTFA p95 (ms) | TTFA p99 (ms) | Barge-in p50 (ms) | Barge-in p95 (ms) | Run Status |")
    lines.append("|---|---|---|---|---|---|---|---|---|")

    blocks: dict[str, dict[str, Any] | None] = {}
    for name in _scenario_names(document):
        block = (document.get("results") or {}).get(name)
        blocks[name] = block
        cfg = (document.get("scenarios") or {}).get(name) or SCENARIOS.get(name) or {}
        loss = cfg.get("packet_loss_pct", "TBD")
        if isinstance(loss, (int, float)) and not isinstance(loss, bool):
            loss = f"{loss:g}%"
        if block is None:
            lines.append(
                f"| {name} | {loss} | TBD | TBD | TBD | TBD | TBD | TBD | not run yet |"
            )
            continue

        summary = dict(compute_summary(block.get("runs") or []))
        summary.update(block.get("summary") or {})
        ttfa = summary.get("ttfa") or {}
        barge = summary.get("barge_in") or {}
        lines.append(
            "| {name} | {loss} | {runs} | {ttfa_p50} | {ttfa_p95} | {ttfa_p99} | "
            "{bi_p50} | {bi_p95} | {status} |".format(
                name=name,
                loss=loss,
                runs=_fmt_runs(block),
                ttfa_p50=format_value(ttfa.get("p50")),
                ttfa_p95=format_value(ttfa.get("p95")),
                ttfa_p99=format_value(ttfa.get("p99")),
                bi_p50=format_value(barge.get("p50")),
                bi_p95=format_value(barge.get("p95")),
                status=block.get("status") or "TBD",
            )
        )
    lines.append("")

    # ---- Per-scenario sections ---------------------------------------------
    lines.append("## Scenario Sections")
    lines.append("")
    for name in _scenario_names(document):
        block = blocks[name]
        cfg = (document.get("scenarios") or {}).get(name) or SCENARIOS.get(name) or {}
        description = cfg.get("description", "TBD")
        lines.append(f"### {name}")
        lines.append("")
        lines.append(description)
        lines.append("")
        if block is None:
            lines.append("**Status: not run yet.** No runs recorded for this scenario.")
            lines.append("")
        else:
            detail_loss = cfg.get("packet_loss_pct", "TBD")
            if isinstance(detail_loss, (int, float)) and not isinstance(detail_loss, bool):
                detail_loss = f"{detail_loss:g}%"
            lines.append(
                "- Runs: {runs} · Packet loss: {loss} · Jitter: {jitter} ms · "
                "Barge-in: {barge} · Seed: {seed}".format(
                    runs=_fmt_runs(block),
                    loss=detail_loss,
                    jitter=cfg.get("jitter_ms", "TBD"),
                    barge="enabled" if cfg.get("barge_in_enabled") else "disabled",
                    seed=cfg.get("seed", "TBD"),
                )
            )
            lines.append("")

            lines.append("| Metric | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |")
            lines.append("|---|---|---|---|---|---|---|")
            stats = dict(compute_summary(block.get("runs") or []))
            stats.update(block.get("summary") or {})
            for metric_key, metric_label in _METRIC_LABELS.items():
                stats_row = stats.get(metric_key) or {}
                lines.append(
                    "| {label} | {p50} | {p95} | {p99} | {mean} | {stdev} | {count} |".format(
                        label=metric_label,
                        p50=format_value(stats_row.get("p50")),
                        p95=format_value(stats_row.get("p95")),
                        p99=format_value(stats_row.get("p99")),
                        mean=format_value(stats_row.get("mean")),
                        stdev=format_value(stats_row.get("stdev")),
                        count=stats_row.get("count", 0),
                    )
                )
            lines.append("")

            hops = _hop_stats(block.get("runs") or [])
            lines.append("#### Per-Hop Breakdown")
            lines.append("")
            lines.append("| Hop | p50 (ms) | p95 (ms) | p99 (ms) | mean (ms) | stdev (ms) | samples |")
            lines.append("|---|---|---|---|---|---|---|")
            for hop_key, hop_label in HOP_LABELS.items():
                row = hops[hop_key]
                lines.append(
                    "| {label} (`{key}`) | {p50} | {p95} | {p99} | {mean} | {stdev} | {count} |".format(
                        label=hop_label,
                        key=hop_key,
                        p50=format_value(row.get("p50")),
                        p95=format_value(row.get("p95")),
                        p99=format_value(row.get("p99")),
                        mean=format_value(row.get("mean")),
                        stdev=format_value(row.get("stdev")),
                        count=row.get("count", 0),
                    )
                )
            lines.append("")

    # ---- Targets -----------------------------------------------------------
    lines.append("## Reference Bands and VoxBench Targets")
    lines.append("")
    lines.append(
        "Rows tagged 'README published reference' come from the Published "
        "Internet Benchmark Reference in `README.md`; rows tagged 'VoxBench "
        "target' are project targets asserted by the benchmark definition, not "
        "published measurements."
    )
    lines.append("")
    lines.append("| Target | Value | Source |")
    lines.append("|---|---|---|")
    lines.append("| Human conversational gap | ~200 ms (comfort up to ~500 ms) | README published reference |")
    lines.append("| TTFA — enterprise gold standard | <300 ms | README published reference |")
    lines.append("| TTFA — optimized 2025–2026 WebRTC stacks | 400–600 ms p50 | README published reference |")
    lines.append("| TTFA — traditional cascading pipelines (2025) | ~1,300–1,600 ms | README published reference |")
    lines.append("| Barge-in stop latency (VoxBench target) | <50 ms | VoxBench target |")
    lines.append("| VAD hop reference band | ~50–100 ms | README published reference |")
    lines.append("| STT hop reference band | ~100–150 ms | README published reference |")
    lines.append("| LLM first-token hop reference band | ~150–300 ms | README published reference |")
    lines.append("| TTS hop reference band | ~100–200 ms | README published reference |")
    lines.append("")

    # ---- Methodology -------------------------------------------------------
    lines.append("## Methodology")
    lines.append("")
    lines.append(
        "- **Deterministic, offline-mock-only.** The harness runs entirely "
        "against local code and synthetic 20 ms PCM frames; no live service, "
        "network endpoint or API key is contacted, and no measurement is ever "
        "estimated or back-filled."
    )
    lines.append(
        "- **Seeded chaos.** Each scenario carries a fixed seed and the "
        "relay-rs chaos configuration (`jitter_ms`, `packet_loss_pct`, "
        "`barge_in_enabled`), so a re-run reproduces the same conditions "
        "exactly."
    )
    lines.append(
        "- **Scenario set (STEPS.md Step 4).** `packet_loss_0` (0%), "
        "`packet_loss_5` (5%), `packet_loss_15` (15%) — 200+ simulated "
        "voice turns each."
    )
    lines.append(
        "- **Metrics.** TTFA is time-to-first-audio per turn; barge-in stop "
        "latency is trigger-to-audio-silence. Percentiles use linear "
        "interpolation between closest ranks (`harness/metrics.py`); stdev is "
        "the sample standard deviation."
    )
    lines.append(
        "- **Environment.** Result header records CPU as `TBD` together with the "
        "verified toolchain versions probed at run time; uninstalled toolchains "
        "report `TBD` rather than a fabricated value."
    )
    lines.append("")

    # ---- Reproducibility ---------------------------------------------------
    lines.append("## Reproducibility")
    lines.append("")
    lines.append("Run from the `benchmarks/` directory:")
    lines.append("")
    lines.append("```bash")
    lines.append("# Run the benchmark (Step 4 target: 200+ runs per scenario)")
    lines.append("python -m harness.runner --scenarios all --runs 200 --output results.json")
    lines.append("")
    lines.append("# Regenerate this report from a results file")
    lines.append("python -m harness.report --input results.json --output REPORT.md")
    lines.append("")
    lines.append("# Non-destructive smoke check (defaults shown)")
    lines.append("python -m harness.runner --runs 2 --output data/smoke.json")
    lines.append("python -m harness.report --input data/smoke.json --output data/smoke.md")
    lines.append("rm -f data/smoke.json data/smoke.md")
    lines.append("```")
    lines.append("")

    if environment:
        lines.append("### Environment recorded in this run")
        lines.append("")
        lines.append("| Field | Value |")
        lines.append("|---|---|")
        for key, value in environment.items():
            lines.append(f"| {key} | {value} |")
        lines.append("")

    lines.append("---")
    lines.append("")
    lines.append(
        "_Template generated by `harness/report.py` (Step 1 scaffold). "
        "No benchmark numbers are recorded until STEPS.md Step 4 runs the "
        "offline-mock sweep._"
    )
    lines.append("")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m harness.report",
        description="Render REPORT.md markdown from a VoxBench results JSON file.",
    )
    parser.add_argument(
        "--input",
        default="results.json",
        help="Input results JSON path (default: results.json).",
    )
    parser.add_argument(
        "--output",
        default="REPORT.md",
        help="Output markdown path (default: REPORT.md). Parent dirs are created.",
    )
    args = parser.parse_args(argv)

    in_path = Path(args.input)
    if not in_path.is_file():
        print(f"error: input file not found: {in_path}", file=sys.stderr)
        return 2

    document = _load(in_path)
    markdown = render_report(document, in_path)

    out_path = Path(args.output)
    if out_path.parent and not out_path.parent.exists():
        out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(markdown, encoding="utf-8")

    print(f"read:  {in_path}")
    print(f"wrote: {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())