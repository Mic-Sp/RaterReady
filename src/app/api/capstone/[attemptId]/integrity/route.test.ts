import { beforeEach, expect, it, vi } from "vitest";
import { AuthorizationError } from "../../../../../server/auth/guards";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), record: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../../../lib/auth", () => ({ requireCandidate: mocks.guard }));
vi.mock("../../../../../lib/prisma", () => ({ prisma: "test-db" }));
vi.mock("../../../../../server/capstone/integrity", () => ({ recordCapstoneIntegrity: mocks.record }));
const report = { documentId: crypto.randomUUID(), focusLossCount: 0, awayMs: 0, blockedPasteCount: 1, captureShortcutCount: 0 };
function send(body = JSON.stringify(report), contentType = "application/json") {
  return POST(new Request("http://localhost/api/capstone/owned/integrity", {
    method: "POST", headers: { "content-type": contentType }, body,
  }), { params: Promise.resolve({ attemptId: "owned" }) });
}
beforeEach(() => { vi.resetAllMocks(); mocks.guard.mockResolvedValue({ id: "session-user" }); });
it.each([401, 403] as const)("requires fresh candidate access (%s)", async (status) => {
  mocks.guard.mockRejectedValue(new AuthorizationError(status));
  expect((await send()).status).toBe(status);
  expect(mocks.record).not.toHaveBeenCalled();
});
it("accepts only bounded counter reports and binds writes to the authenticated candidate", async () => {
  expect((await send("x".repeat(1025))).status).toBe(413);
  expect((await send("{}", "text/plain")).status).toBe(415);
  expect((await send(JSON.stringify({ ...report, candidateId: "other" }))).status).toBe(400);
  expect((await send(JSON.stringify({ ...report, idleMs: -1 }))).status).toBe(400);
  expect(mocks.record).not.toHaveBeenCalled();
  mocks.record.mockResolvedValue(true);
  expect((await send()).status).toBe(204);
  expect(mocks.record).toHaveBeenLastCalledWith("test-db", "session-user", "owned", { ...report, tabSwitchCount: 0, idleMs: 0 });
  const extended = { ...report, tabSwitchCount: 3, idleMs: 300_000 };
  expect((await send(JSON.stringify(extended))).status).toBe(204);
  expect(mocks.record).toHaveBeenLastCalledWith("test-db", "session-user", "owned", extended);
  mocks.record.mockResolvedValue(false);
  const unavailable = await send();
  expect(unavailable.status).toBe(404);
  expect(await unavailable.text()).toBe("");
});
