<#
.SYNOPSIS
  VoxBench formatters (scripts/fmt-all.ps1).
.DESCRIPTION
  relay-rs: cargo fmt
  voice-py:  ruff format (guarded -- skipped with a note if ruff is not installed)
  web:       npx prettier --write .
#>
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot
$VOICE_DIR = Join-Path $ROOT "services\voice-py"

Write-Host "=== fmt: relay-rs (cargo fmt) ==="
& { Set-Location (Join-Path $ROOT "services\relay-rs"); cargo fmt }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== fmt: voice-py (ruff format) ==="
if (-not (Test-Path $VOICE_DIR)) {
    Write-Host "services\voice-py not found -- skipping ruff format"
} else {
    & { Set-Location $VOICE_DIR; python -m ruff --version } | Out-Null
    if ($LASTEXITCODE -eq 0) {
        & { Set-Location $VOICE_DIR; python -m ruff format . }
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    } else {
        Write-Host "ruff not installed -- skipping 'ruff format' for voice-py"
    }
}

Write-Host "=== fmt: web (npx prettier --write .) ==="
& { Set-Location (Join-Path $ROOT "apps\web"); npx prettier --write . }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "=== fmt-all: DONE ==="