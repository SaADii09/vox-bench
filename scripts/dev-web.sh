#!/usr/bin/env bash
# VoxBench dev runner -- web (apps/web).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/apps/web"

echo "Starting web dev server via 'npm run dev' (dir: $PWD)"
exec npm run dev