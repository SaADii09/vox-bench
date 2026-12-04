import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { BASE_URL, expect, setRangeValue, test, waitForRelayStatus } from "./fixtures";

/**
 * 08 — screenshots: real Playwright renders of every dashboard view against
 * the SAME live stack the other specs use (bench relay + uvicorn voice +
 * `next start`, wired through E2E_BASE_URL / E2E_RELAY_URL by the
 * orchestrator). Nothing is stubbed and nothing on screen is fabricated: each
 * PNG is a browser render of live relay data.
 *
 * Output: `docs/screenshots/<NN-name>.png` at the REPO ROOT. This spec lives
 * at `apps/web/e2e`, so the repo root is three levels up —
 * `path.resolve(__dirname, "../../../docs/screenshots")` resolves to
 * `<repo>/docs/screenshots` exactly (verified: apps/web/e2e -> apps/web ->
 * apps -> repo root).
 */

/** Repo-root `docs/screenshots` directory (three levels up from this spec). */
const SCREENSHOT_DIR = path.resolve(__dirname, "../../../docs/screenshots");

/** Full-page capture, plus an on-disk assertion so a silent miss fails loudly. */
async function capture(page: Page, fileName: string): Promise<void> {
  const target = path.join(SCREENSHOT_DIR, fileName);
  await page.screenshot({ path: target, fullPage: true });
  expect(existsSync(target), `${fileName} was written under ${SCREENSHOT_DIR}`).toBe(true);
}

test("captures every dashboard view against the live stack", async ({
  page,
  browser,
  relaySession,
}) => {
  // Five full-page renders plus live polls: generous headroom over the 45 s
  // default. Every wait below is polling — never a fixed sleep.
  test.setTimeout(90_000);

  mkdirSync(SCREENSHOT_DIR, { recursive: true });

  // --- 01-home: the dashboard as loaded, before any audio -------------------
  // Empty oscilloscope (no live frame), dashed reference bands + the "ref"
  // summary line, chaos panel at its defaults, relay status idle.
  await page.goto("/");
  await waitForRelayStatus(page, "idle");
  const summary = page.getByTestId("waterfall-summary");
  await expect(summary).toHaveAttribute("data-measured", "false");
  await expect(summary).toContainText("TTFA ref 400-600 ms p50");
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();
  await capture(page, "01-home.png");

  // --- 02-coldstart: the cold/empty state with the banner VISIBLE -----------
  // Honest trigger: abort ONLY the health probe — `GET /api/voice/health`
  // through the Next.js rewrite is the single input `useHealth` reads, and
  // `shouldShowColdStart` flips on its failure. Everything else on the page
  // (relay session reads, the live chaos `GET /v1/chaos`, static assets)
  // still runs against the live services. Isolated on a second page so the
  // aborted route can never affect the data captures below.
  const coldPage = await browser.newPage();
  try {
    await coldPage.route("**/api/voice/health", (route) => void route.abort());
    await coldPage.goto(`${BASE_URL}/`);
    await expect(coldPage.getByTestId("coldstart-banner")).toBeVisible();
    await expect(coldPage.getByTestId("coldstart-banner")).toContainText("probe failing");
    await capture(coldPage, "02-coldstart-banner.png");
  } finally {
    await coldPage.close();
  }

  // --- 03-connected: joined to the fixture session, measured waterfall ------
  // The dashboard streams its own 440 Hz probe burst on connect; the relay
  // echoes each frame and stamps the hops. Poll the DOM hook — the capture
  // only happens once real data is on screen.
  await page.goto(`/?session=${relaySession.sessionId}`);
  await waitForRelayStatus(page, "open");
  await expect(page.getByTestId("relay-session-id")).toHaveText(relaySession.sessionId);
  await expect
    .poll(async () => (await summary.getAttribute("data-measured")) ?? "", { timeout: 20_000 })
    .toBe("true");
  await expect(summary).toContainText("(measured)");
  await capture(page, "03-connected.png");

  // --- 04-chaos-applied: sliders moved, Apply pushed to the live relay ------
  // Real UI controls (arrow-key steps via the shared helper) and the real
  // PATCH /v1/chaos round-trip; the panel then shows the relay's stored
  // values. Applied AFTER the burst of 03 is fully stamped, so the
  // measurement above is already on screen and unaffected.
  await setRangeValue(page.locator("#chaos-packet-loss"), 0, 15, 1, 5);
  await setRangeValue(page.locator("#chaos-jitter"), 0, 500, 10, 100);
  await page.getByRole("button", { name: "Apply to session", exact: true }).click();
  await expect(page.getByTestId("chaos-live")).toContainText("Relay live: 5% loss");
  await expect(page.getByTestId("chaos-live")).toContainText("100 ms jitter");
  await capture(page, "04-chaos-applied.png");

  // --- 05-barge-in: the panel in its armed state on the live session --------
  // Same sequencing as 06-barge-in.spec.ts: let the dashboard's own audit
  // burst land completely first (data-frames === 3) so the armed latch can
  // only be consumed by a deliberate frame, then trigger and capture. The
  // latch consumption + stream close itself is proven by spec 06; here the
  // capture shows the armed state, which is what this view documents.
  await expect
    .poll(async () => (await summary.getAttribute("data-frames")) ?? "", { timeout: 20_000 })
    .toBe("3");
  await expect(summary).toHaveAttribute("data-measured", "true");
  await page.getByTestId("bargein-trigger").click();
  await expect(page.getByTestId("bargein-status")).toHaveAttribute("data-armed", "true");
  await capture(page, "05-barge-in.png");
});