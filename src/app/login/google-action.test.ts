import { beforeEach, expect, it, vi } from "vitest";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../lib/registration";
import { startGoogleSignIn } from "./google-action";

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), requireCandidate: vi.fn() }));
vi.mock("../../lib/auth", () => mocks);
vi.mock("../../lib/env", () => ({ env: { AUTH_SECRET: "synthetic" } }));
vi.mock("../../server/auth/google", () => ({ googleCredentials: () => ({}) }));
vi.mock("../../server/auth/google-intent", () => ({ beginGoogleIntent: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.signIn.mockResolvedValue("synthetic-provider");
});

it.each([
  [false, ["1"], null, "/dashboard?tour=1"],
  [false, [], null, "/"],
  [false, ["1", "1"], null, "/"],
  [false, ["https://external.invalid"], null, "/"],
  [false, ["1"], "/practice/demo?resume=yes", "/practice/demo?resume=yes"],
  [true, ["1"], null, "/account?notice=google-linked"],
] as const)("keeps Google linking and recovery distinct from the fixed tour (%s, %j, %s)", async (connect, flags, recovery, expected) => {
  const form = new FormData();
  flags.forEach(flag => form.append("tour", flag));
  if (recovery) form.set("redirectTo", recovery);
  await expect(startGoogleSignIn(CLOSED_ALPHA_TERMS_VERSION, connect, form)).rejects.toThrow("synthetic-provider");
  expect(mocks.signIn).toHaveBeenCalledWith("google", { redirect: false, redirectTo: expected });
});
