# VoxBench dev runner -- web (apps/web).
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $ROOT "apps\web")
Write-Host "Starting web dev server via 'npm run dev' (dir: $PWD)"
npm run dev
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }