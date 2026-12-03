# VoxBench dev runner -- relay-rs (services/relay-rs).
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $ROOT "services\relay-rs")
Write-Host "Starting relay-rs via 'cargo run' (dir: $PWD)"
cargo run
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }