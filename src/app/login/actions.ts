"use server";

import { tourFormRequested, tourDestination } from "../../lib/tour-intent";
import { assessmentReturnPath } from "../../lib/assessment-return";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn } from "../../lib/auth";
import { SIGN_IN_FAILURE, type SignInState } from "./form-state";

const formSchema = z.object({
  accountCode: z.string().trim().min(1, "Enter your account identifier.").max(254, "Use 254 characters or fewer."),
  password: z.string().min(8, "Use 8 to 128 characters.").max(128, "Use 8 to 128 characters."),
});

/**
 * Public sign-in boundary: validate input, then delegate verification/cookies to Auth.js.
 * Never return passwords, account existence, roles, or raw provider/database errors.
 */
export async function submitSignIn(previous: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = formSchema.safeParse({ accountCode: formData.get("accountCode"), password: formData.get("password") });
  const attempt = previous.attempt + 1;
  if (!parsed.success) {
    const errors = parsed.error.flatten().fieldErrors;
    return { attempt, accountCode: typeof formData.get("accountCode") === "string" ? String(formData.get("accountCode")).slice(0, 254) : "",
      error: "Check the fields below and try again.",
      fieldErrors: { accountCode: errors.accountCode?.[0], password: errors.password?.[0] } };
  }
  try {
    await signIn("credentials", { ...parsed.data, redirect: false, redirectTo: "/" });
  } catch {
    // All sign-in failures have the same UI state. Increment attempts so repeated
    // identical errors are announced again without serializing the submitted password.
    return { attempt, accountCode: parsed.data.accountCode, error: SIGN_IN_FAILURE };
  }
  // The proxy verifies the new session and routes reviewers away from the candidate preview.
  if (tourFormRequested(formData)) redirect(tourDestination);
  // The destination independently enforces its database role and ownership guards.
  redirect(assessmentReturnPath(formData.get("redirectTo")) ?? "/");
}
