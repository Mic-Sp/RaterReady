import { skillLabel } from "../../../lib/skill-labels";
import { notFound } from "next/navigation";
import { generalistPracticeCompetencies } from "../../../lib/generalist-competencies";
import { LearnMore } from "./learn-more";
import { authAppOrigin } from "../../../server/auth/email-delivery";
import { headers } from "next/headers";
import { admitVerification } from "../../../server/credentials/verification-budget";
import { SyntheticText } from "../../components/demo-badge";
import type { Metadata } from "next";
import { prisma } from "../../../lib/prisma";
import { getPublicCredential } from "../../../server/credentials/service";
import { RaterReadyMark } from "@/components/raterreadymark";
import { credentialDisclosure } from "../../../lib/credential-content";
import { VerificationCode } from "./verification-code";
import { StatusBadge } from "../../components/status-badge";

const publicOrigin = authAppOrigin();
export const metadata: Metadata = { metadataBase: publicOrigin ? new URL(publicOrigin) : undefined, title: "Credential Verification | RaterReady", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Public, uncached evidence-only verification. All unavailable cases render this same
 * generic 404 state with no reflected code or private identity, preventing existence enumeration.
 * Consent/lifecycle changes are checked on every request; there are no authenticated-name fallbacks.
 */
export default async function CredentialVerificationPage({ params }: { params: Promise<{ credentialCode: string }> }) {
  const { credentialCode } = await params;
  const credential = admitVerification(await headers()) ? await getPublicCredential(prisma, credentialCode) : null;
  if (!credential) notFound();
  const issueDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(credential.issuedAt));

  return <article className="verification-page" aria-labelledby="verification-heading">
    <header className="verification-certificate">
      <div className="certificate-masthead">
        <div className="certificate-brand"><RaterReadyMark /> RaterReady</div>
        <p className="certificate-status"><span aria-hidden="true">✓</span> Verified · Active</p>
      </div>
      <div className="certificate-recipient">
        <p className="eyebrow">Verified Credential</p>
        <h1 id="verification-heading">{credential.displayName ?? "RaterReady Learner"}</h1>
        <p className="certificate-title">RaterReady Generalist Credential</p>
      </div>
      <div className="certificate-facts">
        <div>
          <p className="certificate-label">Issued</p>
          <time dateTime={credential.issuedAt}>{issueDate}</time>
        </div>
        <VerificationCode code={credential.credentialCode} />
      </div>
    </header>

    <div className="certificate-details">
      <section className="certificate-panel" aria-labelledby="competencies-heading">
        <h2 id="competencies-heading">Verified Competencies</h2>
        <ul className="certificate-competencies" role="list">
          {credential.competencies.map((code) => <li key={code}>
            <strong>{skillLabel(code)}</strong><span>{generalistPracticeCompetencies[code]}</span>
          </li>)}
        </ul>
      </section>
      <section className="certificate-panel" aria-labelledby="provenance-heading">
        <h2 id="provenance-heading">Verification &amp; Provenance</h2>
        <p>Owner-reviewed and finalized passing result on RaterReady’s Generalist Qualification Exam.</p>
        {credential.proctoringSignalsClear && <>
          <StatusBadge tone="success">Proctoring Signals Clear</StatusBadge>
          <p className="field-hint">Browser-reported signals only; does not guarantee absence of external aids.</p>
        </>}
        <dl className="certificate-metadata">
          <div><dt>Track</dt><dd>RaterReady Generalist</dd></div>
          <div><dt>Blueprint version</dt><dd>{credential.blueprintVersion}</dd></div>
          <div><dt>Scoring policy version</dt><dd>{credential.scoringPolicyVersion}</dd></div>
          {/* The immutable issuance receipt binds this public reference to the exam evidence. */}
          <div><dt>Immutable issuance receipt reference</dt><dd><code>{credential.credentialCode}</code></dd></div>
        </dl>
      </section>
    </div>

    <LearnMore />
    <aside className="certificate-scope" aria-labelledby="scope-heading">
      <h2 id="scope-heading">Credential Scope</h2>
      {credential.isDemo && <p><SyntheticText>{credentialDisclosure.label}</SyntheticText></p>}
      <p>{credentialDisclosure.competencies}</p>
      <p>{credentialDisclosure.evidence}</p>
    </aside>
  </article>;
}
