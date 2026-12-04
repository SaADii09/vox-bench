import { expect, listSessions, test, waitForRelayStatus } from "./fixtures";

/**
 * 03 — session: Connect opens a relay session, the id is visible in the
 * dashboard, and the relay's own session list contains it.
 */
test("Connect opens a relay session that appears in the API list", async ({ page }) => {
  await page.goto("/");

  const sessionId = page.getByTestId("relay-session-id");
  await expect(sessionId).toHaveText("—");

  // `exact: true`: "Connect" is a substring of "Disconnect", so the default
  // substring name match resolves to both buttons and violates strict mode.
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await waitForRelayStatus(page, "open");

  const id = (await sessionId.innerText()).trim();
  expect(id, "the dashboard shows the relay-assigned session id").toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );

  const sessions = await listSessions();
  expect(sessions.map((session) => session.id)).toContain(id);
});