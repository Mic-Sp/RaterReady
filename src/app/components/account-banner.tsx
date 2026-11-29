import type { AuthIdentity } from "../../server/auth/accounts";
import { VerificationRequestForm } from "./account-link-forms";

/** Give unverified learners the email action; routine account status lives in the header. */
export function AccountBanner({ user, delivery }: { user: AuthIdentity | null; delivery?: string }) {
  if (!user || user.isSyntheticFixture || user.emailVerifiedAt) return null;
  return <aside className="account-notice" aria-label="Closed alpha account access">
    <p><strong>Email verification pending.</strong> You can learn and practice now. Verify your email before starting the timed Generalist Qualification Exam.</p>
    {delivery === "AUTH_EMAIL_DISPATCHED" && <p>We sent a verification link to your inbox. Check your spam folder if you don’t see it.</p>}
    {delivery === "AUTH_EMAIL_DELIVERY_FAILED" && <p>We couldn’t send your verification email. Use the button below to try again.</p>}
    <VerificationRequestForm />
  </aside>;
}
