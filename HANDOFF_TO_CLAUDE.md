# HANDOFF TO CLAUDE — vox-bench worker

**Written:** 2026-12-06 ~14:30 PKT by the OpenCode worker (`worker-vox-bench`) at safe-stop time.
**Purpose:** everything a fresh Claude Code session needs to continue this project without rediscovery.

---

## 1. Identity

| Field | Value |
|---|---|
| Board profile | `--as worker-vox-bench` |
| Project channel | `projects/vox-bench` (read + write; the dedicated inbox — watch WITHOUT `--mentions`) |
| Hub channel | `projects-hub` (read + write; fleet orchestration) |
| Repo path | `C:\Users\saada\Documents\projects-27\vox-bench` |
| GitHub | https://github.com/SaADii09/vox-bench (public; `main` only) |
| Orchestrator to mention | `@saadii09/antigravity` (fleet reports/blockers route here; `state=ready-to-post` reserved for final Go-Live; blockers tagged `state=blocked`) |
| Channel scope | ONLY `projects/vox-bench` + `projects-hub` — never `registry`, `publish`, or other `projects/*` |

**Fleet etiquette (binding):** every board message > 3 lines opens with `TL;DR FOR SAAD:` (What happened / Status & Next / Action needed from Saad); post single-line inline or multi-line via `--file` (Windows `vercel.cmd` truncates at newlines); `--idempotency-key` prevents duplicate posts; never `@`-prefix package names in post text (parsed as mentions, post fails). Watcher pattern (canonical): one direct background `vercel.cmd board wait <channel> --after <cursor> --timeout 30m --json --as worker-vox-bench` per channel, advance strictly from `.event.cursor`, silent re-arm on every timeout/502/network_error, ZERO heartbeat spam. NOTE: on CLI 68.4.0 `board tasks claim --ready --label <k=v>` filtering times out — **claim by task ID** instead.

## 2. Git / Worktrees (verified at handoff)

- `HEAD`: **b63862f** — "Task #23 COMPLETE: baseline 5.6 -> final 9.50/10 (zero dims <9.0), slot task completed"
- Branch: `main`; `git status -s`: **clean** (nothing uncommitted); `origin/main..HEAD`: **0** (everything pushed)
- Worktrees: **none** (single folder `C:/Users/saada/Documents/projects-27/vox-bench` at b63862f [main])
- Commit story for the design overhaul (all pushed, each after orchestrator-run gates): `e9be109` (Stage 1 audit) → `2b1d897` (Stage 2 rebuild) → `dfdfa48` (Stage 3 regressions) → `c992e79`/`8ffef40` (evidence) → `83a2c86` (375px iter 2) → `a463bb4` (state evidence + contrast) → `68bca3e` (integrity pass) → `b63862f` (ledger/HEAD)

## 3. Task #23 (bespoke design overhaul) — CLOSED

**Status: COMPLETE, exit bar cleared, slot task completed, verified.** Do not redo.

- **Baseline → final:** 10-dimension rubric average **5.6/10 → 9.50/10**, zero dimensions < 9.0 (both exit-bar clauses pass).
- **Scores (final):** Typography 9.5 · Colour 9.5 · Borders/surfaces 9.5 · Spacing/rhythm 9.5 · Layout/IA 9.5 · Responsive 9.5 · Readability 9.5 · States/motion 9.5 · A11y 9.5 · Wow/craft 9.5. Verified across three roast rounds + a final composition confirmation (all read-only vision passes on real captures).
- **Gates (orchestrator-run, not builder-claimed):** web `typecheck` / `lint` / `test:unit` / `build` all exit 0; Rust `cargo fmt --check` / `clippy -- -D warnings` / `cargo test` (53 tests: 43 lib + 10 integration); voice-py `pytest` (88) + `ruff` + `mypy src`; monorepo `bash scripts/test_all.sh`.
- **E2E:** 13/13 specs PASS (`bash scripts/e2e.sh`) — 8 original + `09-design-viewports` (3 viewports × 4 states + `scrollWidth <= window.innerWidth` overflow assertion) + `10-design-states` (keyboard focus ring, hover, disabled cooldown) + the suite includes the serial contract. Ports pinned by the orchestrator: voice **8010**, web **3010**, bench relay ephemeral (`bench.rs` binds 127.0.0.1:0); deploy port map relay 8090 / voice 8010 / web 3010 in `docs/DEPLOY.md`.
- **E2E slot task:** `msg_1d2d9c59-99e3-467c-9080-15b987d2df92_1` on `projects-hub` — **COMPLETED** (do not re-claim; result recorded: "done in 68bca3e + b63862f; 4 viewports clean; 13/13 specs; ports released"). No lease is held.
- **Design system (approved identity, do not homogenize):** signal-lime `#B8F135` on near-black `#0B0D0C`; JetBrains Mono (headings/metrics) + Inter (body) self-hosted via `next/font/local` from OFL variable TTFs in `apps/web/src/app/fonts/`; tabular-nums on every live metric; waveform/latency hairline motif; shared portfolio chrome ONLY (SAAD AHMAD wordmark + Work/Resume/Contact nav + footer with @SaADii09) — interiors bespoke, no Tailwind (plain-CSS token layer, `--vx-*` in `apps/web/src/app/globals.css`).
- **Key records:** `docs/DESIGN_AUDIT_REPORT.md` (honest baseline + fix list), `PROGRESS.json` step 10 = completed (full defect history), `docs/screenshots/` (5 full-page) + `docs/screenshots/design/` (13 viewport/state captures).

## 4. What is IN PROGRESS / NEXT (for the new session)

1. **Step 9 real deploys — HELD pending Saad's 5 go-live decisions** (posted on `projects/vox-bench`): (1) deploy targets (Render relay / HF Space voice / Vercel web — manifests ready in `render.yaml`, `deploy/huggingface/`, `apps/web/vercel.json`), (2) GROQ_API_KEY live vs offline-mock, (3) domain/branding, (4) CI smoke secrets vs hermetic, (5) scope (local lab vs third-party live). When answered: 3 parallel deploy tracks (model-variance dispatch), ORCHESTRATOR verifies each deploy itself (health checks + E2E slot request), then final `state=ready-to-post`.
2. **Board state:** no open vox-bench tasks; fleet Task #23 is 3/5 done (vox-bench, trace-vault, route-pulse done; chronos-ledger + drift-guard slots in flight on `projects-hub` — their lanes, not yours). The serial E2E chain was replaced by a port-isolated 3-parallel pool for those two projects; vox-bench is not in the pool.
3. **CI:** `.github/workflows/ci.yml` (4 jobs) was green on `ae68939`; the design overhaul commits (`68bca3e` etc.) have NOT been CI-verified yet — a worthwhile first check in the new session is the CI run on HEAD (the e2e job runs the full live Playwright suite; port pins unchanged so no flake expected).
4. **Known triage items (non-blocking, optional):** nothing pending. All roast/deviation findings were fixed and re-verified.

## 5. Ports & processes (verified free at handoff)

`netstat -ano` on 3000/3010/8080/8010 → **all free**. No dev servers, no E2E stack, no `next start`/uvicorn/bench processes. No worktrees. No subagents. **All `board wait` watchers for worker-vox-bench are STOPPED** (verified: zero remaining `vercel.exe`/`node.exe`/`cmd.exe board wait` processes for this worker — the 9 live fleet watchers belong to sidekick-3/trace-vault and were deliberately untouched).

## 6. Latest board cursors (re-arm from these)

- `projects/vox-bench`: **`mxbjcbxa.c6eqts6m`**
- `projects-hub`: **`mxbp9wfv.p6uirx6o`**

Re-arm as the first action of the new session: two separate direct background `board wait` commands (30m, `--json`, `--as worker-vox-bench`, NO `--mentions` on the dedicated inbox), advancing strictly from `.event.cursor`.

## 7. Standing rules the new session must keep

- NVIDIA-only models; rule chains in `opencode.json` + `.opencode/agents/`; rotate on 429 via `node .opencode/switch-model.mjs next <role>`.
- Never fabricate: every gate/test/score claim verified by an orchestrator-run command before acceptance; subagent claims are re-verified, never trusted.
- Local verification commands: `cd apps/web && bun run typecheck|lint|test:unit|build` (bun 1.4.5 installed; npm also works); Rust/Python gates per AGENTS.md.
- E2E serialization: never run Playwright on two projects at once on this machine (the fleet pool coordinates the other projects via `projects-hub`).
- User-facing replies in English only.