"use server";

import { redirect } from "next/navigation";
import { signOut } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { eraseOwnAccount } from "../../server/auth/account-erasure";
import { AuthorizationError } from "../../server/auth/guards";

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
