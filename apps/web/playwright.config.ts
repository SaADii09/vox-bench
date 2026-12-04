import { defineConfig, devices } from "@playwright/test";

/**
 * VoxBench Playwright configuration (Step 7).
 *
 * There is deliberately NO `webServer` block: `scripts/e2e.sh` orchestrates
 * the whole stack (bench relay on 127.0.0.1:<random>, uvicorn voice service,
 * `next start`) and hands the ports to this run through the environment:
 *
 *   E2E_BASE_URL      — the Next.js server to drive (default http://localhost:3000)
 *   E2E_RELAY_URL     — the bench relay the fixtures talk to (default http://127.0.0.1:8080)
 *
 * The specs share ONE bench backend, so they run serially: `fullyParallel`
 * stays false with a single worker. Timing is per-test polling
 * (`expect.poll` / retrying assertions) — never fixed sleeps.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [
    ["html", { outputFolder: "playwright-report" }],
    ["list"],
  ],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});