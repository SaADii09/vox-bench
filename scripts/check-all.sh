#!/usr/bin/env bash
# VoxBench quick checks (no build step):
#   relay-rs: cargo fmt --check + cargo clippy -- -D warnings
#   voice-py:  ruff check . + mypy src/voice_py
#   web:       npm run lint + npm run typecheck
# Fails fast: any check failure aborts the script with a non-zero exit code.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

trap 'echo "" >&2; echo "check-all FAILED (exit code $?) -- see the failing step above." >&2' ERR

echo "=== [relay-rs] cargo fmt --check ==="
(cd "$ROOT/services/relay-rs" && cargo fmt --check)

echo "=== [relay-rs] cargo clippy -- -D warnings ==="
(cd "$ROOT/services/relay-rs" && cargo clippy -- -D warnings)

echo "=== [voice-py] ruff check . ==="
(cd "$ROOT/services/voice-py" && python -m ruff check .)

echo "=== [voice-py] mypy src/voice_py ==="
(cd "$ROOT/services/voice-py" && python -m mypy src/voice_py)

echo "=== [web] npm run lint ==="
(cd "$ROOT/apps/web" && npm run lint)

echo "=== [web] npm run typecheck ==="
(cd "$ROOT/apps/web" && npm run typecheck)

echo "=== check-all: ALL CHECKS PASSED ==="