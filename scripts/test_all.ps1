<#
.SYNOPSIS
  VoxBench -- Step 1 closure gate (scripts/test_all.ps1).
.DESCRIPTION
  Fails fast: any check failure stops the script with a non-zero exit code.
    relay-rs: cargo fmt --check, cargo clippy -- -D warnings, cargo check --locked, cargo test
    voice-py:  python -m pytest
    web:       npm run typecheck, npm run lint, npm run build
#>
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot

function Write-Banner {
    param([Parameter(Mandatory = $true)][string]$Title)
    Write-Host ""
    Write-Host "================================================================"
    Write-Host " $Title"
    Write-Host "================================================================"
}

function Invoke-Gate {
    param(
        [Parameter(Mandatory = $true)][string]$Title,
        [Parameter(Mandatory = $true)][string]$Dir,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Banner $Title
    & { Set-Location $Dir; & $Action }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "VoxBench gate FAILED: $Title (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

Write-Banner "VoxBench Step 1 Closure Gate (root: $ROOT)"

Invoke-Gate "[relay-rs 1/4] cargo fmt --check"           "$ROOT\services\relay-rs" { cargo fmt --check }
Invoke-Gate "[relay-rs 2/4] cargo clippy -- -D warnings" "$ROOT\services\relay-rs" { cargo clippy -- -D warnings }
Invoke-Gate "[relay-rs 3/4] cargo check --locked"        "$ROOT\services\relay-rs" { cargo check --locked }
Invoke-Gate "[relay-rs 4/4] cargo test"                  "$ROOT\services\relay-rs" { cargo test }
Invoke-Gate "[voice-py] python -m pytest"                "$ROOT\services\voice-py" { python -m pytest }
Invoke-Gate "[web 1/3] npm run typecheck"                "$ROOT\apps\web" { npm run typecheck }
Invoke-Gate "[web 2/3] npm run lint"                     "$ROOT\apps\web" { npm run lint }
Invoke-Gate "[web 3/3] npm run build"                    "$ROOT\apps\web" { npm run build }

Write-Banner "ALL GATES PASSED"