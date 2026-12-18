import { practiceJudgmentLabel } from "../../lib/practice-controls";
import { SyntheticText } from "../components/demo-badge";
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
  const scoreTone = rationale.needsRevision
    ? "practice-score-summary-revision"
    : result.deterministicScore === result.deterministicMax ? "automated-checks-passed" : "";
  const signals = [...rationale.signals].sort((first, second) => Number(first.met) - Number(second.met));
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
      <div className={`automated-checks practice-score-summary ${scoreTone}`}>
        <p><strong>Tier 1 submission checks passed</strong></p>
        <p>Response format, justification length, and input safety passed validation. Input safety checks that rubric criteria and evidence sources belong to this workspace.</p>
        <p>
          <strong>Structured picks score: {result.deterministicScore} / {result.deterministicMax}</strong>
          {rationale.needsRevision && <> <span className="practice-score-revision-note">Written justification still needs revision to complete this check.</span></>}
        </p>
      </div>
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
      <section className="practice-coaching" aria-labelledby="practice-coaching-heading">
        <div className="practice-coaching-header">
          <h4 id="practice-coaching-heading">Justification Coaching</h4>
          {rationale.needsRevision
            ? <span className="status-badge practice-revision-badge">Needs revision</span>
            : <StatusBadge tone="success">Skill check complete</StatusBadge>}
        </div>
        {rationale.needsRevision && <p className="practice-coaching-callout">
          <SyntheticText disclosedAbove>{rationale.narrative}</SyntheticText>
        </p>}
        <ul className="practice-criterion-list practice-coaching-signals" role="list" aria-label="Justification signals">
          {signals.map(({ label, met }) => <li key={label} data-state={met ? "recognized" : "unmet"}>
            <IconBadge icon={met ? "complete" : "review"} tone={met ? "emerald" : "amber"} />
            <div>
              <strong>{label}</strong>
              {met
                ? <span className="practice-criterion-aligned">Recognized</span>
                : <span className="practice-coaching-action">{prompts[label]}</span>}
            </div>
          </li>)}
        </ul>
        {!rationale.needsRevision && <p className="practice-result-note">
          <SyntheticText disclosedAbove>{rationale.narrative}</SyntheticText>
        </p>}
      </section>
    </section>
  </div>;
}
