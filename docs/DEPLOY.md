# VoxBench — Free-First Deployment (Step 9)

## Local stack port map (isolation order)

Live browser/E2E execution for this project is isolated on **relay 8090 /
voice 8010 / web 3010**. `scripts/e2e.sh` pins voice and web on those ports when
they are free and falls back to reserved ephemeral ports otherwise. The bench
relay (`services/relay-rs/src/bin/bench.rs`) binds an ephemeral port by design
(`127.0.0.1:0` + `BENCH_PORT=` stdout) and the E2E fixtures follow it, so it
needs no pin. Override per run with `VOICE_PORT=` / `WEB_PORT=`.

Everything here runs on free tiers with **no credit card** and **no secrets**
by default: the voice service's deterministic offline mock is the default
pipeline, so a deploy is fully functional for the benchmark lab without any
API keys. Live Groq/Edge stages are opt-in via one dashboard secret.

## Stack

| Piece | Where | Artifact |
|---|---|---|
| Rust relay (axum WS + chaos API, `/health`) | Render free web service (Docker) | `services/relay-rs/Dockerfile`, `render.yaml` |
| Python voice (FastAPI VAD + offline mock) | Render free web service **and/or** a Hugging Face Space | `services/voice-py/Dockerfile`, `render.yaml`, `deploy/huggingface/` |
| Next.js bench UI | Vercel (Hobby) | `apps/web/vercel.json` (Root Directory: `apps/web`) |
| Optional AWS (Terraform) | ECS/ALB | `infra/aws-optional/` (HCL only — not applied; `terraform` was not installed when authored, verified by inspection) |

## Render (relay + voice)

`render.yaml` is a Render Blueprint: Render Dashboard → New → Blueprint → pick
this repo. Two free web services:

- `voxbench-relay` — Docker, health check `/health`, container port 8080.
- `voxbench-voice` — Docker, health check `/health`, container port 8000,
  `MOCK_*_LATENCY_MS` pinned to the deterministic budgets (50/100/200/150).
  `GROQ_API_KEY` is `sync: false`: unset ⇒ offline mock; set it in the
  dashboard to enable live STT/LLM stages.

**Port mapping.** Render injects `PORT` into every web service, so
`render.yaml` pins it to the port each container actually listens on — the
voice `CMD` is shell form and honors `${PORT:-8000}`; the relay binds
`0.0.0.0:8080` in `main.rs` and relies on that mapping (it reads no env var).
Unset `PORT` locally ⇒ the documented defaults (relay 8080, voice 8000) apply.
HF Spaces are separate: they always expect 7860 (`deploy/huggingface/Dockerfile`).

| Service | `PORT` in render.yaml | Container listens on |
|---|---|---|
| `voxbench-relay` | 8080 | `0.0.0.0:8080` (`main.rs`, fixed) |
| `voxbench-voice` | 8000 | `0.0.0.0:${PORT:-8000}` (uvicorn CMD) |

Free web services spin down when idle; the UI's cold-start banner surfaces
exactly that state while the first request wakes them.

## Hugging Face Spaces (voice, alternative)

`deploy/huggingface/` holds the Space card (`README.md` with `sdk: docker`,
`app_port: 7860`) and the `Dockerfile`. Create the Space with the Docker SDK
and place both files at the Space repo root together with the contents of
`services/voice-py` (`pyproject.toml`, `README.md`, `src/`). The service reads
`VOICE_PORT`, which the Dockerfile sets to 7860 — the port HF Spaces expect, so
no `PORT` mapping is needed there. No secrets required (offline mock default);
add `GROQ_API_KEY` as a Space secret for live stages.

## Vercel (web UI)

Project settings: Root Directory `apps/web`, Framework Next.js. Environment
variables (build-time, inlined into the browser bundle):

- `NEXT_PUBLIC_RELAY_URL=https://<relay-host>` — the deployed relay base URL.
- `NEXT_PUBLIC_VOICE_URL=https://<voice-host>` — the deployed voice base URL.
- `NEXT_PUBLIC_APP_NAME=VoxBench` (optional; defaults to `VoxBench`).

`next.config.mjs` proxies `/api/relay/*` and `/api/voice/*` to those two URLs
at request time; the browser's WebSocket connects directly to
`NEXT_PUBLIC_RELAY_URL` (WebSocket upgrades do not cross HTTP rewrites).

## What is NOT in this repo

Real deploys are intentionally not executed yet — the five Go-Live questions
posted to the orchestrator board (deploy targets, live vs offline-mock demo
credentials, domains/branding, CI smoke-test secrets, and scope confirmation)
are still open. Once answered, the same manifests deploy as-is; nothing here
needs code changes.