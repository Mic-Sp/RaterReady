import { skillLabel } from "../../lib/skill-labels";
import { ReviewQueue } from "./reviews/review-queue";
import { IconHeading } from "../components/icon-badge";
import { OperatorSyntheticText as SyntheticText } from "../components/demo-badge";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import Link from "next/link";
import { prisma } from "../../lib/prisma";
import { getReviewConsole } from "../../server/review/service";
import { reviewTimestamp } from "../../lib/review-presentation";
import { listAdminCredentials } from "../../server/credentials/service";
import { CredentialLifecycleControls } from "./credential-controls";
import { CredentialDisclosures } from "../components/credential-disclosures";
import { listAdminAppeals } from "../../server/appeals/service";
import { listAdminOpportunities } from "../../server/opportunities/service";
import { OpportunityCuration } from "./opportunity-curation";
import { StatusBadge } from "../components/status-badge";
import { gradingStatus, GradingOperations, GradingStatusBadge } from "./grading-operations";
import { displayJudgeModel, readGradingTelemetry } from "../../server/ai/grading-telemetry";
import { writtenGradingPosture } from "../../server/ai/judges";

export const metadata: Metadata = { title: "Admin Reviewer Console | RaterReady" };

/** Owner/admin-only Server Component; authorize independently of middleware before rendering. */
export default async function AdminConsolePage() {
  await requirePageRole("ADMIN_REVIEWER");
  const view = await getReviewConsole(prisma);
  const [credentials, appeals, opportunities, telemetry] = await Promise.all([
    listAdminCredentials(prisma), listAdminAppeals(prisma), listAdminOpportunities(prisma), readGradingTelemetry(prisma),
  ]);
  const m = view.metrics;
  const judges = writtenGradingPosture().map((judge) => ({ ...judge, model: displayJudgeModel(judge.model) ?? "Unavailable" }));
  const status = gradingStatus(judges);
  return <article className="page-card learning-page reviewer-layout" aria-labelledby="console-heading">
    <IconHeading id="console-heading" icon="review" tone="slate">Admin Reviewer Console</IconHeading>
    <section className="operator-attention" aria-labelledby="operator-attention-heading">
      <h2 id="operator-attention-heading">Needs Attention</h2>
      <ul role="list">
        <li><Link href="/admin/reviews" className="inline-link">{m.pendingDepth} {m.pendingDepth === 1 ? "review" : "reviews"} waiting</Link></li>
        <li><span>Grading status{status === "Healthy" ? " · Live" : ""} </span><GradingStatusBadge status={status} /></li>
        <li><a href="#grading-appeals" className="inline-link">{appeals.openCount} open {appeals.openCount === 1 ? "appeal" : "appeals"}</a></li>
      </ul>
    </section>
    <nav className="operator-jumps" aria-label="Console sections">
      <ul role="list">
        <li><a href="#pending-queue">Pending queue</a></li>
        <li><a href="#grading-status">Grading status</a></li>
        <li><a href="#credentials">Credentials</a></li>
        <li><a href="#opportunity-curation">Opportunity curation</a></li>
      </ul>
    </nav>
    <ReviewQueue pending rows={view.queue} total={m.pendingDepth} />
    <GradingOperations metrics={m} judges={judges} telemetry={telemetry} />
    <section id="grading-appeals" className="learning-section" aria-labelledby="admin-appeals-heading" tabIndex={-1}><h2 id="admin-appeals-heading">Grading Appeals</h2>
      {([{ title: "Pending Appeals", rows: appeals.pending }, { title: "Resolved Appeal History", rows: appeals.resolved }]).map(({ title, rows }) => <section key={title} aria-label={title}>
        <h3><SyntheticText rebrand>{title}</SyntheticText></h3><StatusBadge tone={title === "Pending Appeals" ? "pending" : "neutral"}>{rows.length} {title === "Pending Appeals" ? "pending appeals shown" : "resolved appeals shown"}</StatusBadge>{!rows.length ? <p>No <SyntheticText rebrand>{title.toLowerCase()}</SyntheticText>.</p> : <ul className="practice-catalog">{rows.map((a) => <li key={a.reference}>
          <p><SyntheticText>{a.candidateName}</SyntheticText> · Attempt <SyntheticText>{a.attemptId}</SyntheticText></p><p>Status: <StatusBadge tone={a.status === "OPEN" ? "pending" : "success"}>{a.status}</StatusBadge><SyntheticText>{a.disposition && ` · ${a.disposition}`}</SyntheticText></p>
          <p>Submitted: <SyntheticText>{reviewTimestamp(a.submittedAt)}</SyntheticText></p><Link href={`/admin/appeals/${a.reference}`} className="inline-link">Inspect appeal <SyntheticText>{a.reference}</SyntheticText></Link>
        </li>)}</ul>}
      </section>)}
    </section>
    <section id="credentials" className="learning-section" aria-labelledby="credential-inventory-heading" tabIndex={-1}><h2 id="credential-inventory-heading">Issued Credentials</h2>
      <p>Showing the latest {credentials.length} issued credentials (up to 100). Sharing preferences are retained during suspension or revocation. Reinstatement restores public visibility only if the candidate still consents.</p>
      {!credentials.length ? <p>No credentials have been issued yet.</p> : <ul className="practice-catalog">{credentials.map((record) => <li key={record.credentialCode}>
        <h3><SyntheticText>{record.candidateName}</SyntheticText> · RaterReady Generalist Credential</h3><CredentialDisclosures isDemo={record.isDemo} />
        <p>Credential code: <SyntheticText>{record.credentialCode}</SyntheticText></p><p>Attempt reference: <SyntheticText>{record.attemptId}</SyntheticText></p>
        <p>Status: <SyntheticText>{record.status}</SyntheticText> · Sharing: <SyntheticText>{record.publicShareEnabled ? "Enabled" : "Disabled"}</SyntheticText></p>
        <p>Issued: <time dateTime={record.issuedAt}><SyntheticText>{reviewTimestamp(record.issuedAt)}</SyntheticText></time></p>
        <p>Covered competencies: <SyntheticText>{record.competencies.map(skillLabel).join(" · ")}</SyntheticText></p><p>Blueprint version: {record.blueprintVersion ?? "Not recorded"} · Scoring policy version: {record.scoringPolicyVersion ?? "Not recorded"}</p>
        <CredentialLifecycleControls credentialCode={record.credentialCode} currentStatus={record.status} />
      </li>)}</ul>}
    </section>
    <OpportunityCuration listings={opportunities} />
    <ReviewQueue pending={false} rows={view.history} total={m.finalizedCount} />
  </article>;
}
