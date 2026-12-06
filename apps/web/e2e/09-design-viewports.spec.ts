import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { BASE_URL, expect, setRangeValue, test, waitForRelayStatus } from "./fixtures";

/**
 * 09 — design viewports (Task #23 Stage 3): every dashboard view rendered at
 * desktop-1440 / tablet-768 / mobile-375 against the SAME live stack the other
 * specs use (bench relay + uvicorn voice + `next start`, wired by
 * scripts/e2e.sh through E2E_BASE_URL / E2E_RELAY_URL).
 *
 * Two binding checks per viewport, per the design playbook:
 *   1. Zero horizontal overflow: `document.documentElement.scrollWidth <=
 *      window.innerWidth` on every viewport (a layout that scrolls sideways on
 *      mobile fails the stage).
 *   2. Real captures: `docs/screenshots/design/<viewport>-<view>.png` written
 *      to disk with an existence assertion so a silent miss fails loudly.
 *
 * Nothing is stubbed and nothing on screen is fabricated: each PNG is a
 * browser render of live relay data.
 */

/** Repo-root `docs/screenshots/design` directory (three levels up from this spec). */
const SHOT_DIR = path.resolve(__dirname, "../../../docs/screenshots/design");

const VIEWPORTS = [
  { name: "desktop-1440", width: 1440, height: 900 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-375", width: 375, height: 812 },
] as const;

/** Assert the page has zero horizontal overflow at the current viewport. */
async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    overflow.scrollWidth,
    `horizontal overflow at ${page.viewportSize()?.width}px: scrollWidth ${overflow.scrollWidth} > innerWidth ${overflow.innerWidth}`,
  ).toBeLessThanOrEqual(overflow.innerWidth);
}

/** Viewport capture plus the on-disk existence assertion. */
async function capture(page: Page, fileName: string): Promise<void> {
  const target = path.join(SHOT_DIR, fileName);
  await page.screenshot({ path: target, fullPage: true });
  await expectNoHorizontalOverflow(page);
  expect(existsSync(target), `${fileName} was written under ${SHOT_DIR}`).toBe(true);
}

test.describe("design viewports", () => {
  for (const viewport of VIEWPORTS) {
    test(`dashboard renders clean at ${viewport.name}`, async ({ page, browser, relaySession }) => {
      // Full-page renders plus live polls: generous headroom over the 45 s
      // default. Every wait below is polling — never a fixed sleep.
      test.setTimeout(120_000);
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      mkdirSync(SHOT_DIR, { recursive: true });

      // --- home: the dashboard as loaded (empty oscilloscope, ref bands) ----
      await page.goto(`${BASE_URL}/`);
      await waitForRelayStatus(page, "idle");
      await expect(page.getByTestId("waterfall-summary")).toHaveAttribute(
        "data-measured",
        "false",
      );
      await capture(page, `${viewport.name}-home.png`);

      // --- connected: joined to the fixture session, measured waterfall ----
      await page.goto(`${BASE_URL}/?session=${relaySession.sessionId}`);
      await waitForRelayStatus(page, "open");
      await expect(page.getByTestId("relay-session-id")).toHaveText(relaySession.sessionId);
      await expect
        .poll(
          async () =>
            (await page.getByTestId("waterfall-summary").getAttribute("data-measured")) ?? "",
          { timeout: 20_000 },
        )
        .toBe("true");
      await capture(page, `${viewport.name}-connected.png`);

      // --- chaos applied: sliders moved, Apply pushed to the live relay -----
      await setRangeValue(page.locator("#chaos-packet-loss"), 0, 15, 1, 5);
      await setRangeValue(page.locator("#chaos-jitter"), 0, 500, 10, 100);
      await page.getByRole("button", { name: "Apply to session", exact: true }).click();
      await expect(page.getByTestId("chaos-live")).toContainText("Relay live: 5% loss");
      await expect(page.getByTestId("chaos-live")).toContainText("100 ms jitter");
      await capture(page, `${viewport.name}-chaos-applied.png`);

      // --- barge-in armed on the live session -------------------------------
      await expect
        .poll(
          async () =>
            (await page.getByTestId("waterfall-summary").getAttribute("data-frames")) ?? "",
          { timeout: 20_000 },
        )
        .toBe("3");
      await page.getByTestId("bargein-trigger").click();
      await expect(page.getByTestId("bargein-status")).toHaveAttribute("data-armed", "true");
      await capture(page, `${viewport.name}-barge-in.png`);
    });
  }

  test("cold-start banner renders clean on mobile", async ({ browser }) => {
    // Honest trigger: abort ONLY the health probe on an isolated page, exactly
    // like spec 08 — every other request still runs against the live services.
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    try {
      await page.route("**/api/voice/health", (route) => void route.abort());
      await page.goto(`${BASE_URL}/`);
      await expect(page.getByTestId("coldstart-banner")).toBeVisible();
      await expect(page.getByTestId("coldstart-banner")).toContainText("probe failing");
      mkdirSync(SHOT_DIR, { recursive: true });
      await capture(page, "mobile-375-coldstart-banner.png");
    } finally {
      await page.close();
    }
  });
});