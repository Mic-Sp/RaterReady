import type { Metadata } from "next";
import Link from "next/link";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { ForgotPasswordForm } from "../components/account-link-forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Request password reset | RaterReady", referrer: "no-referrer" };

/** Public request page: account/sole-owner identity controls preview privileges, never the generic public confirmation. */
export default async function ForgotPasswordPage() {
  const viewer = await optionalPageIdentity();
  return <section className="page-card public-auth-page" aria-labelledby="forgot-heading">
    <p className="eyebrow">RaterReady · Closed Alpha</p><h1 id="forgot-heading">Reset your password</h1>
    <p className="page-intro">Request a one-time link for your live candidate account. Reset links expire after one hour.</p>
    <p>If your email does not arrive, contact Michael Sprague for account assistance.</p>
    {viewer?.role === "ADMIN_REVIEWER" && <Link href="/admin/users">Manage learner recovery</Link>}
    <ForgotPasswordForm />
    <p className="form-note"><Link href="/login">Return to sign in</Link></p>
  </section>;
}
