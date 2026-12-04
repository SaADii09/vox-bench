import { expect, fetchChaos, patchChaos, RELAY_URL, setRangeValue, test } from "./fixtures";

/**
 * 05 — chaos: the sliders push a full config to the relay's global injector
 * (`PATCH /v1/chaos`), which `GET /v1/chaos` then reflects. A config the
 * relay stores but the panel cannot express is surfaced as an error line.
 *
 * Note on ranges: the relay validates packet loss <= 100 and jitter <= 5000
 * (`relay_rs::chaos::ChaosConfig::validate`), so a 99% loss is *stored*, not
 * rejected — what the dashboard surfaces is that the stored value sits
 * outside this instrument's 0-15% slider range.
 */
test("sliders apply to the relay and out-of-range stored values surface in the UI", async ({
  page,
}) => {
  await page.goto("/");

  await setRangeValue(page.locator("#chaos-packet-loss"), 0, 15, 1, 10);
  await setRangeValue(page.locator("#chaos-jitter"), 0, 500, 10, 100);
  await expect(page.getByTestId("chaos-live")).toContainText("Relay live:");

  await page.getByRole("button", { name: "Apply to session" }).click();

  await expect
    .poll(async () => (await fetchChaos()).packet_loss_pct, { timeout: 15_000 })
    .toBe(10);
  await expect
    .poll(async () => (await fetchChaos()).jitter_ms, { timeout: 15_000 })
    .toBe(100);

  // Out-of-panel-range value pushed straight to the relay API: the relay's
  // own documented loss range is 0-100, so it stores 99 — and the panel
  // surfaces that the stored value is outside its slider range.
  const stored = await patchChaos({
    jitter_ms: 0,
    packet_loss_pct: 99,
    barge_in_enabled: true,
    seed: 0xc0ffee,
  });
  expect(stored.packet_loss_pct, "the relay's documented loss range is 0-100").toBe(99);

  const error = page.getByTestId("chaos-error");
  await expect(error).toContainText("99", { timeout: 15_000 });
  await expect(error).toContainText("outside this panel's 15% slider range");

  // Beyond the relay's own limits the relay does reject the patch (400 with
  // {error, field}) and leaves the stored config untouched.
  const rejected = await fetch(`${RELAY_URL}/v1/chaos`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jitter_ms: 9999,
      packet_loss_pct: 0,
      barge_in_enabled: true,
      seed: 0xc0ffee,
    }),
  });
  expect(rejected.status).toBe(400);
  const body = (await rejected.json()) as { error: string; field: string };
  expect(body.field).toBe("jitter_ms");
  expect(body.error).toContain("jitter_ms must be between 0 and 5000");
  expect((await fetchChaos()).jitter_ms, "a rejected patch changes nothing").toBe(0);
});