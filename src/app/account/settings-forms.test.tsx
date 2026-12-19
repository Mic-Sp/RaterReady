// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { PasswordSettingsForm } from "./settings-forms";
import { changePassword } from "./actions";

vi.mock("./actions", () => ({ changePassword: vi.fn(), setPassword: vi.fn(), updateDisplayName: vi.fn(), signOutOtherSessions: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("toggles each password independently and masks both when submitting", async () => {
  const user = userEvent.setup();
  vi.mocked(changePassword).mockResolvedValue({ message: "Your current password is incorrect.", error: true, field: "currentPassword" });
  render(<PasswordSettingsForm hasPassword />);
  const current = screen.getByLabelText<HTMLInputElement>("Current password", { exact: true });
  const next = screen.getByLabelText<HTMLInputElement>("New password", { exact: true });
  const confirm = screen.getByLabelText<HTMLInputElement>("Confirm new password", { exact: true });
  await user.type(current, "Before9!berry");
  await user.type(next, "After8!stone");
  await user.type(confirm, "After8!stone");
  expect([current.type, next.type]).toEqual(["password", "password"]);

  const currentToggle = screen.getByRole("button", { name: "Show current password" });
  expect(currentToggle.getAttribute("aria-controls")).toBe(current.id);
  await user.click(currentToggle);
  expect([current.type, next.type]).toEqual(["text", "password"]);
  expect(screen.getByRole("button", { name: "Hide current password" }).getAttribute("aria-pressed")).toBe("true");

  const nextToggle = screen.getByRole("button", { name: "Show new password" });
  await user.click(nextToggle);
  expect(screen.getByRole("button", { name: "Hide new password" }).getAttribute("aria-pressed")).toBe("true");
  expect(next.type).toBe("text");
  expect(vi.mocked(changePassword)).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Change Password" }));
  const [, submitted] = vi.mocked(changePassword).mock.calls[0];
  expect(submitted.get("currentPassword")).toBe("Before9!berry");
  expect(submitted.get("newPassword")).toBe("After8!stone");
  expect(submitted.get("confirmNewPassword")).toBe("After8!stone");
  expect([current.type, next.type]).toEqual(["password", "password"]);
  expect((await screen.findByRole("alert")).textContent).toBe("Your current password is incorrect.");
});

it("preserves the pasted value and autofill hint when showing or hiding a new password", async () => {
  const user = userEvent.setup();
  render(<PasswordSettingsForm hasPassword={false} />);
  const next = screen.getByLabelText<HTMLInputElement>("New password", { exact: true });
  expect(screen.queryByRole("button", { name: "Show current password" })).toBeNull();
  expect(screen.queryByLabelText("Confirm new password")).toBeNull();
  expect(screen.queryByRole("form", { name: "Change Password" })).toBeNull();
  expect(next.type).toBe("password");
  expect(next.autocomplete).toBe("new-password");
  await user.click(next);
  await user.paste("After8!stone");
  const toggle = screen.getByRole("button", { name: "Show new password" });
  await user.tab();
  expect(document.activeElement).toBe(toggle);
  await user.keyboard(" ");
  expect(screen.getByRole("button", { name: "Hide new password" }).getAttribute("aria-pressed")).toBe("true");
  expect(next.type).toBe("text");
  expect(next.value).toBe("After8!stone");
  await user.keyboard("{Enter}");
  expect(toggle.getAttribute("aria-pressed")).toBe("false");
  expect(next.type).toBe("password");
  expect(next.value).toBe("After8!stone");
});
