import type { Metadata } from "next";
import Link from "next/link";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { ForgotPasswordForm } from "../components/account-link-forms";
import { AuthCard } from "../components/auth-card";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Request Password Reset | RaterReady", referrer: "no-referrer" };

/** Public request page: account/sole-owner identity controls preview privileges, never the generic public confirmation. */
export default async function ForgotPasswordPage() {
  const viewer = await optionalPageIdentity();
  return <AuthCard headingId="forgot-heading" title="Reset Your Password" eyebrow="RaterReady · Closed Alpha">
    <p className="page-intro">Request a one-time link for your live candidate account. Reset links expire after one hour.</p>
    <p>If your email does not arrive, contact Michael Sprague for account assistance.</p>
    {viewer?.role === "ADMIN_REVIEWER" && <div className="auth-secondary-links"><Link className="inline-link" href="/admin/users">Manage Learner Recovery</Link></div>}
    <ForgotPasswordForm />
    <div className="auth-secondary-links"><Link className="inline-link" href="/login"><span aria-hidden="true">← </span>Return to Sign In</Link></div>
  </AuthCard>;
}
