# Step 6 Implementation Plan — Next.js Waterfall & Chaos UI (VoxBench)

> Plan by `planner` (nvidia/ultra-256k) · 2026-12-04 · Single-folder-first. Serial dispatch.
> Scope: `apps/web/**` ONLY. Executed as ONE coder dispatch (single interdependent unit).
> Gate: `npm run typecheck` + `npm run lint` + `npm run test:unit` + `npm run build`.

## 1. Architecture Decisions

- **WebSocket URL:** Next.js rewrites (`/api/relay/*`) proxy HTTP but do NOT carry WebSocket upgrades. WS connects DIRECTLY to `NEXT_PUBLIC_RELAY_URL` (ws://localhost:8080/ws/stream?session=<id> in dev; the deployed relay URL in prod). HTTP API calls (sessions/chaos/barge-in/health) go through the rewrites.
- **No secrets in client bundle:** only NEXT_PUBLIC_RELAY_URL / NEXT_PUBLIC_VOICE_URL (hostnames).
- **Canvas SSR:** all canvas components `"use client"`; rAF only in browser.
- **Honesty:** measured bars (live HopTimestamps, solid accent, numeric) vs reference bands (dashed ghost bars + labels, muted) with an explicit legend; total TTFA shows live value or "— (ref 400–600 ms p50, <300 ms gold)"; human-gap ~200 ms / gold <300 ms reference lines on the total bar; 1300–1600 ms traditional band. Never fabricate.
- **Tests:** zero-dep pure-function runner `test/unit.mjs` (`node test/unit.mjs`) covering decodeInt16Frame, computeRms, deriveHopDurations, classifyBand. Playwright E2E is Step 7.

## 2. Files (all inside apps/web/**)

NEW: `src/lib/api.ts`, `src/lib/pcm.ts`, `src/lib/hops.ts`, `src/lib/band-refs.ts`, `src/hooks/useSession.ts`, `src/hooks/useChaos.ts`, `src/hooks/useHealth.ts`, `src/components/WaterfallLegend.tsx`, `src/components/ColdStartBanner.tsx`, `test/unit.mjs`.
MODIFY: `src/lib/types.ts` (HopDurations, BandClass, FrameMetadata, SessionCreated/SessionDetail, HealthResponse; AudioFrame gains sequence/samples/ingest_ns), `src/lib/utils.ts` (+clamp), `src/lib/relay-client.ts` (rewrite: binary→decodeInt16Frame→AudioFrame; text→JSON HopTimestamps via onHops; status error/closed), `src/hooks/useRelay.ts` (sessionId param; lastFrame/lastHops), `src/components/WaveformCanvas.tsx` (scrolling oscilloscope + VU meter + status overlay), `src/components/WaterfallChart.tsx` (measured bars + reference ghosts + legend), `src/components/ChaosControls.tsx` (sliders wired to GET/PATCH /api/relay/v1/chaos, 0-15% loss / 0-500ms jitter, error toast on 400), `src/components/BargeInTrigger.tsx` (POST /api/relay/v1/chaos/barge-in + measured stop latency display), `src/app/page.tsx` (composition + session panel + connect/disconnect), `src/app/globals.css` (append styles), `package.json` (+`test:unit` script; NO new deps).

## 3. Unit tests (test/unit.mjs)

decodeInt16Frame (960B → 480 Float32 [-1,1], little-endian), computeRms (0<rms<1 sine), deriveHopDurations (vad 50 / stt+llm 300 / tts 150 / total 500 on the canonical vector; null-safe on partial hops), classifyBand (150 human-gap, 250 gold, 500 optimized, 1000 traditional, 2000 unknown). Must exit 0 and print "All unit tests passed."

## 4. Risks

- WS through rewrites → direct connection decision (documented).
- int16 endianness → DataView littleEndian=true + unit vector.
- Next 16 client constraints → "use client" everywhere interactive.
- 400 error surfacing from relay validation → inline error text.
- Relay caps (loss 100 / jitter 5000) vs UI SPEC ranges (15/500) → UI clamps, relay validates.

## 5. Orchestrator re-verification

`cd apps/web && npm run typecheck && npm run lint && npm run test:unit && npm run build` then `bash scripts/test_all.sh`; commit; PROGRESS; board update (state=in-progress); Step 7 next (Playwright E2E).