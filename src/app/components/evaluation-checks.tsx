import { evaluationJustificationLimit, type EvaluationInputIssue } from "../../lib/evaluation-input";

const reasons: Record<EvaluationInputIssue, string> = {
  format: "Response format. One or more fields did not match the format required by this workspace.",
  length: `Justification length. Keep your written justification to ${evaluationJustificationLimit.toLocaleString("en-US")} characters or fewer.`,
  "sentence-count": "Check the sentence range shown with your written justification.",
  "unsupported-choice": "Input safety. One or more rubric criteria or evidence sources are outside this workspace’s allowed choices.",
  "unexpected-justification": "Input safety. This slot accepts the structured choices only. Written justifications belong in designated slots.",
  "comparison-required": "Comparison required. Select an overall judgment for the two responses.",
  "rubric-required": "Rubric ratings required. Choose a rating for each highlighted criterion.",
  "justification-required": "Written justification required. Add an explanation before submitting this evaluation.",
  "exam-incomplete": "Required responses are missing. Complete the questions marked Incomplete before submitting your exam.",
};

type EvaluationCheck = { issue: EvaluationInputIssue; score?: never; maximum?: never } | { issue?: never; score?: number; maximum?: number };

/** Present known input-check outcomes separately from structured scoring and final grading. */
export function EvaluationChecks({ issue, score, maximum = 95 }: EvaluationCheck) {
  return <div className={`automated-checks automated-checks-${issue ? "stopped" : "passed"}`}>
    <p><strong>{issue ? "Tier 1 checks stopped" : "Tier 1 submission checks passed"}</strong></p>
    {issue ? <p>{reasons[issue]}</p> : <>
      <p>Response format, justification length, and input safety passed validation. Input safety checks that rubric criteria and evidence sources belong to this workspace.</p>
      {score !== undefined && <p><strong>Automated structured score: {score} / {maximum}</strong></p>}
    </>}
  </div>;
}
