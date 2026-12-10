import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { roleLandingPath } from "../../lib/role-routing";
import { publicRegistrationAllowed } from "../../server/auth/registration-policy";
import { RegistrationForm } from "./registration-form";
import { AuthCard } from "../components/auth-card";

export const metadata: Metadata = { title: "Create a Learner Account | RaterReady" };

/** Public candidate registration; signed-in users return to their server-selected role destination. */
export default async function RegistrationPage() {
  const user = await optionalPageIdentity();
  if (user) redirect(roleLandingPath(user.role));
  return <AuthCard headingId="registration-heading" title="Create Your Learner Account" eyebrow="Free Learner Account · Closed Alpha">
    {publicRegistrationAllowed() ? <>
      <p className="page-intro">Start learning and practicing for free. You can get started before verifying your email.</p>
      <RegistrationForm />
    </> : <p>Public registration is currently closed.</p>}
    <div className="auth-secondary-links"><Link href="/login" className="inline-link">Already Have an Account? Sign In</Link></div>
  </AuthCard>;
}
