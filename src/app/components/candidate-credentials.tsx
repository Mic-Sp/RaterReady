"use client";

import { skillLabel } from "../../lib/skill-labels";
import { SyntheticText } from "./demo-badge";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { linkedInCertificationUrl, type CandidateCredential } from "../../lib/credential-content";
import { reviewTimestamp } from "../../lib/review-presentation";
import { updateCredentialSharingAction } from "../credentials/actions";
import { CredentialDisclosures } from "./credential-disclosures";

const subscribeOrigin = () => () => {};
const browserOrigin = () => window.location.origin;
const serverOrigin = () => "";

/** Absolute share URLs use the current app origin. Clipboard denial leaves the plain link available. */
function ShareLinks({ record }: { record: CandidateCredential }) {
  const origin = useSyncExternalStore(subscribeOrigin, browserOrigin, serverOrigin);
  const [notice, setNotice] = useState("");
  const path = `/verify/${record.credentialCode}`;
  const url = origin + path;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Verification link copied.");
    } catch {
      setNotice(`Copy this verification link: ${url}`);
    }
  }
  return <div>
    <div className="public-entry-links">
      <Link href={path} prefetch={false} className="inline-link">Open public verification page</Link>
      {origin && <><button type="button" className="secondary-button" onClick={copy}>Copy verification link</button>
        <a className="secondary-button button-link" href={linkedInCertificationUrl(record, url)}>Add to LinkedIn</a></>}
    </div>
    <p role="status" className="credential-copy-status">{notice}</p>
  </div>;
}

/** Explicit opt-in/out forms retain the server record; a status live region announces saved consent or focuses validation errors. */
function CredentialSharing({ record, compact }: { record: CandidateCredential; compact: boolean }) {
  const [state, action, pending] = useActionState(updateCredentialSharingAction, { error: null, message: null });
  const status = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state.error) status.current?.focus(); }, [state]);
  return <form action={action} aria-label={`Public verification sharing ${record.credentialCode}`}>
    <input type="hidden" name="credentialCode" value={record.credentialCode} /><input type="hidden" name="enabled" value={String(!record.publicShareEnabled)} />
    <p><strong>Sharing: <SyntheticText>{record.publicShareEnabled ? "Enabled" : "Private — disabled"}</SyntheticText></strong></p>
    <p>Sharing publishes your exam evidence and the public display name you choose. You can withdraw sharing at any time.</p>
    {!record.publicShareEnabled && <div className="form-field">
      <label htmlFor={`public-name-${record.credentialCode}`}>Public display name (optional)</label>
      <input id={`public-name-${record.credentialCode}`} name="displayName" maxLength={64} autoComplete="off"
        aria-describedby={`name-help-${record.credentialCode}`} />
      <p id={`name-help-${record.credentialCode}`}>Use a name or alias without contact details, or leave blank to appear as “RaterReady learner”.</p>
    </div>}
    {record.status !== "ACTIVE" && (compact
      ? <p>Public verification is currently unavailable for this credential.</p>
      : <p>This credential is <SyntheticText>{record.status.toLowerCase()}</SyntheticText>. Public verification stays unavailable while this restriction applies, regardless of your sharing preference.</p>)}
    <div role="status" tabIndex={-1} ref={status}>{state.error ? <p className="form-error"><SyntheticText rebrand>{state.error}</SyntheticText></p> : state.message && <p className="success-note"><SyntheticText rebrand>{state.message}</SyntheticText></p>}</div>
    <button className="secondary-button" type="submit" disabled={pending}><SyntheticText>{pending ? "Saving sharing preference…" : record.publicShareEnabled ? "Disable public verification" : "Enable public verification"}</SyntheticText></button>
  </form>;
}

/** Only server-authorized owned records reach this private preview. Every public code and disclosure is visible before consent. */
export function CandidateCredentials({ records, compact = false }: { records: CandidateCredential[]; compact?: boolean }) {
  if (!records.length) return null;
  return <section className="learning-section" aria-labelledby="earned-credentials-heading"><h2 id="earned-credentials-heading">Your Earned Credentials</h2>
    {records.map((record) => <section className="credential-card" key={record.credentialCode} aria-labelledby={`credential-${record.credentialCode}`}>
      <h3 id={`credential-${record.credentialCode}`}>RaterReady Generalist Credential</h3><CredentialDisclosures disclosedAbove isDemo={record.isDemo} includeCompetencies={!compact} />
      <p>Status: <SyntheticText>{compact ? (record.status === "ACTIVE" ? "Active" : "Currently unavailable") : record.status}</SyntheticText></p><p>Credential code: <SyntheticText>{record.credentialCode}</SyntheticText></p>
      <p>Issued: <time dateTime={record.issuedAt}><SyntheticText>{reviewTimestamp(record.issuedAt)}</SyntheticText></time></p>
      <p>Covered competencies: <SyntheticText>{record.competencies.map(skillLabel).join(" · ")}</SyntheticText></p><p>Blueprint version: {record.blueprintVersion ?? "Not recorded"} · Scoring policy version: {record.scoringPolicyVersion ?? "Not recorded"}</p>
      <p>Public verification is available only while this credential is active and you have enabled sharing.</p>
      {record.publicShareEnabled && record.status === "ACTIVE" && <ShareLinks record={record} />}
      <CredentialSharing record={record} compact={compact} />
    </section>)}
  </section>;
}
