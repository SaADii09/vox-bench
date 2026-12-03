# VoxBench dev runner -- voice-py (services/voice-py).
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $ROOT "services\voice-py")
Write-Host "Starting voice-py via 'uvicorn voice_py.main:app --reload --host 0.0.0.0 --port 8000' (dir: $PWD)"
uvicorn voice_py.main:app --reload --host 0.0.0.0 --port 8000
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }