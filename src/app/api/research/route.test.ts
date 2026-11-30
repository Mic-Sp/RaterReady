import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";
import { AuthorizationError } from "../../../server/auth/guards";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), budget: vi.fn(), increment: vi.fn(), search: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../lib/auth", () => ({ requireCandidate: mocks.guard }));
vi.mock("../../../lib/env", () => ({ env: { AUTH_SECRET: "fixture" } }));
vi.mock("../../../lib/prisma", () => ({ prisma: { $executeRaw: mocks.increment } }));
vi.mock("../../../server/auth/registration-rate-limit", () => ({ consumeResearchBudget: mocks.budget }));
vi.mock("../../../server/research/search", () => ({ searchResearch: mocks.search }));
function send(input: unknown) {
  return POST(new Request("http://localhost/api/research", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) }));
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue({ id: "learner" });
  mocks.budget.mockResolvedValue(true);
  mocks.search.mockResolvedValue({ offline: false, entries: [] });
});
it.each([401, 403] as const)("requires a candidate session (%s)", async status => {
  mocks.guard.mockRejectedValue(new AuthorizationError(status));
  expect((await send({ q: "CPI" })).status).toBe(status);
  expect(mocks.budget).not.toHaveBeenCalled();
  expect(mocks.search).not.toHaveBeenCalled();
});
it("rejects invalid input and exhausted learner budgets before spending provider credits or counting queries", async () => {
  for (const input of [{ q: " " }, { q: "a".repeat(301) }, { q: "CPI", researchQueryCount: 8 }]) expect((await send(input)).status).toBe(400);
  mocks.budget.mockResolvedValue(false);
  expect((await send({ q: "CPI", attemptId: "owned" })).status).toBe(429);
  expect(mocks.budget).toHaveBeenCalledWith(expect.anything(), "learner", "fixture");
  expect(mocks.increment).not.toHaveBeenCalled();
  expect(mocks.search).not.toHaveBeenCalled();
});
it("requires a matching active exam for exam searches and leaves practice uncounted", async () => {
  expect((await send({ q: " Census " })).status).toBe(200);
  expect(mocks.increment).not.toHaveBeenCalled();
  expect(mocks.search).toHaveBeenCalledWith("Census");
  mocks.increment.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
  expect((await send({ q: "CPI", attemptId: "foreign" })).status).toBe(404);
  expect(mocks.search).toHaveBeenCalledTimes(1);
  expect((await send({ q: "CPI", attemptId: "owned" })).status).toBe(200);
  expect(mocks.increment).toHaveBeenLastCalledWith(expect.anything(), "owned", "learner");
});
