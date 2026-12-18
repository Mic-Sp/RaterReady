import { practiceJudgmentLabel } from "../../lib/practice-controls";
import { SyntheticText } from "../components/demo-badge";
import { EvaluationChecks } from "../components/evaluation-checks";
import { IconBadge, IconHeading } from "../components/icon-badge";
import { StatusBadge } from "../components/status-badge";
import type { PracticeFormState } from "./form-state";

const scorePillars = [
  { key: "evaluationJudgment", title: "Evaluation Judgment", icon: "compare" },
  { key: "rubricApplication", title: "Rubric Application", icon: "rubric" },
  { key: "factualVerification", title: "Factual Verification", icon: "evidence" },
] as const;

/** Render acknowledged practice feedback using only the public result and pinned rubric labels. */
export function PracticeResultDetails({ result, criteria, writtenJustification }: {
  result: NonNullable<PracticeFormState["result"]>;
  criteria: readonly { id: string; label: string }[];
  writtenJustification: string;
}) {
  const { feedback } = result;
  const { rationale } = feedback;
  const prompts: Record<string, string> = {
    "Comparative judgment": "Name your choice and contrast what each reply does, or explain why they tie.",
    "Evidence grounding": "Quote a figure, rule, or observation and identify which reply it supports.",
    "Rubric alignment": `Explain why ${rationale.criterion} matters for this decision.`,
    "Both-Response Coverage": "Explain what each reply does using a specific detail, or identify what both do in common.",
    "Substantive explanation": "Walk another evaluator from a concrete detail to your conclusion in your own words.",
  };
  return <div className="practice-result-details">
    <section aria-labelledby="practice-scores-heading">
      <h3 id="practice-scores-heading">Score Breakdown</h3>
      <ul className="practice-score-grid" role="list">
        {scorePillars.map(({ key, title, icon }) => {
          const { earned, maximum } = result.breakdown[key];
          const full = earned === maximum;
          const titleId = `practice-score-${key}`;
          return <li className="practice-result-panel practice-score-card" key={key}>
            <h4 id={titleId}><IconBadge icon={icon} />{title}</h4>
            <div className="practice-score-meta">
              <StatusBadge tone={full ? "success" : "neutral"}>{earned} / {maximum} points</StatusBadge>
              <span>{full ? "Full credit" : earned > 0 ? "Partial credit" : "No credit"}</span>
            </div>
            <progress className={full ? "practice-score-full" : undefined} aria-labelledby={titleId}
              aria-valuetext={`${earned} of ${maximum} points`} value={earned} max={maximum} />
          </li>;
        })}
      </ul>
      <EvaluationChecks score={result.deterministicScore} maximum={result.deterministicMax} />
    </section>

    <section aria-labelledby="practice-comparison-heading">
      <h3 id="practice-comparison-heading">Judgment Comparison</h3>
      <dl className="practice-judgment-grid">
        <div className="practice-result-panel">
          <dt>Your selection</dt>
          <dd><SyntheticText>{practiceJudgmentLabel(feedback.submittedJudgment, feedback.judgmentAccepted)}</SyntheticText></dd>
        </div>
        <div className="practice-result-panel practice-accepted-answers">
          <dt>Accepted answer(s)</dt>
          <dd><ul>
            {feedback.acceptedJudgments.map((judgment) => <li key={judgment}><SyntheticText>{practiceJudgmentLabel(judgment, true)}</SyntheticText></li>)}
          </ul></dd>
        </div>
      </dl>
      <p className="practice-result-note">Each accepted choice must be supported by a coherent interpretation of the pinned rubric and supplied evidence.</p>
    </section>

    <div className="practice-review-grid">
      <section className="practice-result-panel practice-expert-explanation" aria-labelledby="practice-expert-heading">
        <IconHeading id="practice-expert-heading" as="h3" icon="review">Expert Explanation</IconHeading>
        <p><SyntheticText rebrand disclosedAbove>{feedback.expertExplanation}</SyntheticText></p>
        {feedback.approvedAlternativeUsed && <div className="success-note">
          <h4>Approved Alternative Accepted</h4>
          <p><SyntheticText rebrand disclosedAbove>{feedback.alternativeExplanation}</SyntheticText></p>
        </div>}
        <p className="practice-result-note">{feedback.verificationAligned
          ? "Your source choices matched the evidence for an accepted evaluation."
          : "Your source choices differed from the evidence for the accepted answer used to score your work. Revisit the supplied sources and expert explanation."}</p>
      </section>

      <section className="practice-result-panel" aria-labelledby="practice-criterion-heading">
        <IconHeading id="practice-criterion-heading" as="h3" icon="rubric">Criterion Alignment</IconHeading>
        <ul className="practice-criterion-list" role="list">
          {feedback.rubricCriteria.map(({ id, aligned }) => <li key={id}>
            <IconBadge icon={aligned ? "complete" : "review"} tone={aligned ? "emerald" : "amber"} />
            <div>
              <strong><SyntheticText>{criteria.find((criterion) => criterion.id === id)?.label ?? id}</SyntheticText></strong>
              <span className={aligned ? "practice-criterion-aligned" : undefined}>
                {aligned ? "Aligned with an accepted interpretation" : "Revisit this criterion with the expert explanation"}
              </span>
            </div>
          </li>)}
        </ul>
      </section>
    </div>

    <section className="practice-result-panel" aria-labelledby="practice-justification-heading">
      <h3 id="practice-justification-heading">Your Submitted Justification</h3>
      <blockquote className="candidate-justification"><SyntheticText disclosedAbove>{writtenJustification}</SyntheticText></blockquote>
      <h4>Justification Coaching</h4>
      <StatusBadge tone={rationale.needsRevision ? "neutral" : "success"}>{rationale.needsRevision ? "Needs revision" : "Skill check complete"}</StatusBadge>
      <ul>{rationale.signals.map(signal => <li key={signal.label}><strong>{signal.label}</strong> · {signal.met ? "Recognized" : prompts[signal.label]}</li>)}</ul>
      <p className="practice-result-note wrap-anywhere"><SyntheticText disclosedAbove>{rationale.narrative}</SyntheticText></p>
    </section>
  </div>;
}
