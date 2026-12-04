import { expect, test } from "./fixtures";

/**
 * 07 — reference bands: before any audio the waterfall summary reports
 * reference mode (`data-measured="false"`, every value prefixed "ref"), and
 * after the first streamed frame it reports measurements. The reference hint
 * text itself stays — measured bars never replace the published bands, they
 * sit next to them.
 */
test("the waterfall shows reference bands before audio and measurements after", async ({
  page,
}) => {
  await page.goto("/");

  const summary = page.getByTestId("waterfall-summary");
  await expect(summary).toHaveAttribute("data-measured", "false");
  await expect(summary).toContainText("ref");
  await expect(summary).toContainText("TTFA ref 400-600 ms p50");

  // `exact: true`: "Connect" is a substring of "Disconnect"; the default
  // substring match would resolve to both buttons (strict-mode violation).
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await expect(summary).toHaveAttribute("data-measured", "true", { timeout: 20_000 });
  await expect(summary).toContainText("(measured)");

  // The honesty separation holds: the reference bands remain visible.
  await expect(
    page.getByText("Dashed ghost bars are published reference targets from the README, not measurements.", {
      exact: false,
    }),
  ).toBeVisible();
});