import { beforeEach, describe, expect, it, vi } from "vitest";
import { changePassword } from "./actions";

const mocks = vi.hoisted(() => ({ session: vi.fn(), change: vi.fn(), renew: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../lib/auth", () => ({ requireSession: mocks.session, renewCurrentSession: mocks.renew }));
vi.mock("../../lib/prisma", () => ({ prisma: "test-db" }));
vi.mock("../../lib/env", () => ({ env: { AUTH_SECRET: "test-secret" } }));
vi.mock("../../server/auth/account-settings", () => ({ changeAccountPassword: mocks.change }));
vi.mock("../../server/auth/account-erasure", () => ({ eraseOwnAccount: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));

const actor = { id: "reviewer", role: "ADMIN_REVIEWER", sessionVersion: 7, isSyntheticFixture: false };
const password = "After8!stone";

/** Send the same three field names as the password rotation form. */
function submit(confirmation = password, newPassword = password) {
  const form = new FormData();
  form.set("currentPassword", "Before9!berry");
  form.set("newPassword", newPassword);
  form.set("confirmNewPassword", confirmation);
  return changePassword({ message: "" }, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue(actor);
});

describe("Change Password action", () => {
  it("requires an authenticated live account", async () => {
    mocks.session.mockRejectedValueOnce(new Error("Authentication required."));
    await expect(submit()).rejects.toThrow("Authentication required.");
    mocks.session.mockResolvedValueOnce({ ...actor, isSyntheticFixture: true });
    await expect(submit()).rejects.toThrow("Forbidden.");
    expect(mocks.change).not.toHaveBeenCalled();
  });

  it("rejects mismatched confirmation and passwords that fail the shared policy before writing", async () => {
    await expect(submit("Different8!stone")).resolves.toMatchObject({ error: true, field: "confirmNewPassword" });
    await expect(submit("tiny", "tiny")).resolves.toMatchObject({ error: true, field: "password", message: "Use at least 8 characters." });
    expect(mocks.change).not.toHaveBeenCalled();
  });

  it.each([
    ["incorrect", "currentPassword", "Your current password is incorrect."],
    ["same-password", "password", "Choose a different password from your current one."],
    ["no-password", undefined, "There is no password to change. Use your existing sign-in method."],
  ])("renders safe inline feedback for %s", async (status, field, message) => {
    mocks.change.mockResolvedValue({ status });
    await expect(submit()).resolves.toEqual({ error: true, ...(field ? { field } : {}), message });
    expect(mocks.renew).not.toHaveBeenCalled();
  });

  it("renews the initiating browser after a successful update", async () => {
    mocks.change.mockResolvedValue({ status: "saved", version: 8 });
    mocks.renew.mockResolvedValue(true);
    await expect(submit()).rejects.toThrow("/account?notice=password-saved");
    expect(mocks.change).toHaveBeenCalledWith("test-db", actor, password, "Before9!berry", "test-secret");
    expect(mocks.renew).toHaveBeenCalledWith(actor.id, 7, 8);
  });
});
