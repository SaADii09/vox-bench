"""VoxBench benchmark harness (deterministic, offline-mock-only).

Module layout:
- ``scenarios``: chaos scenario definitions for STEPS.md Step 4
  (``packet_loss_0`` / ``packet_loss_5`` / ``packet_loss_15``).
- ``runner``: argparse entry point (``--scenarios``/``--runs``/``--output``)
  and an ``async`` run loop that writes a results JSON file.
- ``metrics``: percentile interpolation plus per-metric summaries
  (p50/p95/p99/mean/stdev).
- ``report``: renders ``REPORT.md`` markdown from a results JSON file via
  package-relative imports so ``python -m harness.report`` works.

Honesty contract: this scaffold never fabricates numbers. Simulation
modules (relay-rs chaos injector, voice-py offline mocks) arrive in
Steps 2-3, so every measured field is emitted as an explicit placeholder
(null in JSON, ``TBD``/``n/a`` in the rendered report) until Step 4 runs
the real 200-turn sweep per scenario.
"""

from __future__ import annotations

from .runner import SCHEMA_VERSION, HOP_KEYS, Scenario, RunResult, run_turn, run_scenario, run_benchmark, main as run_main
from .metrics import percentile, summarize, compute_summary, format_value
from .scenarios import SCENARIOS, SCENARIO_ORDER, DEFAULT_RUNS, scenario_names, resolve_names

__all__ = [
    "__version__",
    "SCHEMA_VERSION",
    "HOP_KEYS",
    "Scenario",
    "RunResult",
    "run_turn",
    "run_scenario",
    "run_benchmark",
    "run_main",
    "percentile",
    "summarize",
    "compute_summary",
    "format_value",
    "SCENARIOS",
    "SCENARIO_ORDER",
    "DEFAULT_RUNS",
    "scenario_names",
    "resolve_names",
]

__version__ = "0.1.0"