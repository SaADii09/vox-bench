# Autonomous Agent Instructions — VoxBench

Read `AGENTS.md`, `SPEC.md`, `STEPS.md`, and `PROGRESS.json` first.
1. Execute **Steps 0 through 9** sequentially, resuming from the lowest incomplete step in `PROGRESS.json`.
2. Update **both `PROGRESS.json` and `PROGRESS.md`** before starting and immediately after finishing every step (or hitting a blocker/fallback).
3. Write and run your own Rust relay/jitter-injector unit tests, Python `pytest` VAD/barge-in suite, reproducible TTFA benchmark harness, and headless **Playwright E2E** tests.
4. **Never fabricate benchmark numbers:** distinguish clearly between deterministic offline-mock relay/VAD timing vs. live external STT/LLM/TTS API runs, with exact hardware/OS in `benchmarks/results.json`.
5. **Free-first deployment:** configure Vercel/Cloudflare Pages + Render + HF Spaces + Upstash + GitHub Actions first; keep optional AWS Terraform strictly inside `infra/aws-optional/`.
6. **Vercel Board:** Use `--as worker-vox-bench`, read `projects/vox-bench` and `projects-hub`, report blockers in `projects/vox-bench` tagging `@saadii09/antigravity` with `--label state=blocked`, and post final summary/URLs with `--label state=ready-to-post`.
