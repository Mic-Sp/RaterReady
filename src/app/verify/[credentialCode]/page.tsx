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
import { CredentialDisclosures } from "../../components/credential-disclosures";
import { reviewTimestamp } from "../../../lib/review-presentation";

const publicOrigin = authAppOrigin();
export const metadata: Metadata = { metadataBase: publicOrigin ? new URL(publicOrigin) : undefined, title: "Credential verification | RaterReady", robots: { index: false, follow: false } };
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
  return <article className="page-card learning-page verification-certificate certificate-available" aria-labelledby="verification-heading">
    <p className="eyebrow">RaterReady · Public verification</p><h1 id="verification-heading">RaterReady Generalist credential</h1>
    <CredentialDisclosures isDemo={credential.isDemo} />
    <section className="learning-section" aria-labelledby="verified-evidence-heading"><h2 id="verified-evidence-heading">Verified Generalist Qualification Exam evidence</h2>
      <p className="success-note">Verified · Active</p>
      <p>The owner reviewed and finalized a passing result on RaterReady’s internal competency assessment.</p>
      {/* Only the consent-filtered public DTO enters these metadata rows; no identity, score or review fallback is introduced. */}
      <dl className="certificate-metadata">
        <div><dt>Candidate</dt><dd>{credential.displayName ?? "RaterReady learner"}</dd></div>
        <div><dt>Credential code</dt><dd><SyntheticText>{credential.credentialCode}</SyntheticText></dd></div>
        <div><dt>Track</dt><dd>RaterReady Generalist</dd></div>
        <div><dt>Covered competencies</dt><dd><ul>{credential.competencies.map((code) => <li key={code}>{code} · {generalistPracticeCompetencies[code]}</li>)}</ul></dd></div>
        <div><dt>Blueprint version</dt><dd>{credential.blueprintVersion}</dd></div>
        <div><dt>Scoring policy version</dt><dd>{credential.scoringPolicyVersion}</dd></div>
        <div><dt>Issued</dt><dd><time dateTime={credential.issuedAt}><SyntheticText>{reviewTimestamp(credential.issuedAt)}</SyntheticText></time></dd></div>
      </dl>
    </section>
    <LearnMore />
  </article>;
}
