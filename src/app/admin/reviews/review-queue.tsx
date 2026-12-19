import Link from "next/link";
import { DemoBadge, OperatorSyntheticText as SyntheticText } from "../../components/demo-badge";
import { StatusBadge } from "../../components/status-badge";
import { examFormLabels } from "../../../lib/capstone-results";
import { reviewReasonLabels, reviewTimestamp } from "../../../lib/review-presentation";
import type { getReviewConsole } from "../../../server/review/service";

/** Render form-labeled review cases after the server has authorized the owner. */
export function ReviewQueue({ rows, pending, total }: {
  rows: Awaited<ReturnType<typeof getReviewConsole>>["queue"]; pending: boolean; total: number;
}) {
  const headingId = pending ? "pending-heading" : "history-heading";
  return <section id={pending ? "pending-queue" : "review-history"} className="learning-section" aria-labelledby={headingId} tabIndex={-1}>
    <h2 id={headingId}>{pending ? "Pending Review Queue" : "Finalized Review History"}</h2>
    {rows.length > 0 && <p>Showing {rows.length} of {total} {pending ? "pending" : "finalized"} reviews.</p>}
    {pending && <p>Save your independent rubric scores to see more about why a submission needs review.</p>}
    {rows.length === 0 ? <p>{pending ? "No submitted Generalist Qualification Exam attempts are awaiting owner review." : "No reviews have been finalized yet."}</p> :
      <ul className="practice-catalog">{rows.map((row) => <li key={row.reviewCaseId}>
        <h3><SyntheticText>{row.candidateName}</SyntheticText> · {examFormLabels[row.form]} · <DemoBadge /></h3>
        <p>Proctoring signals: {row.sessionVerification === "VERIFIED"
          ? <StatusBadge tone="success">Clear</StatusBadge>
          : <StatusBadge tone="warning">Flagged</StatusBadge>}</p>
        <p>Attempt reference: <SyntheticText>{row.attemptId}</SyntheticText></p>
        <p>Submitted: <time dateTime={row.submittedAt}><SyntheticText>{reviewTimestamp(row.submittedAt)}</SyntheticText></time></p>
        <p>Review reason: <SyntheticText>{reviewReasonLabels[row.reason]}</SyntheticText></p><p>Status: <StatusBadge tone={row.status === "FINALIZED" || row.independentScoresSaved ? "success" : "pending"}>{row.status === "FINALIZED" ? "Finalized" : row.independentScoresSaved ? "Independent scores saved" : "Independent evaluation needed"}</StatusBadge></p>
        {row.finalizedAt && <p>Finalized: <time dateTime={row.finalizedAt}><SyntheticText>{reviewTimestamp(row.finalizedAt)}</SyntheticText></time></p>}
        <Link href={`/admin/reviews/${row.reviewCaseId}`} className="inline-link">{pending ? "Adjudicate" : "View finalized review"} <SyntheticText>{row.attemptId}</SyntheticText></Link>
      </li>)}</ul>}
  </section>;
}
