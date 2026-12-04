import {
  expect,
  expectMockPipelineHops,
  expectMockPipelineSummary,
  parseSummary,
  test,
  waitForRelayStatus,
} from "./fixtures";

/**
 * 04 — audio flow (core). The fixture opens a session and streams three
 * 960-byte PCM frames; the dashboard joins the same session, streams its own
 * audit burst through the bench relay's virtual pipeline, and reports the
 * measured hops. Both sides must agree on the deterministic budget:
 * VAD 50 / STT+LLM 300 / TTS 150 ms => 500 ms TTFA.
 */
test("streamed frames produce a measured 500 ms TTFA waterfall", async ({
  page,
  relaySession,
}) => {
  await page.goto(`/?session=${relaySession.sessionId}`);
  await waitForRelayStatus(page, "open");

  // Fixture side: three frames in, three echo + hop-metadata pairs back.
  for (let seq = 1; seq <= 3; seq += 1) {
    relaySession.pushPcmFrame(seq);
  }
  const { hops, binaryFrames } = await relaySession.readUntilMetadata(3);
  expect(binaryFrames, "every frame is echoed back as binary PCM").toBe(3);
  expect(hops).toHaveLength(3);
  for (const record of hops) {
    expectMockPipelineHops(record);
  }

  // Dashboard side: the same budget, read from the waterfall summary hook.
  const summary = page.getByTestId("waterfall-summary");
  await expect
    .poll(async () => (await summary.getAttribute("data-measured")) ?? "", { timeout: 20_000 })
    .toBe("true");

  const text = (await summary.innerText()).trim();
  const parsed = parseSummary(text);
  if (!parsed) throw new Error(`waterfall summary is not a measured line: ${text}`);
  expectMockPipelineSummary(parsed);

  await waitForRelayStatus(page, "open");
});