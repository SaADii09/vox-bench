#!/usr/bin/env bash
# VoxBench dev runner -- voice-py (services/voice-py).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/services/voice-py"

echo "Starting voice-py via 'uvicorn voice_py.main:app --reload --host 0.0.0.0 --port 8000' (dir: $PWD)"
exec uvicorn voice_py.main:app --reload --host 0.0.0.0 --port 8000