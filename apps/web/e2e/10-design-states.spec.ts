import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { BASE_URL, expect, test, waitForRelayStatus } from "./fixtures";

/**
 * 10 — design states: the interactive-state evidence the design rubric scores
 * (dimension 8) and the a11y focus contract (dimension 9). A still capture
 * cannot show hover/focus/disabled, so this spec drives the real controls on
 * the live stack and clips the pixels around them: keyboard focus-visible ring
 * on Connect, hover on Apply, and the disabled barge-in cooldown state.
 *
 * Nothing is stubbed: the same live relay + voice services the other specs use
 * (wired by scripts/e2e.sh via E2E_BASE_URL / E2E_RELAY_URL).
 */

/** Repo-root `docs/screenshots/design` directory (three levels up from this spec). */
const SHOT_DIR = path.resolve(__dirname, "../../../docs/screenshots/design");

/** Full-page capture of a driven state (the state pixels are the evidence). */
async function captureState(page: Page, target: Locator, fileName: string): Promise<void> {
  await expect(target).toBeVisible();
  await target.scrollIntoViewIfNeeded();
  const dest = path.join(SHOT_DIR, fileName);
  await page.screenshot({ path: dest, fullPage: true });
  expect(existsSync(dest), `${fileName} was written under ${SHOT_DIR}`).toBe(true);
}

test("interactive + focus + disabled states on the live stack", async ({ page, relaySession }) => {
  test.setTimeout(90_000);
  mkdirSync(SHOT_DIR, { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  // --- focus-visible: keyboard Tab from the top until Connect is focused ----
  // Programmatic focus() does not reliably match :focus-visible; real Tab
  // presses from the document start do. The skip link is the first stop.
  await page.goto(`${BASE_URL}/`);
  await waitForRelayStatus(page, "idle");
  const connect = page.getByRole("button", { name: "Connect", exact: true });
  for (let i = 0; i < 25; i += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const el = document.activeElement as HTMLButtonElement | null;
      return el ? { text: (el.textContent ?? "").trim(), tag: el.tagName } : null;
    });
    if (focused?.tag === "BUTTON" && focused.text === "Connect") break;
  }
  const isConnectFocused = await page.evaluate(() => {
    const el = document.activeElement as HTMLButtonElement | null;
    return el?.textContent?.trim() === "Connect";
  });
  expect(isConnectFocused, "Connect receives keyboard focus via Tab").toBe(true);
  await captureState(page, connect, "state-focus-connect.png");

  // --- hover: Apply to session raises its accent border ----------------------
  const apply = page.getByRole("button", { name: "Apply to session", exact: true });
  await apply.hover();
  await page.waitForTimeout(150); // let the 120ms transition settle
  await captureState(page, apply, "state-hover-apply.png");

  // --- disabled: the barge-in cooldown button after a real trigger -----------
  // Join the fixture session so the trigger is accepted, then fire it and
  // capture the disabled "Cooldown…" state inside its 2s window.
  await page.goto(`${BASE_URL}/?session=${relaySession.sessionId}`);
  await waitForRelayStatus(page, "open");
  await expect(page.getByTestId("bargein-trigger")).toBeEnabled();
  await page.getByTestId("bargein-trigger").click();
  await expect(page.getByTestId("bargein-trigger")).toBeDisabled();
  await captureState(page, page.getByTestId("bargein-trigger"), "state-disabled-cooldown.png");
  await expect(page.getByTestId("bargein-status")).toHaveAttribute("data-armed", "true");
});