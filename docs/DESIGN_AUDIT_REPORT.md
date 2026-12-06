# vox-bench — Stage 1 Baseline Design Audit (Task #23)

**⚠️ DEGRADED: single-context** — Assessment B (the second, isolated critique pass) did not return within the
work window, so the deterministic detector was run once by the orchestrator (`detect.mjs --json apps/web/src`
→ exit 0, zero findings, run 2026-12-06) and the code-level audit was completed by the orchestrator directly.
Assessment A (visual roast, `vision-qa`, read-only) returned and its scores are incorporated below.

**Method:** Assessment A: `Method: Assessment A (visual-only, vision model, read-only)` · Assessment B: degraded
— detector + full source read by orchestrator (every UI file read at file:line level, cited below).

**Target:** `apps/web/src` (Next 16.5.0 / React 19.3.1, plain CSS, no Tailwind) ·
**Benchmarks:** 10-dimension rubric from the Task #23 playbook, scored 0-10, honest baseline ·
**Exit bar for the rebuild:** average ≥ 9.5/10 AND zero dimensions < 9.0/10, verified by before/after
screenshots + `vision-qa` Roast Pass #2 + zero console/layout/test regressions.

---

## Executive Summary

| Measure | Value |
|---|---|
| Assessment A average (9 assessable dims, desktop captures) | **5.4 / 10** |
| Orchestrator-synthesized average (all 10 dims, A + code evidence) | **5.6 / 10** |
| Technical audit health (5 dims, 0-4 each) | **11 / 20 — Acceptable ("significant work needed")** |
| Detector (mechanical slop scan, apps/web/src) | exit 0 — **zero findings** |
| Hard-bar breach | **every dimension below 9.0** — full rebuild required |

The bones are right and the honesty contract is exemplary; the identity is missing. The app already ships a CSS
custom-property token layer, complete form semantics, truthful measured-vs-reference labelling, and correct
canvas DPR/ResizeObserver handling — but it currently reads as a generic dark monitoring template: a decorative
blue accent, the system font stack, one mobile breakpoint, no portfolio frame, and no interactive-state system.

---

## 1. The 10-dimension baseline scores

| # | Dimension | Score | Evidence (file:line where code-level) |
|---|---|---:|---|
| 1 | Typography & font hierarchy | **4** | No custom font is loaded anywhere (`app/layout.tsx:17-22` — no `next/font`; `globals.css:19-20` — `ui-sans-serif`/`ui-monospace` system stacks). No `tabular-nums`. Mixed decimal precision on live metrics (`0.0 ms` vs `300 ms`, `WaterfallChart.tsx:126-127`). |
| 2 | Colour system & contrast | **4** | Token layer exists (`globals.css:6-29`) but the accent is decorative blue `#4cc2ff` — not the approved signal-lime `#B8F135`; amber banner is a second decorative accent (`globals.css:322`); base is blue-cast `#0b0f14` not near-black `#0B0D0C`; no semantic intent layer; contrast never verified. |
| 3 | Borders, surfaces & elevation | **7** | Flat dark surfaces, uniform 1px borders (`globals.css:98-107`), two radii (10/6px, `globals.css:21-22`), oscilloscope hairline grid (`WaveformCanvas.tsx:47-56`); print-safe but no deliberate hairline-opacity system. |
| 4 | Headings, spacing & visual rhythm | **6** | 4/8px scale exists (`globals.css:23-28`) but arbitrary sizes (0.78/0.8/0.85/0.95/1.6rem); single clear H1 focal point; masthead sub held to 76ch. |
| 5 | Layout & information architecture | **7** | 2×2 panel grid + wide relay strip (`page.tsx:64-140`); obvious focal point, logical grouping, zero competing chrome; equal-weight panels; no responsive table strategy. |
| 6 | Multi-device responsiveness | **6** | Single breakpoint at 760px (`globals.css:124-128`); the chaos control's fixed 3-column grid (5.5rem/1fr/4.5rem, `globals.css:190-195`) strains at 375; fixed 200px canvas (`WaveformCanvas.tsx:5,122`); range inputs ~24px tall (`globals.css:216-220`) — below the 44px touch-target bar; no 375/768/1440 tiering. |
| 7 | Readability & microcopy | **8** | Honest, scannable labels; meaningful empty state ("no live audio — awaiting relay frames", `WaveformCanvas.tsx:94`); reference bands always prefixed "ref" (`WaterfallChart.tsx:119-121`); cold-start/cooldown states explained. Minor: `Cooldown…` ellipsis, jargon abbreviated (VAD/STT/LLM/TTS defined in hints). |
| 8 | Interactive states & motion | **4** | A global `:focus-visible` ring exists (`globals.css:385-388`) — keep and re-tint; hover only on `.btn` (`globals.css:364-366`); no active states, no transition discipline, disabled = opacity only (`globals.css:368-371`); no `prefers-reduced-motion` anywhere. |
| 9 | Accessibility & keyboard UX | **5** | Every control already labelled (`ChaosControls.tsx:62-101`), canvases carry `role="img"` + aria-labels (`WaterfallChart.tsx:254-260`, `WaveformCanvas.tsx:116-121`), `role="alert"`/`role="status"` used (`ChaosControls.tsx:116`, `ColdStartBanner.tsx:41`), `<main>` + `aria-labelledby` sections. Gaps: no header/footer landmarks, emoji icon (`ColdStartBanner.tsx:43`), no skip link, sub-44px targets, contrast unverified. |
| 10 | Portfolio "wow" & personal craft | **5** | Right instrument bones, wrong identity; reads as a generated SaaS monitoring template; no portfolio attribution (wordmark/nav/footer absent); no motif beyond the oscilloscope grid. |

**Synthesized average: 5.6/10 — every dimension below the 9.0 floor.**

## 2. Technical audit health (0-4 scale)

| # | Dimension | Score | Most critical finding |
|---|---|---:|---|
| 1 | Accessibility | **2** | Sub-44px touch targets on range inputs; emoji iconography; no `prefers-reduced-motion`; contrast unverified. |
| 2 | Performance | **3** | Correct DPR + ResizeObserver + rAF on both canvases; zero runtime dependencies beyond Next/React; no thrash patterns. Minor: no `will-change`/layer hints, fonts at system defaults. |
| 3 | Responsive design | **2** | One 760px breakpoint; fixed control grids and canvas heights; no 375/768/1440 tiers; no touch-target sizing. |
| 4 | Theming | **2** | Token layer exists but is decorative-role only, and the canvases hard-code hex/rgba literals that bypass tokens entirely (`WaveformCanvas.tsx:48,60,67,82,91`; `WaterfallChart.tsx:184,186,189,208,221,226`). |
| 5 | Implementation integrity | **2** | The UI never fabricates numbers (measured vs "ref" contract, `WaterfallChart.tsx:12-25`, `data-measured` twin) — but the visual system is interchangeable with an unrelated product; design drift is total at the identity level. |

**Audit health: 11/20 (Acceptable band; "significant work needed").**

## 3. Findings by severity (ordered)

| Sev | Finding | Location | Fix |
|---|---|---|---|
| **P0** | Wrong accent identity: decorative blue `#4cc2ff` everywhere | `globals.css:13-14` (+ canvas literals `WaterfallChart.tsx:189,208`, `WaveformCanvas.tsx:60,67,82`) | Signal-lime `#B8F135` as the sole accent; demote blue to neutral/supporting only. |
| **P0** | No custom font loaded — browser-default stack | `layout.tsx:17-22`, `globals.css:19-20` | Self-hosted JetBrains Mono (headings/metrics) + Inter (body) via `next/font/local`; variable TTFs already staged in `app/fonts/`. |
| **P0** | No portfolio header/footer frame | `page.tsx` (none), `layout.tsx` (none) | SAAD AHMAD wordmark + Work·Resume·Contact nav; footer with repo name, one-line positioning, GitHub handle. Slim, mono, lime hairlines. |
| **P1** | Base cast is blue `#0b0f14`, not near-black `#0B0D0C` | `globals.css:7` | Re-cast surfaces + borders into the near-black family. |
| **P1** | Emoji used as iconography (⚠️) | `ColdStartBanner.tsx:43` | Inline SVG warning glyph (banned pattern). |
| **P1** | No `tabular-nums` on live metrics | `globals.css` (absent) | Apply to every metric/value cell + fixed decimal formatting. |
| **P1** | Single 760px breakpoint; fixed control grids | `globals.css:124-128, 190-195` | 375 / 768 / 1440 tiers; chaos control stacks under 640px; 44px touch targets. |
| **P2** | No interactive-state system (hover/active/disabled/transitions) and no `prefers-reduced-motion` | `globals.css:353-381` | Full state set + 120ms ease-out transitions + reduced-motion alternative. |
| **P2** | Canvas colours bypass tokens | `WaveformCanvas.tsx:48,60,67,82,91`; `WaterfallChart.tsx:184-221` | Resolve token values via `getComputedStyle` and drive canvases from the token layer. |
| **P2** | No landmarks above `<main>`; no skip link | `layout.tsx:17-22` | `header`/`footer`/`nav` landmarks + skip-to-main link. |
| **P3** | Mixed decimal precision; `Cooldown…` ellipsis | `WaterfallChart.tsx:126-127`, `BargeInTrigger.tsx:52` | Normalize to one decimal everywhere on live metrics. |

## 4. Positive findings (preserve these)

1. **The honesty contract.** Measured vs "ref"-prefixed reference bands, `data-measured` textual twin of the
   canvas, `role="img"` aria-labels, `data-testid` hooks — the UI provably never fabricates numbers
   (`WaterfallChart.tsx:97-141`).
2. **Complete form semantics.** Fieldset/legend, labelled range inputs with `<output>`, error `role="alert"`
   (`ChaosControls.tsx:57-119`).
3. **Engineering hygiene in the canvases.** DPR-correct sizing, ResizeObserver + rAF redraw, cleanup
   (`WaveformCanvas.tsx:27-109`, `WaterfallChart.tsx:151-244`).
4. **Detector clean.** The mechanical slop scan over `apps/web/src` returns zero findings — the foundation
   contains none of the banned patterns (gradient heroes, glowing cards, shadow soup).
5. **A global `:focus-visible` ring already exists** (`globals.css:385-388`) — re-tint, don't rebuild.

## 5. Stage 2 fix list (ordered, authoritative for the rebuild)

1. **Fonts** — `next/font/local`: Inter (variable, `--font-sans`, body) + JetBrains Mono (variable,
   `--font-mono`, headings/metrics/labels) from `app/fonts/*.ttf`; wired on `<html>` in `layout.tsx`.
2. **Token layer** — semantic tokens on near-black `#0B0D0C` (bg/surface/surface-2), hairline borders
   (consistent 1px, consistent opacity), signal-lime `#B8F135` accent (+ hover lift + dim fill), retained
   semantic ok/warn/danger, 2/4px radii only, extended 2-64 space scale; canvases read tokens via
   `getComputedStyle`.
3. **Metrics** — `font-variant-numeric: tabular-nums` on every metric, latency and score cell; one-decimal
   formatting everywhere.
4. **Portfolio frame** — shared chrome only: wordmark + 3-link nav + footer; interiors stay 100% bespoke.
5. **Responsive** — 375/768/1440 tiers; chaos control stacks; relay strip wraps; masthead scales; adaptive
   canvas heights; ≥44px touch targets.
6. **States & motif** — hover/active/disabled + 120ms transitions + `prefers-reduced-motion`; waveform/
   latency hairline rules (masthead rule, panel separators, oscilloscope grid) in lime at hairline opacity.
7. **A11y** — SVG warning glyph, landmarks, skip link, contrast verification (target AA+ on `#0B0D0C`), keep
   the existing labels/aria contract.
8. **Static gates** — `typecheck`, `lint`, `test:unit`, `build` must stay green before the Stage 3 slot.

## 6. Re-review bar (Stage 3/4)

Roast Pass #2 on four viewports (1440 / 768 / 375 + key interactive states): **average ≥ 9.5/10 and zero
dimensions < 9.0/10**, plus zero console/layout/test regressions, verified serially in the claimed board E2E
slot with the `scrollWidth <= window.innerWidth` overflow assertion on every viewport.

---

*Recorded by worker-vox-bench (orchestrator-synthesized), 2026-12-06. Scores are honest baseline judgments —
no dimension was scored to flatter the current state, and none was scored to fail it.*