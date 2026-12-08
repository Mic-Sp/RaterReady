import { assessmentReturnPath } from "../../lib/assessment-return";
import { publicRegistrationAllowed } from "../../server/auth/registration-policy";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { roleLandingPath } from "../../lib/role-routing";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { SignInForm } from "./sign-in-form";
import Link from "next/link";
import { REGISTRATION_SIGN_IN_NOTICE } from "./form-state";

import { GoogleControl } from "./google-control";
import { googleCredentials } from "../../server/auth/google";

const googleMessages = new Map([
  ["GoogleVerification", "Google must verify your email address before you can sign in."],
  ["GoogleLocalVerification", "Sign in with your RaterReady password, open Your account, and connect Google there."],
  ["GoogleConsent", "To create your account, read and accept the Closed Alpha terms, then continue with Google."],
  ["GoogleEnrollmentClosed", "New accounts are by invitation. Use your invited Google email or contact the project owner."],
]);
export const metadata: Metadata = { title: "Sign In | RaterReady" };

/** Public sign-in screen; existing sessions are revalidated and routed by their database role. */
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ redirectTo?: string | string[]; error?: string | string[]; notice?: string | string[] }> }) {
  const user = await optionalPageIdentity();
  const { error, notice, redirectTo } = await searchParams;
  const target = assessmentReturnPath(redirectTo);
  if (user && !target) redirect(roleLandingPath(user.role));
  const oauthError = typeof error === "string" && error !== "CredentialsSignin";
  return (
    <section className="page-card public-auth-page" aria-labelledby="sign-in-heading">
      <p className="eyebrow">Your RaterReady account</p>
      <h1 id="sign-in-heading">Welcome Back.</h1>
      {notice === "registration-sign-in" && <p className="registration-sign-in-notice" role="status" aria-label="Registration sign-in notice">{REGISTRATION_SIGN_IN_NOTICE}</p>}
      {oauthError && <p role="alert" className="form-error">{googleMessages.get(error) ?? "Sign-in didn’t finish. Try again or use your RaterReady password."}</p>}
      <SignInForm redirectTo={target} hasError={Boolean(error) && !oauthError} />
      <div className="auth-secondary-links">
        <Link href="/forgot-password" className="inline-link">Forgot your password?</Link>
        {publicRegistrationAllowed() && <Link href="/register" className="inline-link">New here? Create a free learner account</Link>}
      </div>
      {googleCredentials() && <GoogleControl redirectTo={target} />}
    </section>
  );
}
