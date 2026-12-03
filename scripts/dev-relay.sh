#!/usr/bin/env bash
# VoxBench dev runner -- relay-rs (services/relay-rs).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT/services/relay-rs"

echo "Starting relay-rs via 'cargo run' (dir: $PWD)"
exec cargo run