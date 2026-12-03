<#
.SYNOPSIS
  VoxBench -- full check suite with rich banners (scripts/run-all-checks.ps1).
.DESCRIPTION
  Same suite as test_all.ps1, plus optional extras:
    - opencode.json JSON validity (node)
    - benchmarks non-destructive smoke run
  Fails fast: any required check failure stops the script with a non-zero exit code.
#>
$ErrorActionPreference = "Stop"
$ROOT = Split-Path -Parent $PSScriptRoot

function Write-Section {
    param([Parameter(Mandatory = $true)][string]$Title)
    Write-Host ""
    Write-Host "################################################################"
    Write-Host "# $Title"
    Write-Host "################################################################"
}

function Invoke-Gate {
    param(
        [Parameter(Mandatory = $true)][string]$Step,
        [Parameter(Mandatory = $true)][string]$Dir,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Host "--> $Step"
    & { Set-Location $Dir; & $Action }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "run-all-checks FAILED at: $Step (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

function Invoke-Optional {
    param(
        [Parameter(Mandatory = $true)][string]$Step,
        [Parameter(Mandatory = $true)][string]$GuardPath,
        [Parameter(Mandatory = $true)][string]$SkipMessage,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )
    Write-Host "--> $Step"
    if (-not (Test-Path $GuardPath)) {
        Write-Host "$Step : SKIPPED ($SkipMessage)"
        return
    }
    & $Action
    if ($LASTEXITCODE -ne 0) {
        Write-Host "run-all-checks FAILED at: $Step (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit $LASTEXITCODE
    }
}

Write-Section "VoxBench -- run-all-checks (root: $ROOT)"

Write-Section "0. config :: opencode.json JSON validity (optional)"
Invoke-Optional "node JSON.parse(opencode.json)" (Join-Path $ROOT "opencode.json") "file not present" {
    node -e "JSON.parse(require('fs').readFileSync('opencode.json','utf8'))"
}
Write-Host "opencode.json: VALID or SKIPPED above"

Write-Section "1. services/relay-rs :: cargo gates"
Invoke-Gate "cargo fmt --check"           "$ROOT\services\relay-rs" { cargo fmt --check }
Invoke-Gate "cargo clippy -- -D warnings"  "$ROOT\services\relay-rs" { cargo clippy -- -D warnings }
Invoke-Gate "cargo check --locked"         "$ROOT\services\relay-rs" { cargo check --locked }
Invoke-Gate "cargo test"                   "$ROOT\services\relay-rs" { cargo test }

Write-Section "2. services/voice-py :: python -m pytest"
Invoke-Gate "python -m pytest" "$ROOT\services\voice-py" { python -m pytest }

Write-Section "3. apps/web :: npm typecheck, lint, build"
Invoke-Gate "npm run typecheck" "$ROOT\apps\web" { npm run typecheck }
Invoke-Gate "npm run lint"      "$ROOT\apps\web" { npm run lint }
Invoke-Gate "npm run build"     "$ROOT\apps\web" { npm run build }

Write-Section "4. benchmarks :: smoke run (optional, non-destructive)"
Invoke-Optional "benchmarks smoke run" (Join-Path $ROOT "benchmarks\harness\runner.py") "runner not present" {
    Set-Location (Join-Path $ROOT "benchmarks")
    python -m harness.runner --runs 2 --output data/smoke.json
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    python -m harness.report --input data/smoke.json --output data/smoke.md
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Remove-Item -Recurse -Force data/smoke.json, data/smoke.md -ErrorAction SilentlyContinue
}
Write-Host "benchmarks smoke: PASSED or SKIPPED above"

Write-Section "ALL GATES PASSED"