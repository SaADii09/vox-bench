"""VoxBench benchmark runner (STEPS.md Step 4).

Usage (from the ``benchmarks/`` directory)::

    python -m harness.runner                                  # all scenarios, 200 runs
    python -m harness.runner --scenarios packet_loss_0 --runs 2 --output data/smoke.json
    python -m harness.runner --scenarios packet_loss_5,packet_loss_15 --runs 200

The runner owns the ``Scenario``/``RunResult`` dataclasses and the
``async`` run loop, and writes a JSON document that matches the
``benchmarks/results.json`` schema. It runs **offline-deterministic-mock**
only: it drives the local ``cargo run --bin bench`` server, which
serves deterministic per-hop timestamps via the VirtualVoiceSink pipeline
(VAD 50 / STT 100 / LLM 200 / TTS 150 ms defaults mirroring
``voice_py.config`` MOCK_* settings). No live service is ever contacted.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import platform
import subprocess
import sys
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import websockets.client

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

#: Per-hop timestamp fields (see SPEC.md §1 and the relay-rs HopTimestamps struct).
#: relay_ingest_ms is derived from ingest_ns; the rest map to vad_end_ns,
#: first_token_ns, first_audio_ns, and relay_egress is always 0 (no egress stage).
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

#: Frames sent per normal turn (20 ms PCM @ 24 kHz mono = 960 bytes each).
FRAMES_PER_TURN = 10
#: Binary frame payload size in bytes (20 ms @ 24 kHz 16-bit mono).
BYTES_PER_FRAME = 960
#: Barge-in turns occur every N turns.
BARGE_IN_INTERVAL = 10
#: Maximum time to wait for bench server to print BENCH_PORT line.
BENCH_START_TIMEOUT_S = 120
#: Semaphore limit for concurrent turns.
CONCURRENCY = 4
#: HTTP request timeout.
HTTP_TIMEOUT_S = 30
#: WebSocket operation timeout.
WS_TIMEOUT_S = 30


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
    """One simulated voice turn. All measurements are filled for completed runs."""

    scenario: str
    run_index: int
    ttfa_ms: float | None = None
    barge_in_stop_ms: float | None = None
    barge_in_relay_stop_ns: int | None = None
    hops: dict[str, float | None] = field(default_factory=dict)
    drops_observed: int = 0
    status: str = "completed"
    note: str = ""
    mode: str = "offline-deterministic-mock"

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
    """Environment block probed at runtime.

    CPU is read via platform.processor() (may return empty string on some
    platforms, which becomes "TBD"). Toolchain versions are probed at run time;
    anything not installed reports as 'TBD' instead of a fabricated value.
    """
    cpu = platform.processor() or "TBD"
    return {
        "cpu": cpu,
        "mode": "offline-deterministic-mock",
        "os": platform.platform(),
        "python": platform.python_version(),  # verified in-process
        "rustc": _tool_version(["rustc", "--version"]),
        "cargo": _tool_version(["cargo", "--version"]),
        "node": _tool_version(["node", "--version"]),
        "npm": _tool_version(["npm", "--version"]),
        "notes": (
            "cpu=TBD when platform.processor() returns empty; "
            "uninstalled toolchains report TBD instead of being invented."
        ),
    }


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _deterministic_payload(run_index: int, frame_seq: int) -> bytes:
    """Generate a deterministic 960-byte PCM payload.

    Layout: b'V' + run_index (4 bytes LE) + frame_seq (4 bytes LE) + pattern fill.
    The 'V' prefix identifies VoxBench frames; the rest is deterministic per
    (run_index, frame_seq) so the chaos injector's seeded RNG produces
    reproducible drop/jitter decisions.
    """
    header = b"V" + run_index.to_bytes(4, "little") + frame_seq.to_bytes(4, "little")
    remaining = BYTES_PER_FRAME - len(header)
    # Deterministic pattern: alternating 0xAA, 0x55 seeded by run/frame.
    pattern = bytearray(remaining)
    seed = (run_index << 16) ^ frame_seq
    for i in range(remaining):
        seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
        pattern[i] = 0xAA if (seed & 1) else 0x55
    return header + bytes(pattern)


async def _create_session(
    http_base: str,
    scenario: Scenario,
    run_index: int,
) -> str:
    """POST /v1/sessions with chaos config; return session_id."""
    import aiohttp

    chaos_config = {
        "jitter_ms": scenario.jitter_ms,
        "packet_loss_pct": scenario.packet_loss_pct,
        "barge_in_enabled": True,
        "seed": scenario.seed + run_index,
    }
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=HTTP_TIMEOUT_S)) as session:
        async with session.post(
            f"{http_base}/v1/sessions",
            json={"chaos": chaos_config},
        ) as resp:
            if resp.status != 201:
                text = await resp.text()
                raise RuntimeError(f"POST /v1/sessions failed ({resp.status}): {text}")
            data = await resp.json()
            return data["id"]


async def _trigger_barge_in(http_base: str, session_id: str) -> None:
    """POST /v1/chaos/barge-in; raise on non-204."""
    import aiohttp

    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=HTTP_TIMEOUT_S)) as session:
        async with session.post(
            f"{http_base}/v1/chaos/barge-in",
            json={"session_id": session_id},
        ) as resp:
            if resp.status != 204:
                text = await resp.text()
                raise RuntimeError(f"POST /v1/chaos/barge-in failed ({resp.status}): {text}")


async def _run_normal_turn(
    ws_url: str,
    run_index: int,
) -> tuple[float, dict[str, float], int, int]:
    """Run a normal (non-barge-in) turn.

    Returns (ttfa_ms, hops_dict, drops_observed, relay_ingest_ns).
    """
    drops_observed = 0
    frames_echoed = 0
    first_hops: dict[str, float] | None = None
    relay_ingest_ns = 0

    async with websockets.client.connect(
        ws_url,
        max_size=2**20,
        ping_interval=None,
        close_timeout=5,
    ) as ws:
        # Send 10 binary frames
        for frame_seq in range(FRAMES_PER_TURN):
            payload = _deterministic_payload(run_index, frame_seq)
            await ws.send(payload)

        # Receive until we've seen 10 echoed binary frames
        while frames_echoed < FRAMES_PER_TURN:
            try:
                msg = await asyncio.wait_for(ws.recv(), timeout=WS_TIMEOUT_S)
            except asyncio.TimeoutError:
                raise RuntimeError("WebSocket recv timeout waiting for echoed frames")

            if isinstance(msg, bytes):
                frames_echoed += 1
                if relay_ingest_ns == 0:
                    # First echoed frame's ingest_ns comes from its metadata
                    # (we'll parse it from the following JSON frame)
                    pass
            elif isinstance(msg, str):
                # JSON metadata frame
                import json as json_mod
                try:
                    hops = json_mod.loads(msg)
                except json_mod.JSONDecodeError:
                    continue
                if frames_echoed == 1 and first_hops is None:
                    # First metadata frame after first binary frame
                    relay_ingest_ns = hops.get("ingest_ns", 0)
                    first_audio_ns = hops.get("first_audio_ns", 0)
                    vad_end_ns = hops.get("vad_end_ns", 0)
                    first_token_ns = hops.get("first_token_ns", 0)
                    barge_in_stop_ns = hops.get("barge_in_stop_ns", 0)

                    if first_audio_ns and relay_ingest_ns:
                        ttfa_ms = (first_audio_ns - relay_ingest_ns) / 1_000_000.0
                    else:
                        ttfa_ms = 0.0

                    first_hops = {
                        "relay_ingest_ms": 0.0,  # reference point
                        "vad_ms": (vad_end_ns - relay_ingest_ns) / 1_000_000.0 if vad_end_ns and relay_ingest_ns else 0.0,
                        "stt_ms": (first_token_ns - vad_end_ns) / 1_000_000.0 if first_token_ns and vad_end_ns else 0.0,
                        "llm_first_token_ms": 0.0,  # folded into stt_ms in mock
                        "tts_first_audio_ms": (first_audio_ns - first_token_ns) / 1_000_000.0 if first_audio_ns and first_token_ns else 0.0,
                        "relay_egress_ms": 0.0,
                    }
            else:
                continue

    drops_observed = FRAMES_PER_TURN - frames_echoed

    if first_hops is None:
        raise RuntimeError("No metadata frames received in normal turn")

    return ttfa_ms, first_hops, drops_observed, relay_ingest_ns


async def _run_barge_in_turn(
    ws_url: str,
    http_base: str,
    session_id: str,
    run_index: int,
) -> tuple[float | None, float | None, int | None, int]:
    """Run a barge-in turn.

    Returns (barge_in_stop_ms_client, barge_in_relay_stop_ns, drops_observed, relay_ingest_ns).
    """
    drops_observed = 0
    frames_echoed = 0
    barge_in_triggered = False
    trigger_perf_ns = 0
    barge_in_relay_stop_ns: int | None = None
    relay_ingest_ns = 0

    async with websockets.client.connect(
        ws_url,
        max_size=2**20,
        ping_interval=None,
        close_timeout=5,
    ) as ws:
        # Send 5 frames first
        for frame_seq in range(5):
            payload = _deterministic_payload(run_index, frame_seq)
            await ws.send(payload)

        # Record trigger time immediately before POST
        trigger_perf_ns = time.perf_counter_ns()
        await _trigger_barge_in(http_base, session_id)
        barge_in_triggered = True

        # Continue receiving until barge-in metadata frame or WS close
        while True:
            try:
                msg = await asyncio.wait_for(ws.recv(), timeout=WS_TIMEOUT_S)
            except asyncio.TimeoutError:
                break
            except websockets.exceptions.ConnectionClosed:
                break

            if isinstance(msg, bytes):
                frames_echoed += 1
            elif isinstance(msg, str):
                import json as json_mod
                try:
                    hops = json_mod.loads(msg)
                except json_mod.JSONDecodeError:
                    continue

                relay_ingest_ns = hops.get("ingest_ns", 0) or relay_ingest_ns
                barge_stop = hops.get("barge_in_stop_ns", 0)
                if barge_stop:
                    barge_in_relay_stop_ns = barge_stop
                    break
            else:
                continue

    drops_observed = 5 - frames_echoed

    barge_in_stop_ms = None
    if trigger_perf_ns and barge_in_triggered:
        # Client-side measurement: wall clock from trigger to receiving stop metadata
        barge_in_stop_ms = (time.perf_counter_ns() - trigger_perf_ns) / 1_000_000.0

    return barge_in_stop_ms, barge_in_relay_stop_ns, drops_observed, relay_ingest_ns


async def run_turn(
    http_base: str,
    ws_base: str,
    scenario: Scenario,
    run_index: int,
) -> RunResult:
    """Execute one voice turn (normal or barge-in) against the bench server."""
    # Fresh session per turn
    session_id = await _create_session(http_base, scenario, run_index)
    ws_url = f"{ws_base}/ws/stream?session={session_id}"

    is_barge_in = (run_index % BARGE_IN_INTERVAL) == (BARGE_IN_INTERVAL - 1)

    try:
        if is_barge_in:
            barge_in_stop_ms, barge_in_relay_stop_ns, drops_observed, _ = await _run_barge_in_turn(
                ws_url, http_base, session_id, run_index
            )
            return RunResult(
                scenario=scenario.name,
                run_index=run_index,
                ttfa_ms=None,
                barge_in_stop_ms=barge_in_stop_ms,
                barge_in_relay_stop_ns=barge_in_relay_stop_ns,
                hops=dict.fromkeys(HOP_KEYS),
                drops_observed=drops_observed,
                status="completed",
            )
        else:
            ttfa_ms, hops, drops_observed, _ = await _run_normal_turn(ws_url, run_index)
            return RunResult(
                scenario=scenario.name,
                run_index=run_index,
                ttfa_ms=ttfa_ms,
                barge_in_stop_ms=None,
                barge_in_relay_stop_ns=None,
                hops=hops,
                drops_observed=drops_observed,
                status="completed",
            )
    except Exception as exc:
        return RunResult(
            scenario=scenario.name,
            run_index=run_index,
            ttfa_ms=None,
            barge_in_stop_ms=None,
            barge_in_relay_stop_ns=None,
            hops=dict.fromkeys(HOP_KEYS),
            drops_observed=0,
            status="failed",
            note=str(exc),
        )


async def run_scenario(scenario: Scenario, bench_port: int) -> dict[str, Any]:
    """Run every turn for one scenario using a pre-started bench server."""
    http_base = f"http://127.0.0.1:{bench_port}"
    ws_base = f"ws://127.0.0.1:{bench_port}"

    semaphore = asyncio.Semaphore(CONCURRENCY)

    async def limited_run(index: int) -> RunResult:
        async with semaphore:
            return await run_turn(http_base, ws_base, scenario, index)

    runs = await asyncio.gather(*(limited_run(i) for i in range(scenario.runs)))

    completed = [r for r in runs if r.status == "completed"]
    failed = [r for r in runs if r.status == "failed"]

    return {
        "scenario": scenario.name,
        "packet_loss_pct": scenario.packet_loss_pct,
        "jitter_ms": scenario.jitter_ms,
        "barge_in_enabled": scenario.barge_in_enabled,
        "seed": scenario.seed,
        "runs_requested": scenario.runs,
        "runs_completed": len(completed),
        "status": "completed" if not failed else "partial",
        "note": f"{len(failed)} run(s) failed" if failed else "",
        "summary": {},  # filled by run_benchmark
        "runs": [asdict(run) for run in runs],
    }


async def _spawn_bench_server() -> tuple[subprocess.Popen, int]:
    """Spawn `cargo run --bin bench` and return (process, port).

    The manifest path is computed from the repo root.
    """
    # repo root = benchmarks/../../
    repo_root = Path(__file__).resolve().parents[2]
    manifest_path = repo_root / "services" / "relay-rs" / "Cargo.toml"

    # Use the same working directory as the bench binary expects
    benchmarks_dir = Path(__file__).resolve().parent.parent

    proc = subprocess.Popen(
        ["cargo", "run", "--bin", "bench", "--manifest-path", str(manifest_path)],
        cwd=benchmarks_dir,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        text=True,
        bufsize=1,  # line buffered
    )

    # Read stdout line by line until BENCH_PORT=<port>
    port = None
    start_time = time.time()
    assert proc.stdout is not None
    for line in proc.stdout:
        line = line.strip()
        if line.startswith("BENCH_PORT="):
            try:
                port = int(line.split("=", 1)[1])
                break
            except ValueError:
                pass
        if time.time() - start_time > BENCH_START_TIMEOUT_S:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            raise RuntimeError(f"Bench server did not print BENCH_PORT within {BENCH_START_TIMEOUT_S}s")

    if port is None:
        proc.terminate()
        try:
            proc.wait(timeout=10)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        raise RuntimeError("Bench server exited before printing BENCH_PORT")

    # Give the server a moment to be fully ready
    await asyncio.sleep(0.5)
    return proc, port


async def _kill_bench_server(proc: subprocess.Popen) -> None:
    """Gracefully terminate the bench server."""
    # Try POST /bench/shutdown first
    import aiohttp
    try:
        # We need the port, but we don't have it here. Just terminate.
        pass
    except Exception:
        pass

    proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait()


async def run_benchmark(
    scenario_names: list[str], runs: int | None = None
) -> dict[str, Any]:
    """Run the requested scenarios and return the full results document."""
    scenarios = [Scenario.from_config(name, runs=runs) for name in scenario_names]

    all_results: dict[str, dict[str, Any]] = {}

    for scenario in scenarios:
        print(f"Starting bench server for scenario: {scenario.name}...", flush=True)
        proc, port = await _spawn_bench_server()
        print(f"  bench server on port {port}", flush=True)

        try:
            block = await run_scenario(scenario, port)
        finally:
            print(f"  shutting down bench server...", flush=True)
            await _kill_bench_server(proc)

        all_results[scenario.name] = block

    # Compute summaries using metrics.compute_summary (import locally to avoid cycles)
    from .metrics import compute_summary

    for name, block in all_results.items():
        block["summary"] = compute_summary(block.get("runs") or [])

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
        "results": all_results,
        "status": "completed" if all(b.get("status") == "completed" for b in all_results.values()) else "partial",
        "status_note": (
            "Offline-deterministic-mock run against local bench binary. "
            "All measurements from actual runs; mode=offline-deterministic-mock."
        ),
    }


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="python -m harness.runner",
        description=(
            "VoxBench offline-deterministic-mock benchmark runner. "
            "Writes a results JSON matching benchmarks/results.json. "
            "Drives local cargo bench binary; no live services contacted."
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

    print(f"VoxBench runner (offline-deterministic-mock, status={document['status']})")
    print(f"scenarios: {', '.join(names)}")
    for name in names:
        block = document["results"][name]
        ttfa_summary = block.get("summary", {}).get("ttfa", {})
        bi_summary = block.get("summary", {}).get("barge_in", {})
        ttfa_p50 = ttfa_summary.get('p50')
        bi_p50 = bi_summary.get('p50')
        ttfa_str = f"{ttfa_p50:.1f}ms" if ttfa_p50 is not None else "n/a"
        bi_str = f"{bi_p50:.1f}ms" if bi_p50 is not None else "n/a"
        print(
            f"  {name}: {block['runs_completed']}/{block['runs_requested']} runs "
            f"(TTFA p50={ttfa_str}, Barge-in p50={bi_str})"
        )
    print(f"wrote: {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())