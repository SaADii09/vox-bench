"""Statistics helpers for the VoxBench benchmark harness.

Percentiles use linear interpolation between closest ranks (the
``statistics.quantiles(method="inclusive")`` convention, identical to
NumPy's default ``method="linear"``):

    rank = (q / 100) * (n - 1);  value = data[lo] + (data[hi] - data[lo]) * frac

``compute_summary`` aggregates a metric (TTFA total, per-hop latency,
barge-in stop latency) into ``count``/``p50``/``p95``/``p99``/``mean``/
``stdev``. Empty input yields ``count: 0`` with every value ``None`` --
that is how the honest placeholder scaffold reports "not measured yet"
without inventing numbers. Callers render ``None`` as ``TBD``/``n/a``.
"""

from __future__ import annotations

import math
import statistics
from typing import Any, Iterable, Sequence

__all__ = ["percentile", "summarize", "compute_summary", "format_value"]

#: Percentile levels reported for every metric (STEPS.md Step 4).
PERCENTILES: tuple[int, ...] = (50, 95, 99)


def percentile(values: Sequence[float], q: float) -> float | None:
    """Return the ``q``-th percentile (0-100) via linear interpolation.

    ``None`` for empty input, so "no runs yet" never coerces to 0.0 ms.
    """
    data = sorted(float(v) for v in values)
    n = len(data)
    if n == 0:
        return None
    if n == 1:
        return data[0]

    rank = (float(q) / 100.0) * (n - 1)
    lo = math.floor(rank)
    hi = math.ceil(rank)
    if lo == hi:
        return data[lo]
    frac = rank - lo
    return data[lo] + (data[hi] - data[lo]) * frac


def summarize(values: Iterable[float] | None) -> dict[str, Any]:
    """Summarize a numeric series into count/p50/p95/p99/mean/stdev.

    ``stdev`` is the sample standard deviation (``statistics.stdev``),
    so it is ``None`` for fewer than two samples.
    """
    data = [float(v) for v in (values or []) if v is not None]
    count = len(data)
    if count == 0:
        return {
            "count": 0,
            "p50": None,
            "p95": None,
            "p99": None,
            "mean": None,
            "stdev": None,
        }

    return {
        "count": count,
        "p50": percentile(data, 50),
        "p95": percentile(data, 95),
        "p99": percentile(data, 99),
        "mean": statistics.fmean(data),
        "stdev": statistics.stdev(data) if count >= 2 else None,
    }


def compute_summary(
    runs: Iterable[Any],
    ttfa_key: str = "ttfa_ms",
    barge_in_key: str = "barge_in_stop_ms",
) -> dict[str, dict[str, Any]]:
    """Compute the ``ttfa_ms`` and ``barge_in_stop_ms`` summaries for runs.

    ``runs`` may be a sequence of run dicts (``harness.runner.RunResult``
    output) or a pre-filtered list of numbers per metric. Missing keys
    and ``None`` values are skipped, so placeholder runs (all nulls)
    return ``count: 0`` summaries instead of zeros.
    """
    run_list = list(runs or [])
    ttfa_samples: list[float] = []
    barge_in_samples: list[float] = []
    for run in run_list:
        if isinstance(run, dict):
            ttfa = run.get(ttfa_key)
            stop = run.get(barge_in_key)
        else:
            ttfa = getattr(run, ttfa_key, None)
            stop = getattr(run, barge_in_key, None)
        if ttfa is not None:
            ttfa_samples.append(float(ttfa))
        if stop is not None:
            barge_in_samples.append(float(stop))

    return {
        "ttfa": summarize(ttfa_samples),
        "barge_in": summarize(barge_in_samples),
    }


def format_value(value: float | None, digits: int = 1, missing: str = "TBD") -> str:
    """Format a measured value, or return ``missing`` when unmeasured."""
    if value is None:
        return missing
    return f"{value:.{digits}f}"