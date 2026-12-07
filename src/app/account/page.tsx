import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "../../lib/prisma";
import { examFormLabels, examReadinessLabels } from "../../lib/capstone-results";
import { optionalPageIdentity } from "../../server/auth/page-access";
import { googleCredentials } from "../../server/auth/google";
import { getCapstoneReadiness } from "../../server/capstone/service";
import { listCandidateCredentials } from "../../server/credentials/service";
import { AccountErasureForm } from "../components/account-erasure-form";
import { DemoBadge, SyntheticText } from "../components/demo-badge";
import { GoogleControl } from "../login/google-control";
import { deleteMyAccount } from "./actions";
import { DisplayNameForm, OtherSessionsForm, PasswordSettingsForm } from "./settings-forms";

export const metadata: Metadata = { title: "Your account settings | RaterReady" };

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const placementLabels = { FOUNDATIONS: "Foundations", INTERMEDIATE: "Intermediate", ADVANCED: "Advanced" };
const credentialLabels = { ACTIVE: "Active", SUSPENDED: "Suspended", REVOKED: "Revoked" };

/** Render only the authenticated user's details and keep live learner actions off managed accounts. */
export default async function AccountPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await optionalPageIdentity();
  if (!user) redirect("/login");
  const candidate = user.role === "CANDIDATE";
  const editable = candidate && !user.isSyntheticFixture;
  const [account, readiness, credentials, { notice }] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id, sessionVersion: user.sessionVersion, deletedAt: null },
      select: { email: true, createdAt: true, passwordHash: true, googleSubject: true } }),
    candidate ? getCapstoneReadiness(prisma, user.id) : null,
    candidate ? listCandidateCredentials(prisma) : [],
    searchParams,
  ]);
  const hasPassword = account.passwordHash !== null;
  const hasGoogle = account.googleSubject !== null;
  const role = candidate ? "Candidate" : user.accountCode === "admin-michael" ? "Owner" : "Reviewer";
  const placement = readiness?.practice.placement;

  return <article className="page-card learning-page account-settings" aria-labelledby="account-heading">
    <h1 id="account-heading">Your account</h1>
    {editable && notice === "google-link-failed" && <p role="alert" className="form-error">Google could not be connected. Use the verified Google email matching your RaterReady account.</p>}
    {editable && notice === "google-linked" && hasGoogle && <p role="status" className="success-note">Google sign-in is connected.</p>}
    <section className="account-settings-card" aria-labelledby="account-profile-heading">
      <h2 id="account-profile-heading">Profile and overview</h2>
      <dl className="account-settings-details">
        <div><dt>Display name</dt><dd><SyntheticText>{user.name}</SyntheticText></dd></div>
        <div><dt>Email address</dt><dd>{account.email ?? "No email on file"}</dd></div>
        <div><dt>Account access</dt><dd className="account-settings-badges">
          {role === "Owner" && <span className="role-badge">Reviewer</span>}
          <span className="role-badge">{role}</span>
          {user.isSyntheticFixture ? <DemoBadge /> : <span className="role-badge">Closed Alpha</span>}
        </dd></div>
        <div><dt>Member since</dt><dd><time dateTime={account.createdAt.toISOString()}>{dateFormat.format(account.createdAt)}</time></dd></div>
        {candidate && <div><dt>Diagnostic placement</dt><dd>{placement ? placementLabels[placement] : "No placement recorded"}</dd></div>}
      </dl>
      {editable ? <DisplayNameForm name={user.name} /> : <p>The operator manages this shared demo account.</p>}
    </section>
    <section className="account-settings-card" aria-labelledby="account-security-heading">
      <h2 id="account-security-heading">Security and sign-in methods</h2>
      {editable && notice === "password-saved" && <p role="status" className="success-note">Password saved. Other sessions were signed out.</p>}
      {editable && notice === "sessions-revoked" && <p role="status" className="success-note">Other sessions were signed out.</p>}
      <dl className="account-settings-details">
        <div><dt>Google</dt><dd>{hasGoogle ? <span className="role-badge">Connected</span> : "Not connected"}</dd></div>
        <div><dt>Password</dt><dd>{hasPassword ? "Password sign-in enabled" : "No password set"}</dd></div>
      </dl>
      {editable && !hasGoogle && (googleCredentials() ? <GoogleControl connect /> : <p>Google linking is currently unavailable.</p>)}
      {editable && (hasPassword || hasGoogle) && <PasswordSettingsForm hasPassword={hasPassword} />}
      {editable && <OtherSessionsForm />}
    </section>
    {readiness && <section className="account-settings-card" aria-labelledby="account-training-heading">
      <h2 id="account-training-heading">Training and credentials</h2>
      <p><strong>{readiness.practice.practiced} of {readiness.practice.total} scenarios practiced</strong></p>
      {credentials.length > 0 ? <ul className="account-credentials">
        {credentials.map(credential => <li key={credential.credentialCode}>
          {credential.isDemo && <DemoBadge />} <Link className="inline-link" href={`/capstone/${credential.attemptId}`}>Generalist Qualification Exam credential</Link>
          {" · "}{credentialLabels[credential.status]} · Issued <time dateTime={credential.issuedAt}>{dateFormat.format(new Date(credential.issuedAt))}</time>
        </li>)}
      </ul> : <p>Exam status · {examFormLabels[readiness.form]} · <strong>{examReadinessLabels[readiness.kind]}</strong></p>}
      <Link className="inline-link" href="/capstone">View exam readiness</Link>
    </section>}
    {editable && <section className="account-settings-card account-danger-zone" aria-labelledby="account-danger-heading">
      <h2 id="account-danger-heading">Danger zone</h2>
      <AccountErasureForm action={deleteMyAccount} />
    </section>}
  </article>;
}
