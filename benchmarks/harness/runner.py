"""VoxBench benchmark runner (STEPS.md Step 4).

Usage (from the ``benchmarks/`` directory)::

    python -m harness.runner                                  # all scenarios, 200 runs
    python -m harness.runner --scenarios packet_loss_0 --runs 2 --output data/smoke.json
    python -m harness.runner --scenarios packet_loss_5,packet_loss_15 --runs 200

The runner owns the ``Scenario``/``RunResult`` dataclasses and the
``async`` run loop, and writes a JSON document that matches the
``benchmarks/results.json`` schema stub. It is deliberately
**offline-mock-only**: it never dials a live service and never fabricates
timings. Until the Step 2 relay-rs chaos injector and Step 3 relay
session exist, every measured field is an explicit ``None`` (rendered as
``TBD``/``n/a`` downstream) and each result block is tagged
``"status": "placeholder"``. Step 4 replaces the placeholder run body
with the real hop-measuring turn loop; the JSON contract stays the same.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import platform
import subprocess
import sys
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .scenarios import DEFAULT_RUNS, SCENARIOS, SCENARIO_ORDER, resolve_names

__all__ = [
    "SCHEMA_VERSION",
    "HOP_KEYS",
    "Scenario",
    "RunResult",
    "run_turn",
    "run_scenario",
    "run_benchmark",
    "main",
]

#: Bumped whenever the results JSON layout changes incompatibly.
SCHEMA_VERSION = 1

#: Per-hop timestamp fields (see SPEC.md §1 and the relay-rs hop struct).
HOP_KEYS: tuple[str, ...] = (
    "relay_ingest_ms",
    "vad_ms",
    "stt_ms",
    "llm_first_token_ms",
    "tts_first_audio_ms",
    "relay_egress_ms",
)

#: Runs required by STEPS.md Step 4 ("200+ simulated voice turns").
REQUIRED_RUNS = 200


@dataclass(frozen=True)
class Scenario:
    """A resolved benchmark scenario (one row of scenarios.SCENARIOS)."""

    name: str
    packet_loss_pct: float
    jitter_ms: int
    barge_in_enabled: bool
    seed: int
    runs: int
    description: str = ""

    @classmethod
    def from_config(cls, name: str, runs: int | None = None) -> "Scenario":
        """Build a Scenario from scenarios.SCENARIOS, overriding run count."""
        cfg = dict(SCENARIOS[name])
        if runs is not None:
            cfg["runs"] = runs
        return cls(
            name=name,
            packet_loss_pct=float(cfg["packet_loss_pct"]),
            jitter_ms=int(cfg["jitter_ms"]),
            barge_in_enabled=bool(cfg["barge_in_enabled"]),
            seed=int(cfg["seed"]),
            runs=int(cfg["runs"]),
            description=str(cfg["description"]),
        )


@dataclass
class RunResult:
    """One simulated voice turn. All measurements are optional (None = unmeasured)."""

    scenario: str
    run_index: int
    ttfa_ms: float | None = None
    barge_in_stop_ms: float | None = None
    hops: dict[str, float | None] = field(default_factory=dict)
    status: str = "placeholder"
    note: str = ""

    def __post_init__(self) -> None:
        if not self.hops:
            self.hops = dict.fromkeys(HOP_KEYS)


def _tool_version(argv: list[str]) -> str:
    """Best-effort first line of `argv --version`, or 'TBD' when unavailable.

    On Windows some toolchains (``npm``) ship as ``.cmd`` shims that
    ``subprocess`` cannot create directly, so a ``cmd /c`` fallback is
    attempted before giving up and reporting the honest 'TBD'.
    """
    attempts = [argv]
    if os.name == "nt":
        attempts.append(["cmd", "/c", " ".join(argv)])

    for cmd in attempts:
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=30,
                check=False,
            )
        except (OSError, subprocess.SubprocessError):
            continue
        if proc.returncode != 0:
            continue
        line = (proc.stdout or proc.stderr).strip().splitlines()
        if line:
            return line[0].strip()
    return "TBD"


def _environment() -> dict[str, Any]:
    """Environment block: TBD cpu plus the verified toolchain versions.

    Toolchain versions are probed at run time (python is verified in
    process); anything not installed reports as 'TBD' instead of a
    fabricated value. The CPU string is intentionally 'TBD' because the
    Step 4 hardware host is not pinned yet.
    """
    return {
        "cpu": "TBD",
        "os": platform.platform(),
        "python": platform.python_version(),  # verified in-process
        "rustc": _tool_version(["rustc", "--version"]),
        "cargo": _tool_version(["cargo", "--version"]),
        "node": _tool_version(["node", "--version"]),
        "npm": _tool_version(["npm", "--version"]),
        "notes": (
            "cpu=TBD: benchmark host not pinned until the Step 4 run; "
            "uninstalled toolchains report TBD instead of being invented."
        ),
    }


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


async def run_turn(scenario: Scenario, run_index: int) -> RunResult:
    """Simulate one voice turn for `scenario`.

    PLACEHOLDER (Steps 2-3 pending): the real implementation drives a
    20 ms PCM frame stream through the relay-rs chaos injector
    (jitter/packet-loss/barge-in) and the voice-py offline mock pipeline,
    then derives ttfa_ms = first_audio_ms - ingest_ns and
    barge_in_stop_ms = barge_in_stop_ns - barge_in_request_ns. Until then
    every measurement stays None — the scaffold must not invent numbers.
    """
    await asyncio.sleep(0)  # yield to the loop; keeps the coroutine async-shaped
    return RunResult(
        scenario=scenario.name,
        run_index=run_index,
        status="placeholder",
        note=(
            "offline-mock harness placeholder: no hop measurement wired in "
            "(relay-rs chaos injector lands in Step 2, relay session in Step 3)"
        ),
    )


async def run_scenario(scenario: Scenario) -> dict[str, Any]:
    """Run every turn for one scenario and assemble its result block."""
    runs = [await run_turn(scenario, index) for index in range(scenario.runs)]
    return {
        "scenario": scenario.name,
        "packet_loss_pct": scenario.packet_loss_pct,
        "jitter_ms": scenario.jitter_ms,
        "barge_in_enabled": scenario.barge_in_enabled,
        "seed": scenario.seed,
        "runs_requested": scenario.runs,
        "runs_completed": len(runs),
        "status": "placeholder",
        "note": (
            "All measurements are null by design: Step 2/Step 3 simulation "
            "modules are not wired in yet. Run counts and chaos config are real."
        ),
        "summary": {
            "ttfa": {
                "count": 0,
                "p50": None,
                "p95": None,
                "p99": None,
                "mean": None,
                "stdev": None,
            },
            "barge_in": {
                "count": 0,
                "p50": None,
                "p95": None,
                "p99": None,
                "mean": None,
                "stdev": None,
            },
        },
        "runs": [asdict(run) for run in runs],
    }


async def run_benchmark(
    scenario_names: list[str], runs: int | None = None
) -> dict[str, Any]:
    """Run the requested scenarios and return the full results document."""
    scenarios = [Scenario.from_config(name, runs=runs) for name in scenario_names]
    blocks = await asyncio.gather(*(run_scenario(s) for s in scenarios))

    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": _now(),
        "environment": _environment(),
        "scenarios": {
            s.name: {
                "packet_loss_pct": s.packet_loss_pct,
                "jitter_ms": s.jitter_ms,
                "barge_in_enabled": s.barge_in_enabled,
                "seed": s.seed,
                "runs": s.runs,
                "description": s.description,
            }
            for s in scenarios
        },
        "results": {block["scenario"]: block for block in blocks},
        "status": "placeholder",
        "status_note": (
            "Offline-mock-only scaffold: chaos config, seeds and run counts are "
            "real; every latency measurement is null until Steps 2-3 land. "
            "Trusted input for STEPS.md Step 4 (200 runs per scenario)."
        ),
    }


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m harness.runner",
        description=(
            "VoxBench offline-mock benchmark runner. Writes a results JSON "
            "matching benchmarks/results.json. No live services are contacted "
            "and no numbers are fabricated."
        ),
    )
    parser.add_argument(
        "--scenarios",
        default=",".join(SCENARIO_ORDER),
        help=(
            "Comma-separated scenario names to run (or 'all'). Known: "
            + ", ".join(SCENARIO_ORDER)
            + f". Default: all ({DEFAULT_RUNS} runs each)."
        ),
    )
    parser.add_argument(
        "--runs",
        type=int,
        default=None,
        help=(
            "Runs per scenario, overriding each scenario default. "
            f"Step 4 requires >= {REQUIRED_RUNS}. Default: {DEFAULT_RUNS}."
        ),
    )
    parser.add_argument(
        "--output",
        default="results.json",
        help="Output JSON path (default: results.json). Parent dirs are created.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = _parse_args(argv)

    try:
        names = resolve_names(args.scenarios)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    runs = args.runs
    if runs is not None and runs < 1:
        print("error: --runs must be >= 1", file=sys.stderr)
        return 2
    if runs is None:
        runs = DEFAULT_RUNS
    if runs < REQUIRED_RUNS:
        print(
            f"note: --runs {runs} is below the Step 4 requirement of "
            f"{REQUIRED_RUNS}+ turns per scenario; this is a smoke run only."
        )

    document = asyncio.run(run_benchmark(names, runs=runs))

    out_path = Path(args.output)
    if out_path.parent and not out_path.parent.exists():
        out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(
        json.dumps(document, indent=2) + "\n", encoding="utf-8"
    )

    print(f"VoxBench runner (offline mock, status=placeholder)")
    print(f"scenarios: {', '.join(names)}")
    for name in names:
        block = document["results"][name]
        print(
            f"  {name}: {block['runs_completed']}/{block['runs_requested']} runs "
            f"(measurements: 0 — Steps 2-3 pending)"
        )
    print(f"wrote: {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())