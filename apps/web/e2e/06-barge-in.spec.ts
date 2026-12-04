import { expect, test, waitForRelayStatus } from "./fixtures";

/**
 * 06 — barge-in. The dashboard triggers the relay's one-shot latch for the
 * shared fixture session; the next frame the fixture streams consumes it, so
 * the fixture reads a stop timestamp (barge_in_stop_ns > 0) and the relay
 * retires the session — which closes the dashboard's stream too.
 */
test("the barge-in trigger stops the turn and closes the stream", async ({
  page,
  relaySession,
}) => {
  await page.goto(`/?session=${relaySession.sessionId}`);
  await waitForRelayStatus(page, "open");

  // Let the dashboard's own audit burst land completely first: once all three
  // echoes are in, no upstream frame of its own is in flight any more.
  const summary = page.getByTestId("waterfall-summary");
  await expect
    .poll(async () => (await summary.getAttribute("data-frames")) ?? "", { timeout: 20_000 })
    .toBe("3");
  await expect(summary).toHaveAttribute("data-measured", "true");

  // Prove the fixture's own stream is alive before the trigger.
  relaySession.pushPcmFrame(1);
  await relaySession.readUntilMetadata(1);

  await page.getByTestId("bargein-trigger").click();
  // Wait for the relay's 204 before streaming the frame that consumes the
  // latch, so no echo can be mistaken for the stop marker.
  await expect(page.getByTestId("bargein-status")).toHaveAttribute("data-armed", "true");

  relaySession.drain();
  relaySession.pushPcmFrame(2);
  const { hops } = await relaySession.readUntilMetadata(1);
  expect(hops[0].barge_in_stop_ns, "the relay stamped the interruption").toBeGreaterThan(0);

  await expect(page.getByTestId("relay-status")).toContainText("status: closed", {
    timeout: 10_000,
  });
});