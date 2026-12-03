"""Benchmark scenario definitions for VoxBench (STEPS.md Step 4).

Step 4 requires: *Run 200+ simulated voice turns across 0%, 5%, 15%
packet loss; record p50/p95/p99 TTFA & barge-in stop latency in
benchmarks/results.json + REPORT.md.*

Each entry mirrors the chaos config struct owned by
``services/relay-rs/src/chaos/config.rs`` (``jitter_ms``,
``packet_loss_pct``, ``barge_in_enabled``, ``seed``). The seeded RNG makes
every run reproducible; the actual frame injection is implemented in
Step 2 (relay-rs chaos injector) and Step 3 (relay session), so this
module holds *configuration only* and no measured values.
"""

from __future__ import annotations

__all__ = [
    "SCENARIOS",
    "SCENARIO_ORDER",
    "DEFAULT_RUNS",
    "scenario_names",
    "resolve_names",
]

#: Runs per scenario required by STEPS.md Step 4 (>=200 simulated turns).
DEFAULT_RUNS = 200

#: Ordered scenario definitions. Order is presentation order in the report.
SCENARIOS: dict[str, dict] = {
    "packet_loss_0": {
        "name": "packet_loss_0",
        "packet_loss_pct": 0,
        "jitter_ms": 0,
        "barge_in_enabled": True,
        "seed": 0,
        "runs": DEFAULT_RUNS,
        "description": "Baseline: clean network path, 0% injected packet loss, no jitter.",
    },
    "packet_loss_5": {
        "name": "packet_loss_5",
        "packet_loss_pct": 5,
        "jitter_ms": 5,
        "barge_in_enabled": True,
        "seed": 5,
        "runs": DEFAULT_RUNS,
        "description": "Mild degradation: 5% injected packet loss with 5 ms jitter.",
    },
    "packet_loss_15": {
        "name": "packet_loss_15",
        "packet_loss_pct": 15,
        "jitter_ms": 15,
        "barge_in_enabled": True,
        "seed": 15,
        "runs": DEFAULT_RUNS,
        "description": "Worst-case stress: 15% injected packet loss with 15 ms jitter (chaos slider max).",
    },
}

#: Canonical scenario order for deterministic iteration/reporting.
SCENARIO_ORDER: tuple[str, ...] = ("packet_loss_0", "packet_loss_5", "packet_loss_15")


def scenario_names() -> tuple[str, ...]:
    """Return the known scenario names in canonical order."""
    return SCENARIO_ORDER


def resolve_names(raw: str | list[str] | tuple[str, ...] | None) -> list[str]:
    """Resolve a CLI/--scenarios value into a canonical ordered name list.

    Accepts a comma-separated string (``"packet_loss_0,packet_loss_5"``),
    the literals ``"all"`` / ``"*"``, a sequence, or ``None`` (all
    scenarios). Raises ``ValueError`` on unknown names so typos fail
    loudly instead of silently dropping a scenario.
    """
    if raw is None:
        wants = list(SCENARIO_ORDER)
    elif isinstance(raw, str):
        stripped = raw.strip()
        if stripped.lower() in {"all", "*", ""}:
            wants = list(SCENARIO_ORDER)
        else:
            wants = [part.strip() for part in stripped.split(",") if part.strip()]
    else:
        wants = [str(part).strip() for part in raw if str(part).strip()]
        if not wants:
            wants = list(SCENARIO_ORDER)

    unknown = [name for name in wants if name not in SCENARIOS]
    if unknown:
        known = ", ".join(SCENARIO_ORDER)
        raise ValueError(
            f"unknown scenario(s): {', '.join(unknown)} (known scenarios: {known})"
        )

    # Preserve canonical order, dropping duplicates.
    ordered: list[str] = []
    for name in SCENARIO_ORDER:
        if name in wants and name not in ordered:
            ordered.append(name)
    return ordered