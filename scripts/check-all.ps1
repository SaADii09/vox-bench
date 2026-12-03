<#
.SYNOPSIS
  VoxBench quick checks, no build step (scripts/check-all.ps1).
.DESCRIPTION
  relay-rs: cargo fmt --check + cargo clippy -- -D warnings
  voice-py:  ruff check . + mypy src/voice_py
  web:       npm run lint + npm run typecheck
  Fails fast: any check failure stops the script with a non-zero exit code.
#>
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot

function Invoke-Check {
    param(
        [Parameter(Mandatory = $true)][string]$Step,
        [Parameter(Mandatory = $true)][string]$Dir,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Host "=== $Step ==="
    & { Set-Location $Dir; & $Action }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "check-all FAILED at: $Step (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

Invoke-Check "[relay-rs] cargo fmt --check"          "$ROOT\services\relay-rs" { cargo fmt --check }
Invoke-Check "[relay-rs] cargo clippy -- -D warnings" "$ROOT\services\relay-rs" { cargo clippy -- -D warnings }
Invoke-Check "[voice-py] ruff check ."               "$ROOT\services\voice-py" { python -m ruff check . }
Invoke-Check "[voice-py] mypy src/voice_py"          "$ROOT\services\voice-py" { python -m mypy src/voice_py }
Invoke-Check "[web] npm run lint"                    "$ROOT\apps\web" { npm run lint }
Invoke-Check "[web] npm run typecheck"               "$ROOT\apps\web" { npm run typecheck }

Write-Host "=== check-all: ALL CHECKS PASSED ==="