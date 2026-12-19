"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { redirect } from "next/navigation";
import { renewCurrentSession, requireCandidate, requireSession, signOut } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { eraseOwnAccount } from "../../server/auth/account-erasure";
import { accountDisplayNameSchema, accountPasswordSchema } from "../../lib/registration";
import { env } from "../../lib/env";
import { changeAccountPassword, revokeOtherAccountSessions, saveDisplayName } from "../../server/auth/account-settings";
import { AuthorizationError } from "../../server/auth/guards";
import type { AuthIdentity } from "../../server/auth/accounts";

/** Erase the signed-in learner, then clear their Auth.js cookie and return to the public homepage. */
export async function deleteMyAccount(_previous: { message: string }, form: FormData) {
  try {
    if (!await eraseOwnAccount(prisma, form.get("confirmation"))) {
      return { message: "Type DELETE to confirm deletion of your learner account." };
    }
  } catch (error) {
    if (error instanceof AuthorizationError) throw error;
    return { message: "Your account could not be erased. Try again." };
  }
  try { await signOut({ redirect: false }); } catch { /* The committed security version already revoked this cookie. */ }
  redirect("/?notice=account-erased");
}


type SettingsState = { message: string; field?: "displayName" | "currentPassword" | "password" | "confirmNewPassword"; error?: boolean };
const displayNameSchema = accountDisplayNameSchema.refine(value => value.length > 0, "Enter a display name.");
const currentPasswordSchema = z.string().min(1, "Enter your current password.").max(128, "Use 128 characters or fewer.");

/** Update the signed-in learner's name and refresh the shared header from the database. */
export async function updateDisplayName(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  const actor = await requireCandidate();
  const name = displayNameSchema.safeParse(form.get("displayName") ?? "");
  if (actor.isSyntheticFixture) throw new AuthorizationError(403);
  if (!name.success) return { message: name.error.issues[0].message, field: "displayName", error: true };
  try {
    if (!await saveDisplayName(prisma, actor, name.data)) return { error: true, message: "Reload this page and try again." };
  } catch (error) {
    if (error instanceof AuthorizationError) throw error;
    return { error: true, message: "Your display name could not be saved. Try again." };
  }
  refresh();
  return { message: "Display name saved." };
}

async function renewAfterSecurityChange(id: string, previousVersion: number, version: number, notice: "password-saved" | "sessions-revoked"): Promise<never> {
  const renewed = await renewCurrentSession(id, previousVersion, version).catch(() => false);
  // A second security change or revocation can win before the cookie is renewed.
  if (!renewed) redirect("/login");
  // Navigate with the new cookie. Rendering on the original action request can
  // still see its invalidated incoming cookie and redirect a successful change to login.
  redirect(`/account?notice=${notice}`);
}

async function savePassword(actor: AuthIdentity, password: string, currentPassword: string | null): Promise<SettingsState> {
  const result = await changeAccountPassword(prisma, actor, password, currentPassword, env.AUTH_SECRET).catch(error => {
    if (error instanceof AuthorizationError) throw error;
    return { status: "unavailable" } as const;
  });
  if (result.status === "incorrect") return { field: "currentPassword", error: true, message: "Your current password is incorrect." };
  if (result.status === "same-password") return { field: "password", error: true, message: "Choose a different password from your current one." };
  if (result.status === "no-password") return { error: true, message: "There is no password to change. Use your existing sign-in method." };
  if (result.status === "limited") return { error: true, message: "Too many password attempts. Try again in 15 minutes." };
  if (result.status !== "saved") return { error: true, message: "Your password could not be saved. Reload this page and try again." };
  return renewAfterSecurityChange(actor.id, actor.sessionVersion, result.version, "password-saved");
}

/** Validate confirmation and require the current password before rotating an existing local credential. */
export async function changePassword(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  const actor = await requireSession();
  if (actor.isSyntheticFixture) throw new AuthorizationError(403);
  const currentPassword = currentPasswordSchema.safeParse(form.get("currentPassword") ?? "");
  if (!currentPassword.success) return { field: "currentPassword", error: true, message: currentPassword.error.issues[0].message };
  const newPassword = accountPasswordSchema.safeParse(form.get("newPassword") ?? "");
  if (!newPassword.success) return { field: "password", error: true, message: newPassword.error.issues[0].message };
  if (newPassword.data !== form.get("confirmNewPassword")) {
    return { field: "confirmNewPassword", error: true, message: "The new passwords don’t match." };
  }
  return savePassword(actor, newPassword.data, currentPassword.data);
}

/** Preserve first-time password setup for Google-linked learners without a local password. */
export async function setPassword(_previous: SettingsState, form: FormData): Promise<SettingsState> {
  const actor = await requireCandidate();
  if (actor.isSyntheticFixture) throw new AuthorizationError(403);
  const password = accountPasswordSchema.safeParse(form.get("password") ?? "");
  if (!password.success) return { field: "password", error: true, message: password.error.issues[0].message };
  return savePassword(actor, password.data, null);
}

/** Sign out other sessions for the current learner without changing their sign-in methods. */
export async function signOutOtherSessions(): Promise<SettingsState> {
  const actor = await requireCandidate();
  const version = await revokeOtherAccountSessions(prisma, actor).catch(error => {
    if (error instanceof AuthorizationError) throw error;
    return null;
  });
  if (version === null) return { error: true, message: "Other sessions could not be signed out. Reload this page and try again." };
  return renewAfterSecurityChange(actor.id, actor.sessionVersion, version, "sessions-revoked");
}
