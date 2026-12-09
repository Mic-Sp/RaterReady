import { SyntheticText } from "./demo-badge";
import { StatusBadge } from "./status-badge";

/** Show the pinned public criteria and point weights in the workspace's native Quick Reference drawer. */
export function WorkspaceRubric({ rubric, instructions, writtenNote }: {
  rubric: {
    title: string;
    version: number;
    criteria: readonly { id: string; label: string }[];
    deterministicWeights: { evaluationJudgment: number; rubricApplication: number; factualVerification: number };
    writtenWeight: number;
  };
  instructions: string;
  writtenNote: string;
}) {
  const { evaluationJudgment, rubricApplication, factualVerification } = rubric.deterministicWeights;
  return <details className="reference-panel workspace-rubric-reference">
    <summary>Evaluation Rubric &amp; Scoring Weights</summary>
    <p className="workspace-rubric-title"><strong>{rubric.title}</strong>{" "}<StatusBadge>Version {rubric.version}</StatusBadge></p>
    <p><SyntheticText rebrand disclosedAbove>{instructions}</SyntheticText></p>
    <ul>{rubric.criteria.map(({ id, label }) => <li key={id}><SyntheticText disclosedAbove>{label}</SyntheticText></li>)}</ul>
    <p className="workspace-rubric-weights">
      <span><strong>Evaluation Judgment:</strong> {evaluationJudgment} points</span>
      <span><strong>Rubric Application:</strong> {rubricApplication} points</span>
      <span><strong>Factual Verification:</strong> {factualVerification} points</span>
    </p>
    <p><strong>Written Justification:</strong> {rubric.writtenWeight} points. {writtenNote}</p>
  </details>;
}
