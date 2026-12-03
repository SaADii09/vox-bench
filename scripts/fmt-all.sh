#!/usr/bin/env bash
# VoxBench formatters:
#   relay-rs: cargo fmt
#   voice-py:  ruff format (guarded -- skipped with a note if ruff is not installed)
#   web:       npx prettier --write .
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

VOICE_DIR="$ROOT/services/voice-py"

echo "=== fmt: relay-rs (cargo fmt) ==="
(cd "$ROOT/services/relay-rs" && cargo fmt)

echo "=== fmt: voice-py (ruff format) ==="
if [ ! -d "$VOICE_DIR" ]; then
  echo "services/voice-py not found -- skipping ruff format"
elif python -m ruff --version >/dev/null 2>&1; then
  (cd "$VOICE_DIR" && python -m ruff format .)
else
  echo "ruff not installed -- skipping 'ruff format' for voice-py"
fi

echo "=== fmt: web (npx prettier --write .) ==="
(cd "$ROOT/apps/web" && npx prettier --write .)

echo "=== fmt-all: DONE ==="