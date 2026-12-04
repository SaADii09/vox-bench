#!/usr/bin/env bash
# VoxBench -- Step 7 E2E orchestrator (scripts/e2e.sh).
#
# Runs ONE deterministic Playwright suite against the full local stack:
#
#   1. bench relay -- services/relay-rs/src/bin/bench.rs, DEBUG build, with the
#                     DEFAULT virtual-pipeline latencies (VAD 50 / STT 100 /
#                     LLM 200 / TTS 150 ms). No MOCK_*/BENCH_* env overrides
#                     are set on purpose: those defaults are exactly what the
#                     specs assert. bench.rs binds 127.0.0.1:0 itself and
#                     prints BENCH_PORT=<port> on stdout.
#   2. voice-py    -- `python -m uvicorn voice_py.main:app` on 127.0.0.1 with
#                     GROQ_API_KEY forced empty (offline mock).
#   3. apps/web    -- apps/web/.env.local written BEFORE `next build` (so the
#                     NEXT_PUBLIC_* values inline into the browser bundle at
#                     the discovered ports), then `next start`.
#   4. e2e/        -- `npx playwright test` with E2E_BASE_URL + E2E_RELAY_URL.
#
# Windows / Git-Bash portability (deliberate and verified):
#   * no ss, no lsof, no uv, no setsid, no GNU-only flags
#   * `python` (not python3) performs the free-port socket trick
#   * `curl` performs every HTTP readiness poll (ships with Windows 10+)
#   * the cargo output is resolved explicitly as bench / bench.exe with `-f`
#     (not `-x`: the MSYS exec bit is meaningless for .exe files)
#   * the Next.js server is started as
#     `node node_modules/next/dist/bin/next start` -- semantically identical
#     to `npm run start` (the package script is literally "next start" and
#     next.cmd just re-execs that same node binary), but a single native
#     node.exe whose PID the EXIT trap can kill. `npm run start` reaches the
#     server through npm.cmd, and killing the wrapper would orphan the real
#     server holding the port.
#   * every background process is a native Windows executable tracked in $!
#     and killed by the idempotent EXIT trap; temp files live in a
#     `mktemp -d` dir removed by the same trap.
#
# Exit code = Playwright's exit code. Artifacts land in apps/web/playwright-
# report/ and apps/web/test-results/ (both already gitignored).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Isolated port map for this project's live browser execution (per the
# orchestration order): relay 8090 / voice 8010 / web 3010. The bench relay
# binds an ephemeral port by design (bench.rs binds 127.0.0.1:0 and prints
# BENCH_PORT=), so only voice and web are pinned here -- each pins the mandated
# port when it is free and otherwise falls back to a reserved ephemeral port,
# so a stale listener can never poison a run. Override with VOICE_PORT=/
# WEB_PORT=.
VOICE_PORT_HINT=8010
WEB_PORT="${WEB_PORT:-3010}"

banner() {
  echo ""
  echo "================================================================"
  echo " $1"
  echo "================================================================"
}

# Shared, kill-on-exit background state. Filled in during phases 2-6; the EXIT
# trap is idempotent, so an early failure tears down cleanly too.
TMP_DIR="$(mktemp -d)"
BENCH_PID=""
VOICE_PID=""
WEB_PID=""

stop_pid() {
  local pid="${1:-}"
  local name="${2:-process}"
  [ -n "$pid" ] || return 0
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    # Windows can release a killed process' file handles a moment AFTER the
    # signal; wait briefly (max 2s) so the temp-dir removal in cleanup never
    # races a still-open log file ("Device or resource busy").
    local i=0
    while kill -0 "$pid" 2>/dev/null && [ "$i" -lt 20 ]; do
      sleep 0.1
      i=$((i + 1))
    done
    echo "[e2e] stopped $name (pid $pid)"
  fi
}

cleanup() {
  local exit_code=$?
  trap - EXIT
  stop_pid "$WEB_PID" "next server"
  stop_pid "$VOICE_PID" "voice-py (uvicorn)"
  stop_pid "$BENCH_PID" "bench relay"
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR" || true
  fi
  exit "$exit_code"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'echo "" >&2; echo "VoxBench E2E FAILED (exit code $?) -- see the failing step above." >&2' ERR

# Reserve a free 127.0.0.1 port by letting the kernel pick one (the one-liner
# from the plan; racy in theory, but every port is re-verified by a liveness
# poll before anything is driven).
free_port() {
  python -c "import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1]); s.close()"
}

# Succeeds when the given 127.0.0.1 port is bindable (i.e. not in use).
port_is_free() {
  python - "$1" <<'PY'
import socket
import sys

s = socket.socket()
try:
    s.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    sys.exit(1)
finally:
    s.close()
PY
}

banner "VoxBench Step 7 E2E (root: $ROOT)"

# --- 1/8: chromium ------------------------------------------------------------
banner "[e2e 1/8] Playwright chromium install (idempotent; no-op when cached)"
# The install is a convenience: chromium is normally already cached on disk.
# A failure here (e.g. a stale __dirlock left by an interrupted install, or a
# parallel install) is tolerated ONLY when chromium is verifiably present;
# otherwise the run aborts, because the suite cannot launch.
# Shared-cache rule (playwright chromium directive): PLAYWRIGHT_BROWSERS_PATH
# defaults to the shared %LOCALAPPDATA%\ms-playwright cache, the install is
# skipped when the binaries are verifiably on disk, and incomplete/half-removed
# folders (a folder entry without its binary) never count as present.
# Pin: @playwright/test 1.65.2 -> chromium-1255 (+ its headless shell).
chromium_present() {
  local base="${PLAYWRIGHT_BROWSERS_PATH:-${USERPROFILE:-$HOME}/AppData/Local/ms-playwright}"
  # Headed chromium binary (chrome-win64 on current windows builds, chrome-win on older ones).
  local headed=""
  [ -f "$base/chromium-1255/chrome-win64/chrome.exe" ] && headed="chrome-win64/chrome.exe"
  [ -z "$headed" ] && [ -f "$base/chromium-1255/chrome-win/chrome.exe" ] && headed="chrome-win/chrome.exe"
  # Headless shell binary: Playwright >=1.49 runs headless mode with the shell,
  # not the headed binary, so a headed-only cache is not sufficient.
  local shell_bin=""
  [ -f "$base/chromium_headless_shell-1255/chrome-headless-shell-win64/chrome-headless-shell.exe" ] && shell_bin="chrome-headless-shell-win64/chrome-headless-shell.exe"
  [ -n "$headed" ] && [ -n "$shell_bin" ]
}
# Only run install if the chromium binaries are truly missing
if chromium_present; then
  echo "[e2e] chromium-1255 + headless shell already present at ${PLAYWRIGHT_BROWSERS_PATH:-${USERPROFILE:-$HOME}/AppData/Local/ms-playwright} — skipping install."
else
  echo "[e2e] chromium-1255 (headed and/or headless shell) not found; running 'playwright install chromium'..."
  if ! (cd "$ROOT/apps/web" && npx playwright install chromium); then
    if chromium_present; then
      echo "[e2e] WARNING: 'playwright install chromium' failed (stale __dirlock?) but chromium is now cached -- continuing."
    else
      echo "e2e.sh: chromium is not installed and the install failed" >&2
      exit 1
    fi
  fi
fi

# --- 2/8: bench relay binary (DEBUG: release would pay LTO for nothing) ------
banner "[e2e 2/8] cargo build --bin bench (debug, virtual mock pipeline)"
cargo build --bin bench --manifest-path "$ROOT/services/relay-rs/Cargo.toml"

BENCH_BIN="$ROOT/services/relay-rs/target/debug/bench"
if [ -f "$BENCH_BIN.exe" ]; then
  BENCH_BIN="$BENCH_BIN.exe"
fi
if [ ! -f "$BENCH_BIN" ]; then
  echo "e2e.sh: bench binary not found at $BENCH_BIN(.exe) after cargo build" >&2
  exit 1
fi
echo "[e2e] bench binary: $BENCH_BIN"

# --- 3/8: bench relay up ------------------------------------------------------
banner "[e2e 3/8] starting bench relay (defaults: VAD 50 / STT 100 / LLM 200 / TTS 150 ms)"
BENCH_LOG="$TMP_DIR/bench.stdout"
"$BENCH_BIN" >"$BENCH_LOG" 2>&1 &
BENCH_PID=$!

# bench.rs writes tracing to stderr and exactly one BENCH_PORT=<port> line to
# stdout (both land in the log file), after binding 127.0.0.1:0.
BENCH_PORT=""
for _ in $(seq 1 10); do # 10 x 1s = 10s max
  while IFS= read -r line; do
    case "$line" in
      BENCH_PORT=*)
        BENCH_PORT="${line#BENCH_PORT=}"
        break
        ;;
    esac
  done <"$BENCH_LOG"
  if [ -n "$BENCH_PORT" ]; then
    break
  fi
  if ! kill -0 "$BENCH_PID" 2>/dev/null; then
    echo "e2e.sh: bench relay exited before printing BENCH_PORT; log:" >&2
    cat "$BENCH_LOG" >&2
    exit 1
  fi
  sleep 1
done
if [ -z "$BENCH_PORT" ]; then
  echo "e2e.sh: bench relay did not print BENCH_PORT=<port> within 10s (log: $BENCH_LOG)" >&2
  cat "$BENCH_LOG" >&2
  exit 1
fi
case "$BENCH_PORT" in
  '' | *[!0-9]*)
    echo "e2e.sh: parsed a non-numeric BENCH_PORT: '$BENCH_PORT'" >&2
    exit 1
    ;;
esac

# The listener is bound before the line is printed; a short /health poll keeps
# a router that dies between bind and serve from surprising the specs.
BENCH_HEALTH_OK=""
for _ in $(seq 1 5); do # 5 x 1s = 5s max
  code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$BENCH_PORT/health" || true)"
  if [ "$code" = "200" ]; then
    BENCH_HEALTH_OK=1
    break
  fi
  if ! kill -0 "$BENCH_PID" 2>/dev/null; then
    echo "e2e.sh: bench relay exited after startup; log:" >&2
    cat "$BENCH_LOG" >&2
    exit 1
  fi
  sleep 1
done
if [ -z "$BENCH_HEALTH_OK" ]; then
  echo "e2e.sh: bench relay /health did not answer 200 within 5s on port $BENCH_PORT" >&2
  exit 1
fi
export BENCH_PORT
banner "[e2e 3/8] bench relay up on http://127.0.0.1:$BENCH_PORT (pid $BENCH_PID)"

# --- 4/8: voice-py up ---------------------------------------------------------
# Pin the mandated voice port (8010) when free, else reserve an ephemeral one.
if port_is_free "$VOICE_PORT_HINT"; then
  VOICE_PORT="$VOICE_PORT_HINT"
else
  echo "[e2e] port $VOICE_PORT_HINT is busy; reserving a free ephemeral port for voice-py" >&2
  VOICE_PORT="$(free_port)" || {
    echo "e2e.sh: could not reserve a free port for voice-py (python socket bind failed)" >&2
    exit 1
  }
fi
case "$VOICE_PORT" in
  '' | *[!0-9]*)
    echo "e2e.sh: free_port() produced a non-numeric port: '$VOICE_PORT'" >&2
    exit 1
    ;;
esac

banner "[e2e 4/8] starting voice-py on http://127.0.0.1:$VOICE_PORT (uvicorn, GROQ_API_KEY forced empty)"
VOICE_LOG="$TMP_DIR/voice.log"
cd "$ROOT/services/voice-py"
# GROQ_API_KEY= (empty) already means offline mock (config.py: groq_configured
# is False for an empty key); `env -u` additionally erases any live key leaked
# from the developer shell.
GROQ_API_KEY= env -u GROQ_API_KEY python -m uvicorn voice_py.main:app --host 127.0.0.1 --port "$VOICE_PORT" >"$VOICE_LOG" 2>&1 &
VOICE_PID=$!
cd "$ROOT"

VOICE_URL="http://127.0.0.1:$VOICE_PORT"
VOICE_HEALTH_OK=""
for _ in $(seq 1 30); do # 30 x 1s = 30s max
  code="$(curl -s -o /dev/null -w '%{http_code}' "$VOICE_URL/health" || true)"
  if [ "$code" = "200" ]; then
    VOICE_HEALTH_OK=1
    break
  fi
  if ! kill -0 "$VOICE_PID" 2>/dev/null; then
    echo "e2e.sh: uvicorn exited before /health answered 200; log:" >&2
    cat "$VOICE_LOG" >&2
    exit 1
  fi
  sleep 1
done
if [ -z "$VOICE_HEALTH_OK" ]; then
  echo "e2e.sh: voice-py /health did not answer 200 within 30s (port $VOICE_PORT); log tail:" >&2
  tail -n 40 "$VOICE_LOG" >&2 || true
  exit 1
fi
export VOICE_PORT
banner "[e2e 4/8] voice-py up on $VOICE_URL (pid $VOICE_PID, offline mock)"

# --- 5/8: web port + apps/web/.env.local (MUST precede next build) ------------
if ! port_is_free "$WEB_PORT"; then
  echo "[e2e] port $WEB_PORT is busy; reserving a free ephemeral port for the web app" >&2
  WEB_PORT="$(free_port)" || {
    echo "e2e.sh: could not reserve a free port for the web app" >&2
    exit 1
  }
  case "$WEB_PORT" in
    '' | *[!0-9]*)
      echo "e2e.sh: free_port() produced a non-numeric web port: '$WEB_PORT'" >&2
      exit 1
      ;;
  esac
fi

ENV_FILE="$ROOT/apps/web/.env.local"
banner "[e2e 5/8] writing $ENV_FILE (before next build so NEXT_PUBLIC_* inline)"
cat >"$ENV_FILE" <<EOF
# Generated by scripts/e2e.sh at every E2E run -- do not edit by hand.
# .env*.local is gitignored (see apps/web/.gitignore).
# The names below are exactly the ones this app reads (no invented names):
#   NEXT_PUBLIC_RELAY_URL -- client bundle at build time
#                            (src/lib/relay-client.ts, src/app/page.tsx) and
#                            the /api/relay/* rewrites at request time
#                            (next.config.mjs)
#   NEXT_PUBLIC_VOICE_URL -- the /api/voice/* rewrites (next.config.mjs)
#   NEXT_PUBLIC_APP_NAME  -- src/app/page.tsx, src/app/layout.tsx
NEXT_PUBLIC_RELAY_URL=http://127.0.0.1:$BENCH_PORT
NEXT_PUBLIC_VOICE_URL=http://127.0.0.1:$VOICE_PORT
NEXT_PUBLIC_APP_NAME=VoxBench
EOF
echo "[e2e] wrote $ENV_FILE:"
sed 's/^/    /' "$ENV_FILE"

# --- 6/8: web build + start ---------------------------------------------------
banner "[e2e 6/8] next build (production bundle, NEXT_PUBLIC_* inlined)"
(cd "$ROOT/apps/web" && npm run build)

WEB_LOG="$TMP_DIR/next-start.log"
banner "[e2e 6/8] next start on http://127.0.0.1:$WEB_PORT"
cd "$ROOT/apps/web"
# Same command as "npm run start" (the package script is literally
# "next start"), started as one node.exe so the EXIT trap can kill it.
# NEXT_PUBLIC_* are re-exported too: they match .env.local and guarantee the
# next.config.mjs rewrites resolve at request time on every platform.
PORT="$WEB_PORT" \
  NEXT_PUBLIC_RELAY_URL="http://127.0.0.1:$BENCH_PORT" \
  NEXT_PUBLIC_VOICE_URL="http://127.0.0.1:$VOICE_PORT" \
  node "$ROOT/apps/web/node_modules/next/dist/bin/next" start >"$WEB_LOG" 2>&1 &
WEB_PID=$!
cd "$ROOT"

WEB_URL="http://127.0.0.1:$WEB_PORT"
WEB_HEALTH_OK=""
for _ in $(seq 1 90); do # 90 x 1s = 90s max
  code="$(curl -s -o /dev/null -w '%{http_code}' "$WEB_URL/" || true)"
  if [ "$code" = "200" ]; then
    WEB_HEALTH_OK=1
    break
  fi
  if ! kill -0 "$WEB_PID" 2>/dev/null; then
    echo "e2e.sh: the web server exited before answering 200; log:" >&2
    cat "$WEB_LOG" >&2
    exit 1
  fi
  sleep 1
done
if [ -z "$WEB_HEALTH_OK" ]; then
  echo "e2e.sh: the web server did not answer 200 within 90s on $WEB_URL; log tail:" >&2
  tail -n 40 "$WEB_LOG" >&2 || true
  exit 1
fi
banner "[e2e 6/8] web app up on $WEB_URL (pid $WEB_PID)"

# --- 7/8: the suite -----------------------------------------------------------
banner "[e2e 7/8] Playwright suite (base $WEB_URL, relay http://127.0.0.1:$BENCH_PORT)"
PW_EXIT=0
set +e
(cd "$ROOT/apps/web" && E2E_BASE_URL="$WEB_URL" E2E_RELAY_URL="http://127.0.0.1:$BENCH_PORT" npx playwright test)
PW_EXIT=$?
set -e

# --- 8/8: verdict + artifacts -------------------------------------------------
if [ "$PW_EXIT" -eq 0 ]; then
  banner "[e2e 8/8] ALL SPECS PASSED (Playwright exit 0)"
else
  banner "[e2e 8/8] Playwright FAILED (exit $PW_EXIT)"
fi
echo "Artifacts:"
echo "  HTML report : $ROOT/apps/web/playwright-report/index.html"
echo "  Raw results : $ROOT/apps/web/test-results/ (traces/screenshots on failure)"
echo ""
echo "Ports used this run: bench=$BENCH_PORT (ephemeral by design) voice=$VOICE_PORT web=$WEB_PORT"
echo "Project port map (orchestration order): relay 8090 / voice 8010 / web 3010 — bench stays ephemeral (bench.rs binds 127.0.0.1:0)."

exit "$PW_EXIT"