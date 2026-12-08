import { skillLabel } from "../../lib/skill-labels";
import { SyntheticText } from "../components/demo-badge";
import Link from "next/link";
import type { FinalizedCapstoneResult } from "../../lib/capstone-results";
import { competencyResultGuidance, examFormLabels } from "../../lib/capstone-results";
import { generalistCompetencyOrder, generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { reviewTimestamp } from "../../lib/review-presentation";
import { CandidateCredentials } from "../components/candidate-credentials";
import { CandidateAppeals } from "../appeals/candidate-appeals";

/** Finalized-only score display: public competency guidance has no secure capstone answers or reviewer/model details. */
export function FinalizedResult({ result, compact = false }: { result: FinalizedCapstoneResult; compact?: boolean }) {
  return <section className="learning-section" aria-labelledby="finalized-result-heading">
    <h2 id="finalized-result-heading">Finalized Generalist Qualification Exam Result · {examFormLabels[result.form]}</h2>
    <p className="success-note" role="status"><strong><SyntheticText>{result.passed ? "Passed" : "Not yet passed"}</SyntheticText> · <SyntheticText>{result.finalScore.toFixed(2)}</SyntheticText> / 100</strong></p>
    <p>The passing standard is 85.00 / 100 after owner review and finalization.</p>
    {result.originalFinalScore != null && <p>Current score includes a resolved appeal adjustment. Original finalized score: <SyntheticText>{result.originalFinalScore.toFixed(2)}</SyntheticText> / 100. Original grading records remain preserved.</p>}
    <dl className="score-breakdown"><dt>Automated checks for judgment, rubric ratings, and source choices</dt><dd><SyntheticText>{result.deterministicScore.toFixed(2)}</SyntheticText> / 95</dd>
      <dt>Written justification score</dt><dd><SyntheticText>{result.writtenScore.toFixed(2)}</SyntheticText> / 5</dd><dt>Finalized total</dt><dd><SyntheticText>{result.finalScore.toFixed(2)}</SyntheticText> / 100</dd></dl>
    <p>Finalized: <time dateTime={result.finalizedAt}><SyntheticText>{reviewTimestamp(result.finalizedAt)}</SyntheticText></time></p>
    {!result.passed && result.retakeAvailableAfter && <p>Retake policy: cooldown ends <time dateTime={result.retakeAvailableAfter}><SyntheticText>{reviewTimestamp(result.retakeAvailableAfter)}</SyntheticText></time>. To unlock Form B, complete one Generalist practice submission after this review. Revise and resubmit any work marked “Needs revision.”</p>}
    {!result.passed && result.form === "B" && <p>You’ve completed both exam forms. Your feedback and practice links remain available.</p>}
    {compact ? <Link href={`/capstone/${result.attemptId}`} className="inline-link">View finalized result and competency guidance</Link> : <>
      <p><SyntheticText>{result.passed ? "You met the Generalist Qualification Exam standard. You can keep practicing any competency area." : "You can build on this attempt. Use the focused practice links below."}</SyntheticText></p>
      <section className="learning-section" aria-labelledby="result-guidance-heading"><h3 id="result-guidance-heading">Competency Practice Guidance</h3>
        <p>These practice suggestions are not item-level Generalist Qualification Exam answer explanations.</p>
        <ul className="curriculum-list">{generalistCompetencyOrder.map((code) => <li key={code}>
          <h3>{skillLabel(code)} · {generalistPracticeCompetencies[code]}</h3><p><SyntheticText>{competencyResultGuidance[code]}</SyntheticText></p>
          <Link href={`/practice?competency=${code}`} className="inline-link">Practice {skillLabel(code)}: {generalistPracticeCompetencies[code]}</Link></li>)}</ul>
      </section>
      <Link href="/capstone" className="inline-link">View exam readiness</Link>
      {result.credential && <CandidateCredentials records={[result.credential]} />}
      <CandidateAppeals attemptId={result.attemptId} appeals={result.appeals ?? []} />
    </>}
  </section>;
}
