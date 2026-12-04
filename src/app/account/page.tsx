import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { AccountErasureForm } from "../components/account-erasure-form";
import { deleteMyAccount } from "./actions";

import { GoogleControl } from "../login/google-control";
import { googleCredentials } from "../../server/auth/google";

export const metadata: Metadata = { title: "Your account | RaterReady" };

/** Learners can manage their own account. The operator manages shared demo accounts. */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const candidate = await requirePageRole("CANDIDATE");
  const { notice } = await searchParams;
  return <section className="page-card learning-page" aria-labelledby="account-heading">
    <h1 id="account-heading">Your account</h1>
    {notice === "google-link-failed" && <p role="alert">Google could not be connected. Use the verified Google email matching your RaterReady account.</p>}
    {notice === "google-linked" && <p role="status">Google sign-in is connected.</p>}
    {candidate.isSyntheticFixture ? <p>The operator manages this shared demo account.</p>
      : <>{googleCredentials() && <GoogleControl connect />}<AccountErasureForm action={deleteMyAccount} /></>}
  </section>;
}
