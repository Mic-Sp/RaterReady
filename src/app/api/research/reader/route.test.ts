import { beforeEach, expect, it, vi } from "vitest";
import { AuthorizationError } from "../../../../server/auth/guards";
import { POST } from "./route";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({ guard: vi.fn(), budget: vi.fn(), read: vi.fn() }));
vi.mock("../../../../lib/auth", () => ({ requireCandidate: mocks.guard }));
vi.mock("../../../../lib/prisma", () => ({ prisma: {} }));
vi.mock("../../../../lib/env", () => ({ env: { AUTH_SECRET: "test" } }));
vi.mock("../../../../server/auth/registration-rate-limit", () => ({ consumeResearchBudget: mocks.budget }));
vi.mock("../../../../server/research/reader", () => ({ readSource: mocks.read }));
function send() {
  return POST(new Request("http://localhost/api/research/reader", { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ link: "https://example.org/" }) }));
}
beforeEach(() => { vi.resetAllMocks(); mocks.guard.mockResolvedValue({ id: "learner" }); mocks.budget.mockResolvedValue(true); });
it.each([401, 403] as const)("requires candidate access before retrieval (%s)", async status => {
  mocks.guard.mockRejectedValue(new AuthorizationError(status));
  expect((await send()).status).toBe(status);
  expect(mocks.read).not.toHaveBeenCalled();
});
it("shares the learner's search quota", async () => {
  mocks.budget.mockResolvedValue(false);
  expect((await send()).status).toBe(429);
  expect(mocks.budget).toHaveBeenCalledWith({}, "learner", "test");
  expect(mocks.read).not.toHaveBeenCalled();
});
it("returns a generic failure without forwarding publisher content", async () => {
  mocks.read.mockRejectedValue(new Error("publisher detail"));
  const response = await send();
  expect(response.status).toBe(502);
  expect(await response.text()).toBe("");
});
