import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSED_ALPHA_TERMS_VERSION, REGISTRATION_RECEIVED, type RegistrationState } from "../../lib/registration";
const mocks = vi.hoisted(() => {
  const findUnique = vi.fn();
  return { register: vi.fn(), findUnique, db: { user: { findUnique } }, signIn: vi.fn(), redirect: vi.fn() };
});
vi.mock("server-only", () => ({}));
vi.mock("../../lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("../../lib/env", () => ({ env: { AUTH_SECRET: "test registration secret at least 32 chars" } }));
vi.mock("../../server/auth/registration", () => ({ registerCandidate: mocks.register }));
vi.mock("../../lib/auth", () => ({ signIn: mocks.signIn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [{ name: "authjs.session-token", value: "fixture" }] }) }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import { submitRegistration } from "./actions";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.register.mockResolvedValue({ status: "received", message: REGISTRATION_RECEIVED });
  mocks.redirect.mockImplementation((path) => { throw new Error(`REDIRECT:${path}`); });
});
const initial: RegistrationState = { status: "idle", attempt: 0, message: "" };
/** Public form input; only the server can assign authority and acceptance timestamps. */
function form() {
  const data = new FormData();
  for (const [key, value] of Object.entries({ email: "test@example.invalid", password: "River9!x", consent: "accepted", consentVersion: CLOSED_ALPHA_TERMS_VERSION })) data.set(key, value);
  return data;
}

describe("public registration action boundary", () => {
  it("hands valid credentials to Auth.js after registration and redirects to welcome", async () => {
    mocks.signIn.mockResolvedValue("https://example.invalid/welcome");
    await expect(submitRegistration(initial, form())).rejects.toThrow("REDIRECT:/welcome");
    expect(mocks.signIn).toHaveBeenCalledWith("credentials", expect.objectContaining({ accountCode: "test@example.invalid",
      registrationHandoff: "true", redirect: false }));
  });

  it("uses the generic fallback if authentication fails", async () => {
    mocks.signIn.mockRejectedValue(new Error("CredentialsSignin"));
    await expect(submitRegistration(initial, form())).rejects.toThrow("REDIRECT:/login?notice=registration-sign-in");
  });

  it.each(["invalid", "limited", "unavailable"] as const)("does not attempt a session for %s registration", async (status) => {
    mocks.register.mockResolvedValue({ status, message: "Try again." });
    expect(await submitRegistration(initial, form())).toMatchObject({ status, attempt: 1 });
    expect(mocks.signIn).not.toHaveBeenCalled();
    expect(mocks.findUnique).not.toHaveBeenCalled();
  });

  it("preserves malicious role/identity fields for strict rejection instead of silently stripping them", async () => {
    const data = form(); data.set("role", "ADMIN_REVIEWER"); data.set("isSyntheticFixture", "true"); data.set("__proto__", "override");
    data.set("$ACTION_ID_framework", "native progressive form metadata");
    mocks.register.mockResolvedValue({ status: "invalid" });
    await submitRegistration(initial, data);
    const payload = mocks.register.mock.calls[0][1];
    expect(payload).toMatchObject({ role: "ADMIN_REVIEWER", isSyntheticFixture: "true", __proto__: "override" });
    expect(Object.hasOwn(payload, "__proto__")).toBe(true);
    expect(payload).not.toHaveProperty("$ACTION_ID_framework");
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("marks duplicate form fields invalid and does not trust the client's attempt counter for abuse limits", async () => {
    const data = form(); data.append("consent", "forged");
    mocks.register.mockResolvedValue({ status: "invalid" });
    expect((await submitRegistration({ ...initial, attempt: Infinity }, data)).attempt).toBe(1);
    expect(mocks.register.mock.calls[0][1]).toMatchObject({ invalidRepeatedField: true });
  });
});
