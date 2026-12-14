import { tourDestination, tourRequested } from "../../lib/tour-intent";
import { assessmentReturnPath } from "../../lib/assessment-return";
import { publicRegistrationAllowed } from "../../server/auth/registration-policy";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { roleLandingPath } from "../../lib/role-routing";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { SignInForm } from "./sign-in-form";
import Link from "next/link";
import { REGISTRATION_SIGN_IN_NOTICE } from "./form-state";
import { AuthCard } from "../components/auth-card";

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
export default async function SignInPage({ searchParams }: { searchParams: Promise<{ tour?: string | string[]; redirectTo?: string | string[]; error?: string | string[]; notice?: string | string[] }> }) {
  const user = await optionalPageIdentity();
  const params = await searchParams;
  const { error, notice, redirectTo } = params;
  const tour = tourRequested(params);
  const target = assessmentReturnPath(redirectTo);
  if (user && !target) redirect(tour && user.role === "CANDIDATE" ? tourDestination : roleLandingPath(user.role));
  const oauthError = typeof error === "string" && error !== "CredentialsSignin";
  return (
    <AuthCard headingId="sign-in-heading" title="Welcome Back." eyebrow="Your RaterReady Account">
      {notice === "registration-sign-in" && <p className="registration-sign-in-notice" role="status" aria-label="Registration sign-in notice">{REGISTRATION_SIGN_IN_NOTICE}</p>}
      {oauthError && <p role="alert" className="form-error">{googleMessages.get(error) ?? "Sign-in didn’t finish. Try again or use your RaterReady password."}</p>}
      <SignInForm tour={tour} redirectTo={target} hasError={Boolean(error) && !oauthError} />
      <div className="auth-secondary-links">
        <Link href="/forgot-password" className="inline-link">Forgot Your Password?</Link>
        {publicRegistrationAllowed() && <Link href="/register" className="inline-link">New Here? Create a Free Learner Account</Link>}
      </div>
      {googleCredentials() && <>
        <p className="my-4 flex items-center gap-3 text-xs font-medium tracking-wider text-(--muted) uppercase before:h-px before:flex-1 before:bg-(--line) after:h-px after:flex-1 after:bg-(--line)">Or</p>
        <GoogleControl tour={tour} redirectTo={target} />
      </>}
    </AuthCard>
  );
}
