import { expect, test } from "./fixtures";

/**
 * 02 — health: with the relay and voice services up, the cold-start banner
 * clears itself and the relay status line is live.
 */
test("healthy backends leave no cold-start banner and keep the relay status present", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.getByTestId("relay-status")).toContainText("status: idle");
  await expect(page.getByTestId("coldstart-banner")).toHaveCount(0);
});