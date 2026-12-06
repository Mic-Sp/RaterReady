"use client";

import { LevelContinuationAction } from "../components/level-continuation";
import { CompetencyTag, IconHeading, competencyIcon } from "../components/icon-badge";

import { ResearchDrawer } from "../components/research-drawer";
import { DemoBadge, SyntheticText } from "../components/demo-badge";
import { EvaluationChecks } from "../components/evaluation-checks";
import { evaluationControlCaptions } from "../../lib/assessment-presentation";
import { evaluationJustificationLimit } from "../../lib/evaluation-input";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { loadPracticeWorkspace } from "../../server/practice/workspace";
import { practiceJudgmentLabel, practiceJudgments } from "../../lib/practice-controls";
import { EvaluationReference } from "../components/evaluation-reference";
import { updatePractice, updateTechnicalPreview } from "./actions";
import { TechnicalPreviewNotice } from "../components/technical-preview-notice";
import { ResponseComparison } from "../components/response-comparison";
import { EvaluationMaterials } from "../components/evaluation-materials";
import { WorkspaceSection } from "../components/workspace-section";
import { VerificationEvidence } from "../components/verification-evidence";
import type { PracticeFormState } from "./form-state";
import { WorkspaceBar } from "../components/workspace-bar";
import { focusEvaluationFeedback, preserveChoicePointerFocus } from "../components/workspace-focus";
import { StatusBadge } from "../components/status-badge";
import { catalogHeading } from "../../lib/catalog-presentation";
import { syntheticBody } from "../../lib/synthetic-presentation";
import { learningLevels, practiceLessonSlots } from "../../lib/learning-content";
import { TechnicalReference } from "../technical-preview/technical-reference";

type WorkspaceData = Awaited<ReturnType<typeof loadPracticeWorkspace>>;

/** Format only a server-confirmed ISO timestamp, in an explicit timezone; never report a client save time. */
function serverTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "long", timeZone: "UTC" }).format(new Date(value));
}

/** Reveal the in-page learning reference and hand keyboard focus to its native disclosure. */
function openLearningReference() {
  const reference = document.getElementById("workspace-learning-reference") as HTMLDetailsElement | null;
  const quickReference = reference?.closest<HTMLDetailsElement>(".workspace-quick-reference");
  if (!reference || !quickReference) return;
  quickReference.open = true;
  reference.open = true;
  reference.querySelector("summary")?.focus();
}

/**
 * Accessible A/B workspace: identical DOM reading order at every width, named response
 * regions, grouped native controls, and a polite state region. Only the safe DTO enters this client.
 */
export function PracticeWorkspace({ scenario, draft, result: savedResult, continuation, nextTechnicalId }:
  WorkspaceData & Pick<PracticeFormState, "continuation" | "nextTechnicalId">) {
  const technical = scenario.track === "TECHNICAL_PREVIEW";
  const headingTitle = (syntheticBody(scenario.title) ?? scenario.title).trim() || "Practice scenario";
  const competencyCodes = scenario.competencies.map(({ code }) => code);
  const catalogPath = technical ? "/technical-preview" : "/practice";
  const controls = scenario.rubric.practice!;
  const initial: PracticeFormState = {
    sequence: 0, revision: draft?.revision ?? 0, savedAt: draft?.savedAt ?? null, submittedAt: draft?.submittedAt ?? null,
    message: draft?.submittedAt ? "Your submitted practice results are loaded. Start a new attempt when you are ready." : draft ? "Your server-saved draft is loaded." : "No saved draft yet.",
    values: { judgment: draft?.judgment, rubricSelections: draft?.rubricSelections ?? {}, verifiedSourceIds: draft?.verifiedSourceIds ?? [], writtenJustification: draft?.writtenJustification ?? "" },
    result: savedResult, continuation, nextTechnicalId,
  };
  const [state, action, pending] = useActionState(technical ? updateTechnicalPreview : updatePractice, initial);
  const [values, setValues] = useState<Omit<PracticeFormState["values"], "rubricSelections"> & { rubricSelections: Record<string, string> }>(state.values);
  const [savedValues, setSavedValues] = useState(initial.values);
  const [handledSequence, setHandledSequence] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const feedbackHeading = useRef<HTMLHeadingElement>(null);
  if (state.sequence !== handledSequence) {
    setHandledSequence(state.sequence);
    if (!state.error && (state.intent === "save" || state.intent === "reset")) setSavedValues(state.values);
    // Save acknowledgments reflect the posted snapshot. Keep edits made while that save was in flight.
    if (!state.error && state.intent === "reset") setValues(state.values);
  }
  const dirty = values.judgment !== savedValues.judgment || values.writtenJustification !== savedValues.writtenJustification
    || controls.criteria.some(({ id }) => values.rubricSelections[id] !== savedValues.rubricSelections[id])
    || values.verifiedSourceIds.length !== savedValues.verifiedSourceIds.length
    || values.verifiedSourceIds.some((id) => !savedValues.verifiedSourceIds.includes(id));
  const locking = pending && submitting;
  // A trusted submission acknowledgment replaces the editable form. Only a successful explicit reset reopens it.
  const showResults = state.submittedAt !== null;
  const result = state.result;
  const next = state.continuation;
  const practiceLevel = next?.kind === "practice" ? learningLevels.find(({ code }) => code === next.level)?.title : undefined;

  useEffect(() => {
    if (state.sequence === 0) return;
    if (state.error) focusEvaluationFeedback(status.current);
    else if (showResults) focusEvaluationFeedback(feedbackHeading.current);
    else if (state.intent === "reset") focusEvaluationFeedback(document.querySelector<HTMLInputElement>('input[name="judgment"]'));
  }, [state.sequence, state.error, state.intent, showResults]);

  return <article className="page-card learning-page practice-workspace" aria-labelledby="workspace-heading"
    onMouseDown={preserveChoicePointerFocus} onClickCapture={preserveChoicePointerFocus}>
    <header className="workspace-page-header">
      <div className="workspace-page-meta"><DemoBadge /><p className="eyebrow">Unlimited, untimed practice</p></div>
      <IconHeading id="workspace-heading" icon={competencyIcon(competencyCodes)}><SyntheticText rebrand>{headingTitle}</SyntheticText></IconHeading>
      {technical ? <TechnicalPreviewNotice /> : <p className="page-intro"><SyntheticText rebrand>{scenario.competencyDisclosure}</SyntheticText></p>}
    </header>
    <WorkspaceBar title={catalogHeading(scenario.title)} metadata={<CompetencyTag codes={competencyCodes}>{competencyCodes.join(" · ")} · Untimed</CompetencyTag>}
      status={<StatusBadge tone={state.savedAt && !dirty && !pending && !state.error ? "success" : "neutral"}>{pending ? "Saving to server…" : showResults ? "Results locked" : state.error ? "Save needs attention" : dirty ? "Unsaved changes" : state.savedAt ? "Draft saved to server" : "No draft saved"}</StatusBadge>}
      reference={<><p>Read the supplied evidence before judging either response.</p>
        {technical ? <TechnicalReference id="workspace-learning-reference" competencies={scenario.competencies} />
          : <EvaluationReference includeRubricGuide id="workspace-learning-reference" />}</>} />
    {/* Source-first DOM order applies at every breakpoint: task, evidence/notes, pinned rubric, outputs, then evaluation controls. */}
    <WorkspaceSection headingId="task-heading" title="Task prompt" kind="task"><p className="whitespace-pre-line"><SyntheticText rebrand>{scenario.prompt}</SyntheticText></p></WorkspaceSection>
    <EvaluationMaterials id="practice-materials" reference={<>
      <WorkspaceSection headingId="evidence-heading" title="Supplied verification evidence" kind="evidence">
        <VerificationEvidence sources={scenario.evidence} />
        <ResearchDrawer />
      </WorkspaceSection>
      <WorkspaceSection headingId="rubric-heading" title="Pinned evaluation rubric" kind="rubric">
        <p><strong>{scenario.rubric.title}</strong>{" "}<StatusBadge>Version {scenario.rubric.version}</StatusBadge></p>
        <p><SyntheticText rebrand>{controls.description}</SyntheticText></p><p>Evaluation judgment: 40 points · rubric application: 30 points · factual verification: 25 points.</p>
        <p>Written justifications are retained for practice review. The written five-point component and final score remain unassigned; practice never issues credentials.</p>
        <ul>{controls.criteria.map((criterion) => <li key={criterion.id}><SyntheticText>{criterion.label}</SyntheticText></li>)}</ul>
      </WorkspaceSection>
    </>}>
      <ResponseComparison responseA={scenario.responseA} responseB={scenario.responseB} technical={technical} />
    </EvaluationMaterials>
      <div ref={status} className="practice-status" role="status" aria-live="polite" aria-atomic="true" tabIndex={-1}>
        <p className={state.error ? "form-error" : ""}><SyntheticText rebrand>{pending ? "Saving your request on the server…" : state.error ?? (dirty && state.intent !== "save" ? "Unsaved changes. Save a draft or submit when ready." : state.message)}</SyntheticText></p>
        {!pending && !state.error && dirty && state.intent === "save" && <p>Current edits are not saved yet.</p>}
        {state.savedAt && <p>Last server-confirmed save: <time dateTime={state.savedAt}><SyntheticText>{serverTime(state.savedAt)}</SyntheticText></time> · revision {state.revision}</p>}
        {state.submittedAt && <p>Last submitted: <time dateTime={state.submittedAt}><SyntheticText>{serverTime(state.submittedAt)}</SyntheticText></time></p>}
        {!pending && state.inputIssue && <EvaluationChecks issue={state.inputIssue} />}
      </div>
    {!showResults && <section className="learning-section" aria-labelledby="evaluation-heading"><h2 id="evaluation-heading">Your independent evaluation</h2>
      <form action={action} noValidate className="practice-evaluation-form" aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const snapshot = new FormData(event.currentTarget, submitter);
        setSubmitting(submitter instanceof HTMLButtonElement && submitter.value === "submit");
        // Dispatch the snapshot directly so React's form-action reset cannot clear an open draft.
        startTransition(() => action(snapshot));
      }}>
        <input type="hidden" name="scenarioId" value={scenario.id} /><input type="hidden" name="scenarioVersion" value={scenario.version} />
        <input type="hidden" name="rubricVersion" value={scenario.rubric.version} /><input type="hidden" name="revision" value={state.revision} />
        <fieldset disabled={locking} aria-describedby={`practice-comparison-caption${state.fieldErrors?.judgment ? " judgment-error" : ""}`}><legend>Comparative judgment</legend>
          {practiceJudgments.map((item) => <label className="radio-choice" key={item.id}><input type="radio" name="judgment" value={item.id} checked={values.judgment === item.id}
            onChange={() => setValues((current) => ({ ...current, judgment: item.id }))} /><span><SyntheticText>{item.label}</SyntheticText></span></label>)}
          <p id="practice-comparison-caption" className="field-hint control-caption">{evaluationControlCaptions.comparison}</p>
          {state.fieldErrors?.judgment && <p id="judgment-error" className="field-error"><SyntheticText>{state.fieldErrors.judgment}</SyntheticText></p>}
        </fieldset>
        <div className="evaluation-rubric-ratings" role="group" aria-label="Rubric ratings" aria-describedby="practice-rubric-caption">
          {controls.criteria.map((criterion) => <fieldset disabled={locking} key={criterion.id} aria-describedby={state.fieldErrors?.[`rating:${criterion.id}`] ? `${criterion.id}-error` : undefined}><legend><SyntheticText>{criterion.label}</SyntheticText></legend>
          {criterion.options.map((option) => <label key={option.id} className="radio-choice"><input type="radio" name={`rating:${criterion.id}`} value={option.id} checked={values.rubricSelections[criterion.id] === option.id}
            onChange={() => setValues((current) => ({ ...current, rubricSelections: { ...current.rubricSelections, [criterion.id]: option.id } }))} /><span><SyntheticText>{option.label}</SyntheticText></span></label>)}
          {state.fieldErrors?.[`rating:${criterion.id}`] && <p id={`${criterion.id}-error`} className="field-error"><SyntheticText>{state.fieldErrors[`rating:${criterion.id}`]}</SyntheticText></p>}
          </fieldset>)}
          <p id="practice-rubric-caption" className="field-hint control-caption">{evaluationControlCaptions.rubric}</p>
        </div>
        <fieldset disabled={locking}><legend>Factual verification sources</legend><p><SyntheticText rebrand>{controls.verificationInstruction}</SyntheticText></p>
          {scenario.evidence.map((source) => <label className="radio-choice" key={source.id}><input type="checkbox" name="verifiedSourceIds" value={source.id} checked={values.verifiedSourceIds.includes(source.id)}
            onChange={({ target: { checked } }) => setValues((current) => ({ ...current, verifiedSourceIds: checked
              ? [...current.verifiedSourceIds, source.id] : current.verifiedSourceIds.filter((id) => id !== source.id) }))} /><span>Use source: {source.title}</span></label>)}
        </fieldset>
        <div className="form-field"><label htmlFor="written-justification">Written justification</label><p className="field-hint" id="justification-hint">Connect your judgment to the pinned rubric and supplied evidence. Use only synthetic task information. This prose is retained for review, not automatically graded.</p>
          <textarea id="written-justification" name="writtenJustification" rows={6} maxLength={evaluationJustificationLimit} value={values.writtenJustification} readOnly={locking}
            onChange={({ target: { value } }) => setValues((current) => ({ ...current, writtenJustification: value }))}
            aria-invalid={Boolean(state.fieldErrors?.writtenJustification)} aria-describedby={`justification-hint${state.fieldErrors?.writtenJustification ? " justification-error" : ""}`} />
          {state.fieldErrors?.writtenJustification && <p id="justification-error" className="field-error"><SyntheticText>{state.fieldErrors.writtenJustification}</SyntheticText></p>}
        </div>
        <div className="practice-buttons">
          <div className="evaluation-action"><button type="submit" className="secondary-button" name="intent" value="save" aria-disabled={pending} aria-describedby="practice-save-caption">Save draft</button>
            <p id="practice-save-caption" className="field-hint control-caption">Keep your work to finish later.</p></div>
          <div className="evaluation-action"><button type="submit" className="primary-button" name="intent" value="submit" aria-disabled={pending} aria-describedby="practice-submit-caption">Submit practice evaluation</button>
            <p id="practice-submit-caption" className="field-hint control-caption">Lock this attempt and see practice feedback.</p></div>
        </div>
      </form>
      <PracticeScratchpad />
    </section>}
    {showResults && <section className="learning-section feedback-card" aria-labelledby="practice-feedback-heading">
      <h2 id="practice-feedback-heading" ref={feedbackHeading} tabIndex={-1}>Results &amp; Feedback</h2>
      <p>Your submitted evaluation is locked. Start a new attempt for a clean set of inputs and unlimited practice.</p>
      {result && <>
      <p><strong>Your selection: <SyntheticText>{practiceJudgmentLabel(result.feedback.submittedJudgment, result.feedback.judgmentAccepted)}</SyntheticText></strong></p>
      <p><strong>Accepted answer(s): <SyntheticText>{result.feedback.acceptedJudgments.map((judgment) => practiceJudgmentLabel(judgment, true)).join("; ")}</SyntheticText></strong></p>
      <p>Each accepted choice must be supported by a coherent interpretation of the pinned rubric and supplied evidence.</p>
      <EvaluationChecks score={result.deterministicScore} maximum={result.deterministicMax} />
      <p>{result.feedback.verificationAligned
          ? "Your source choices matched the evidence for an accepted evaluation."
          : "Your source choices differed from the evidence for the accepted answer used to score your work. Revisit the supplied sources and expert explanation below."}</p>
      <dl className="score-breakdown"><dt>Evaluation judgment</dt><dd>{result.breakdown.evaluationJudgment.earned} / 40</dd><dt>Rubric application</dt><dd>{result.breakdown.rubricApplication.earned} / 30</dd><dt>Factual verification</dt><dd>{result.breakdown.factualVerification.earned} / 25</dd></dl>
      {result.feedback.approvedAlternativeUsed && <div className="success-note"><h3>Approved alternative accepted</h3><p><SyntheticText rebrand>{result.feedback.alternativeExplanation}</SyntheticText></p></div>}
      <h3>Expert explanation</h3><p><SyntheticText rebrand>{result.feedback.expertExplanation}</SyntheticText></p>
      <h3>Your submitted justification</h3><blockquote className="candidate-justification"><SyntheticText>{state.values.writtenJustification}</SyntheticText></blockquote>
      <ul>{result.feedback.rubricCriteria.map((criterion) => <li key={criterion.id}><SyntheticText>{controls.criteria.find((item) => item.id === criterion.id)?.label ?? criterion.id}</SyntheticText>: <SyntheticText>{criterion.aligned ? "Aligned with an accepted interpretation" : "Revisit this criterion with the expert explanation"}</SyntheticText></li>)}</ul>
      <p><SyntheticText rebrand>{result.feedback.reviewGuidance}</SyntheticText></p><p>Your written justification is retained. No final score, passing decision or credential is issued. Practice completion does not establish Generalist Qualification Exam readiness.</p>
      {technical ? <button type="button" className="text-button" onClick={openLearningReference}>Review {scenario.competencies[0].code} · {scenario.competencies[0].title}</button>
        : <p><SyntheticText>Review a competency reference: </SyntheticText>{scenario.competencies.map((item) => <Link key={item.code} href={`/learn/${practiceLessonSlots[item.code]}`}><SyntheticText>{item.code}</SyntheticText> </Link>)}</p>}
      </>}
      {!technical && next && <section className="learning-section" aria-labelledby="practice-next-heading">
        <h3 id="practice-next-heading">What’s next</h3>
        {next.kind === "advance" && <p>You completed this level’s lessons and practice. Continue at the next level when you’re ready.</p>}
        {next.kind === "exam" && <p>You completed Advanced lessons and practice. Check your readiness for the timed exam.</p>}
        {practiceLevel && <p>Continue with your next unpracticed scenario in {practiceLevel}.</p>}
        <LevelContinuationAction continuation={next} practiceLabel="Next practice scenario" />
      </section>}
      {technical && state.nextTechnicalId && <section className="learning-section" aria-labelledby="technical-next-heading">
        <h3 id="technical-next-heading">What’s next</h3>
        <Link href={`/technical-preview/${state.nextTechnicalId}`} className="primary-button button-link">Next unpracticed exercise</Link>
      </section>}
      {/* Reset uses the acknowledged revision; a stale/failed reset retains this locked result and its feedback. */}
      <form action={action} aria-busy={pending}>
        <input type="hidden" name="scenarioId" value={scenario.id} /><input type="hidden" name="scenarioVersion" value={scenario.version} />
        <input type="hidden" name="rubricVersion" value={scenario.rubric.version} /><input type="hidden" name="revision" value={state.revision} />
        <button type="submit" name="intent" value="reset" className="secondary-button" disabled={pending}><SyntheticText>{pending ? "Preparing new attempt…" : "Start new attempt"}</SyntheticText></button>
      </form>
    </section>}
    <Link href={catalogPath} className="inline-link"><SyntheticText>{technical ? "Browse Technical Preview exercises" : "Browse practice scenarios"}</SyntheticText></Link><Link href="/dashboard" className="inline-link">Return to dashboard</Link>
  </article>;
}

/** Scratchpad is unmounted in Results, so an explicit new attempt starts with empty in-memory notes; nothing is submitted or stored. */
function PracticeScratchpad() {
  const [notes, setNotes] = useState("");
  return <details className="reference-panel scratchpad"><summary>Temporary research scratchpad · not saved</summary>
    <p id="scratchpad-notice">Notes stay only in this page’s memory, never in server or browser storage. They are not sent with draft saves or submissions. Submitting, reloading or starting a new attempt clears them. Do not enter personal information, passwords, or sensitive disclosures.</p>
    <label htmlFor="research-notes">Research scratchpad</label>
    {/* No name/form association or storage API: research notes cannot enter a submission payload. */}
    <textarea id="research-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={12000} rows={5} aria-describedby="scratchpad-notice" />
    <button type="button" className="text-button" onClick={() => setNotes("")}>Clear research notes</button>
  </details>;
}
