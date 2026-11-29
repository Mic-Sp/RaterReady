import { beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const mocks = vi.hoisted(() => ({ spend: vi.fn(), update: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../lib/auth", () => ({ requireCandidate: async () => ({ id: "learner", sessionVersion: 1 }) }));
vi.mock("../../../lib/env", () => ({ env: { AUTH_SECRET: "fixture" } }));
vi.mock("../../../lib/prisma", () => ({ prisma: { $executeRaw: mocks.update } }));
vi.mock("../../../server/auth/registration-rate-limit", () => ({ consumeActivityBudget: mocks.spend }));
beforeEach(() => { vi.resetAllMocks(); mocks.spend.mockResolvedValue(true); });

const request = (body: string) => new Request("http://localhost/api/learning-activity", {
  method: "POST", headers: { "content-type": "application/json" }, body,
});

it.each([["{", 400], ["{}", 400], ['{"lesson":"true"}', 400], ['{"lesson":true,"score":10}', 400],
  ["é".repeat(513), 413]] as const)("rejects invalid or oversized activity before mutation (%#)", async (body, status) => {
  expect((await POST(request(body))).status).toBe(status);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("updates only valid, admitted activity", async () => {
  const body = '{"lesson":false}';
  expect((await POST(request(body))).status).toBe(204);
  mocks.spend.mockResolvedValue(false);
  expect((await POST(request(body))).status).toBe(429);
  expect(mocks.update).toHaveBeenCalledTimes(1);
});
