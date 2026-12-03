#!/usr/bin/env bash
# VoxBench -- full check suite with rich banners (scripts/run-all-checks.sh).
# Same suite as test_all.sh, plus optional extras:
#   - opencode.json JSON validity (node)
#   - benchmarks non-destructive smoke run
# Fails fast: any required check failure aborts the script with a non-zero exit code.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

section() {
  echo ""
  echo "################################################################"
  echo "# $1"
  echo "################################################################"
}

trap 'echo "" >&2; echo "run-all-checks FAILED (exit code $?) -- see the failing step above." >&2' ERR

section "VoxBench -- run-all-checks (root: $ROOT)"

section "0. config :: opencode.json JSON validity (optional)"
if [ -f "$ROOT/opencode.json" ]; then
  (cd "$ROOT" && node -e "JSON.parse(require('fs').readFileSync('opencode.json','utf8'))")
  echo "opencode.json: VALID"
else
  echo "opencode.json: SKIPPED (file not present)"
fi

section "1. services/relay-rs :: cargo gates"
echo "--> cargo fmt --check"
(cd "$ROOT/services/relay-rs" && cargo fmt --check)
echo "--> cargo clippy -- -D warnings"
(cd "$ROOT/services/relay-rs" && cargo clippy -- -D warnings)
echo "--> cargo check --locked"
(cd "$ROOT/services/relay-rs" && cargo check --locked)
echo "--> cargo test"
(cd "$ROOT/services/relay-rs" && cargo test)

section "2. services/voice-py :: python -m pytest"
(cd "$ROOT/services/voice-py" && python -m pytest)

section "3. apps/web :: npm typecheck, lint, build"
echo "--> npm run typecheck"
(cd "$ROOT/apps/web" && npm run typecheck)
echo "--> npm run lint"
(cd "$ROOT/apps/web" && npm run lint)
echo "--> npm run build"
(cd "$ROOT/apps/web" && npm run build)

section "4. benchmarks :: smoke run (optional, non-destructive)"
if [ -f "$ROOT/benchmarks/harness/runner.py" ]; then
  (cd "$ROOT/benchmarks" && python -m harness.runner --runs 2 --output data/smoke.json)
  (cd "$ROOT/benchmarks" && python -m harness.report --input data/smoke.json --output data/smoke.md)
  (cd "$ROOT/benchmarks" && rm -rf data/smoke.json data/smoke.md)
  echo "benchmarks smoke: PASSED"
else
  echo "benchmarks smoke: SKIPPED (benchmarks/harness/runner.py not present)"
fi

section "ALL GATES PASSED"