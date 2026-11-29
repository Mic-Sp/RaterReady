import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { AccountErasureForm } from "../components/account-erasure-form";
import { deleteMyAccount } from "./actions";

export const metadata: Metadata = { title: "Your account | RaterReady" };

/** Learners can manage their own account. The operator manages shared demo accounts. */
export default async function AccountPage() {
  const candidate = await requirePageRole("CANDIDATE");
  return <section className="page-card learning-page" aria-labelledby="account-heading">
    <h1 id="account-heading">Your account</h1>
    {candidate.isSyntheticFixture ? <p>The operator manages this shared demo account.</p>
      : <AccountErasureForm action={deleteMyAccount} />}
  </section>;
}
