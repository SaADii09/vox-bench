#!/usr/bin/env bash
# VoxBench -- Step 1 closure gate (scripts/test_all.sh).
# Fails fast: any check failure aborts the script with a non-zero exit code.
#   relay-rs: cargo fmt --check, cargo clippy -- -D warnings, cargo check --locked, cargo test
#   voice-py:  python -m pytest
#   web:       npm run typecheck, npm run lint, npm run build
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

banner() {
  echo ""
  echo "================================================================"
  echo " $1"
  echo "================================================================"
}

trap 'echo "" >&2; echo "VoxBench gate FAILED (exit code $?) -- see the failing step above." >&2' ERR

banner "VoxBench Step 1 Closure Gate (root: $ROOT)"

banner "[relay-rs 1/4] cargo fmt --check"
(cd "$ROOT/services/relay-rs" && cargo fmt --check)

banner "[relay-rs 2/4] cargo clippy -- -D warnings"
(cd "$ROOT/services/relay-rs" && cargo clippy -- -D warnings)

banner "[relay-rs 3/4] cargo check --locked"
(cd "$ROOT/services/relay-rs" && cargo check --locked)

banner "[relay-rs 4/4] cargo test"
(cd "$ROOT/services/relay-rs" && cargo test)

banner "[voice-py] python -m pytest"
(cd "$ROOT/services/voice-py" && python -m pytest)

banner "[web 1/3] npm run typecheck"
(cd "$ROOT/apps/web" && npm run typecheck)

banner "[web 2/3] npm run lint"
(cd "$ROOT/apps/web" && npm run lint)

banner "[web 3/3] npm run build"
(cd "$ROOT/apps/web" && npm run build)

if [ "${VOXBENCH_RUN_E2E:-false}" = "true" ]; then
  banner "[e2e] Playwright end-to-end suite (opt-in: VOXBENCH_RUN_E2E=true)"
  bash "$ROOT/scripts/e2e.sh"
fi

banner "ALL GATES PASSED"