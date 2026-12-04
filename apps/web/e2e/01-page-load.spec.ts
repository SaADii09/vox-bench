import { expect, test } from "./fixtures";

/**
 * 01 — page load: title, section headings, the DOM test hooks every other
 * spec relies on, and a clean console (no errors, no page errors).
 */
test("dashboard renders its shell, headings and test hooks without console errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));

  await page.goto("/");

  await expect(page).toHaveTitle(/VoxBench — TTFA Waterfall & Chaos Bench/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("VoxBench");
  for (const heading of [
    "Oscilloscope",
    "TTFA Waterfall",
    "Chaos Controls",
    "Barge-In Trigger",
    "Relay Session",
  ]) {
    await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
  }

  await expect(page.getByTestId("waveform-canvas")).toBeVisible();
  await expect(page.getByTestId("waterfall-canvas")).toBeVisible();
  const summary = page.getByTestId("waterfall-summary");
  await expect(summary).toBeVisible();
  // With no stream open the waterfall is in reference mode, never measured.
  await expect(summary).toHaveAttribute("data-measured", "false");
  await expect(page.getByTestId("relay-status")).toContainText("status: idle");
  await expect(page.getByTestId("bargein-trigger")).toBeVisible();
  // `exact: true` is required: "Connect" is a substring of "Disconnect", and
  // Playwright's default accessible-name matching is a substring match that
  // resolves to BOTH buttons (strict-mode violation). Exact keeps the
  // assertion's meaning identical while removing the ambiguity.
  await expect(page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled();

  expect(consoleErrors, "no console errors during a plain page load").toEqual([]);
});