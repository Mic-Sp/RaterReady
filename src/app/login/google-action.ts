"use server";

import { tourFormRequested, tourDestination } from "../../lib/tour-intent";
import { assessmentReturnPath } from "../../lib/assessment-return";
import { redirect } from "next/navigation";
import { requireCandidate, signIn } from "../../lib/auth";
import { env } from "../../lib/env";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../lib/registration";
import { beginGoogleIntent } from "../../server/auth/google-intent";
import { googleCredentials } from "../../server/auth/google";

/** Start Auth.js OIDC after the user chooses the button beside the versioned terms. */
export async function startGoogleSignIn(version: string, connect: boolean, formData: FormData) {
  if (!googleCredentials() || version !== CLOSED_ALPHA_TERMS_VERSION) redirect("/login?error=GoogleSignIn");
  const local = connect ? await requireCandidate() : undefined;
  if (local?.isSyntheticFixture) redirect("/account?notice=google-link-failed");
  let target: string;
  try {
    await beginGoogleIntent(env.AUTH_SECRET, { consent: formData.get("consent") === "accepted", local });
    const redirectTo = connect ? "/account?notice=google-linked"
      : tourFormRequested(formData) ? tourDestination : assessmentReturnPath(formData.get("redirectTo")) ?? "/dashboard";
    target = await signIn("google", { redirect: false, redirectTo });
  } catch { redirect("/login?error=GoogleSignIn"); }
  redirect(target);
}
