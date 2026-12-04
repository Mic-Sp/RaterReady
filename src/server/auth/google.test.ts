import { afterEach, expect, it, vi } from "vitest";
import { googleCredentials, safeAuthRedirect } from "./google";
vi.mock("server-only", () => ({}));
afterEach(() => vi.unstubAllEnvs());

it.each([["", ""], ["id", " "], ["", "secret"]])("disables Google for incomplete configuration", (id, secret) => {
  vi.stubEnv("GOOGLE_CLIENT_ID", id);
  vi.stubEnv("GOOGLE_CLIENT_SECRET", secret);
  expect(googleCredentials()).toBeNull();
});

const baseUrl = "https://alpha.example";
it.each(["https://elsewhere.example", "//elsewhere.example", "/\\elsewhere.example", "javascript:alert(1)", "blob:https://alpha.example/id", "https://alpha.example@elsewhere.example"])
("rejects external callback %s", url => {
  expect(safeAuthRedirect({ url, baseUrl })).toBe(baseUrl + "/dashboard");
});
it("retains internal callback paths and queries", () => {
  expect(safeAuthRedirect({ url: "/practice?level=1", baseUrl })).toBe(baseUrl + "/practice?level=1");
});
