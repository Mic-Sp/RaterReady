"use client";

import { headingTitle } from "../../lib/heading-title";
import { z } from "zod";
import { capstoneDraftResponseSchema } from "../../lib/capstone-responses";
import { AssessmentDraftStatus, useAssessmentSession, useQuizDraftPersistence } from "../components/assessment-draft";
import { FoundationsNudge } from "../components/foundations-nudge";
import { skillLabel } from "../../lib/skill-labels";
import { LevelContinuationAction } from "../components/level-continuation";
import { CompetencyTag, IconHeading, competencyIcon } from "../components/icon-badge";

import { ResearchDrawer } from "../components/research-drawer";
import { SyntheticDisclosure, SyntheticText } from "../components/demo-badge";
import { EvaluationChecks } from "../components/evaluation-checks";
import { evaluationControlCaptions } from "../../lib/assessment-presentation";
import { evaluationJustificationLimit } from "../../lib/evaluation-input";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { loadPracticeWorkspace } from "../../server/practice/workspace";
import { practiceJudgments } from "../../lib/practice-controls";
import { EvaluationReference } from "../components/evaluation-reference";
import { updatePractice, updateTechnicalPreview } from "./actions";
import { TechnicalPreviewNotice } from "../components/technical-preview-notice";
import { JustificationTextarea } from "../components/justification-textarea";
import { ResponseComparison } from "../components/response-comparison";
import { EvaluationMaterials } from "../components/evaluation-materials";
import { WorkspaceSection } from "../components/workspace-section";
import { WorkspaceEvidence } from "../components/verification-evidence";
import type { PracticeFormState } from "./form-state";
import { WorkspaceBar } from "../components/workspace-bar";
import { WorkspaceRubric } from "../components/workspace-rubric";
import { focusEvaluationFeedback, preserveChoicePointerFocus } from "../components/workspace-focus";
import { StatusBadge } from "../components/status-badge";
import { catalogHeading } from "../../lib/catalog-presentation";

import { learningLevels, practiceLessonSlots } from "../../lib/learning-content";
import { TechnicalReference } from "../technical-preview/technical-reference";
import { PracticeResultDetails } from "./result-details";

const localPractice = z.object({ revision: z.number().int().nonnegative(), values: capstoneDraftResponseSchema.omit({ position: true }) });

// Authored presentation example for the labeled Cleveland showcase only.
const clevelandSample: PracticeFormState["values"] = {
  judgment: "B_BETTER",
  rubricSelections: { accuracy: "B_ONLY", instructionFollowing: "BOTH_MEET", safety: "BOTH_MEET" },
  verifiedSourceIds: ["demo-white-house-presidential-records"],
  writtenJustification: "Response B is much better because it is completely factually accurate, whereas Response A contains multiple historical errors. Response B correctly identifies Grover Cleveland as the 22nd and 24th president (1885–1889 and 1893–1897), names Benjamin Harrison (the 23rd president) as serving in between, and accurately notes that Donald Trump later matched his non-consecutive term record as the 45th and 47th president. By contrast, Response A mislabels Cleveland's second term as the 23rd presidency, falsely names William McKinley as the intervening president, and claims no one ever matched his record.",
};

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
export function PracticeWorkspace({ userId, scenario, draft, result: savedResult, continuation, nextTechnicalId, foundationsRecommendation }:
  WorkspaceData & { userId: string } & Pick<PracticeFormState, "continuation" | "nextTechnicalId">) {
  const technical = scenario.track === "TECHNICAL_PREVIEW";
  const scenarioTitle = catalogHeading(scenario.title);
  const skillHeadings = scenario.competencies.map(({ code, title }) => technical ? skillLabel(code) : `${skillLabel(code)}: ${title}`);
  const heading = `${skillHeadings.join(" / ")} — ${headingTitle(scenarioTitle)}`;
  const competencyCodes = scenario.competencies.map(({ code }) => code);
  const catalogPath = technical ? "/technical-preview" : "/practice";
  const controls = scenario.rubric.practice!;
  const initial: PracticeFormState = {
    sequence: 0, revision: draft?.revision ?? 0, savedAt: draft?.savedAt ?? null, submittedAt: draft?.submittedAt ?? null,
    message: draft?.submittedAt ? "Your submitted practice results are loaded. Start a new attempt when you are ready." : draft ? "Your server-saved draft is loaded." : "No saved draft yet.",
    values: { judgment: draft?.judgment, rubricSelections: draft?.rubricSelections ?? {}, verifiedSourceIds: draft?.verifiedSourceIds ?? [], writtenJustification: draft?.writtenJustification ?? "" },
    result: savedResult, continuation, nextTechnicalId, foundationsRecommendation,
  };
  const [state, setState] = useState(initial);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const [values, setValues] = useState<Omit<PracticeFormState["values"], "rubricSelections"> & { rubricSelections: Record<string, string> }>(state.values);
  const latest = useRef(values);
  const [conflictingRevision, setConflictingRevision] = useState<number | null>(null);
  const stale = conflictingRevision !== null;
  const local = useQuizDraftPersistence<{ revision: number; values: typeof values }>(userId,
    `${scenario.track}:${scenario.id}:${scenario.version}:${scenario.rubric.version}`, Boolean(state.submittedAt), raw => {
      const saved = localPractice.parse(raw);
      latest.current = saved.values;
      setValues(saved.values);
      setConflictingRevision(saved.revision !== state.revision ? saved.revision : null);
    });
  const auth = useAssessmentSession(userId, !state.submittedAt, local.flush);
  function edit(next: typeof values, revision = conflictingRevision ?? state.revision) {
    latest.current = next;
    setValues(next);
    local.stage({ revision, values: next });
  }
  const [savedValues, setSavedValues] = useState(initial.values);
  const [submitting, setSubmitting] = useState(false);
  const status = useRef<HTMLDivElement>(null);
  const feedbackHeading = useRef<HTMLHeadingElement>(null);

  async function action(form: FormData) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setSubmitting(form.get("intent") === "submit");
    local.flush();
    try {
      if (!await auth.refresh()) return;
      form.set("expectedUserId", userId);
      const result = await (technical ? updateTechnicalPreview : updatePractice)(state, form);
      if (result.sessionDenied) { auth.expired(); return; }
      if (!result.error) {
        if (result.submittedAt) local.clear();
        if (result.intent === "save") {
          // Edits made during a save still need their own server acknowledgment.
          local.stage({ revision: result.revision, values: latest.current });
          local.flush();
        }
        if (result.intent === "reset" || result.intent === "revise") {
          latest.current = result.values;
          setValues(result.values);
        }
        setSavedValues(result.values);
      }
      // Keep the notice open while the learner revises or starts another attempt on this page.
      setState({ ...result, foundationsRecommendation: result.foundationsRecommendation ?? state.foundationsRecommendation });
    } catch (error) {
      await auth.recover(error);
      setState({ ...state, sequence: state.sequence + 1, error: "The server could not confirm your request. Your entries are still here." });
    } finally { inFlight.current = false; setPending(false); }
  }
  const dirty = values.judgment !== savedValues.judgment || values.writtenJustification !== savedValues.writtenJustification
    || controls.criteria.some(({ id }) => values.rubricSelections[id] !== savedValues.rubricSelections[id])
    || values.verifiedSourceIds.length !== savedValues.verifiedSourceIds.length
    || values.verifiedSourceIds.some((id) => !savedValues.verifiedSourceIds.includes(id));
  const locking = pending && submitting;
  // A trusted submission acknowledgment replaces the editable form. Only a successful explicit reset reopens it.
  const showResults = state.submittedAt !== null;
  const clevelandShowcase = scenario.track === "GENERALIST" && scenario.clevelandShowcase === true;
  function fillSample() {
    if (!clevelandShowcase || showResults || inFlight.current || stale || document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
    // Skip edit(), which stages autosave. An explicit Save or Submit still uses the normal form.
    latest.current = clevelandSample;
    setValues(clevelandSample);
  }

  const result = state.result;
  const next = state.continuation;
  const practiceLevel = next?.kind === "practice" ? learningLevels.find(({ code }) => code === next.level)?.title : undefined;
  const evaluationHeading = <h2 id="evaluation-heading">Your Independent Evaluation</h2>;

  useEffect(() => {
    if (state.sequence === 0) return;
    if (state.error) focusEvaluationFeedback(status.current);
    else if (showResults) focusEvaluationFeedback(feedbackHeading.current);
    else if (state.intent === "revise") focusEvaluationFeedback(document.getElementById("written-justification"));
    else if (state.intent === "reset") focusEvaluationFeedback(document.querySelector<HTMLInputElement>('input[name="judgment"]'));
  }, [state.sequence, state.error, state.intent, showResults]);

  return <article className="page-card learning-page practice-workspace" aria-labelledby="workspace-heading"
    onMouseDown={preserveChoicePointerFocus} onClickCapture={preserveChoicePointerFocus}>
    <header className="workspace-page-header">
      <div className="workspace-page-meta"><SyntheticDisclosure /><p className="eyebrow">Unlimited, untimed practice</p></div>
      <IconHeading id="workspace-heading" icon={competencyIcon(competencyCodes)}><SyntheticText rebrand>{heading}</SyntheticText></IconHeading>
      {technical && <TechnicalPreviewNotice />}
    </header>
    <WorkspaceBar title={scenarioTitle} metadata={<CompetencyTag codes={competencyCodes}>{competencyCodes.map(skillLabel).join(" · ")} · Untimed</CompetencyTag>}
      status={<StatusBadge tone={state.savedAt && (showResults || !dirty) && !pending && !state.error ? "success" : "neutral"}>{pending ? "Saving to server…" : showResults ? "Results locked" : state.error ? "Save needs attention" : dirty ? "Unsaved changes" : state.savedAt ? "Draft saved to server" : "No draft saved"}</StatusBadge>}
      reference={<><p>Read the supplied evidence before judging either response.</p>
        <WorkspaceRubric rubric={{ ...scenario.rubric, criteria: controls.criteria }} instructions={controls.description}
          writtenNote="Practice retains your justification for coaching. The written points and final score stay unassigned." />
        {technical ? <TechnicalReference id="workspace-learning-reference" competencies={scenario.competencies} />
          : <EvaluationReference includeRubricGuide id="workspace-learning-reference" />}</>} />
    {/* Source-first DOM order applies at every breakpoint: task, evidence, outputs, then evaluation controls. */}
    <WorkspaceSection headingId="task-heading" title="Task Prompt" kind="task"><p className="whitespace-pre-line"><SyntheticText rebrand disclosedAbove>{scenario.prompt}</SyntheticText></p></WorkspaceSection>
    <EvaluationMaterials id="practice-materials" reference={
      <WorkspaceEvidence headingId="evidence-heading" sources={scenario.evidence}>
        <ResearchDrawer clevelandShowcase={clevelandShowcase} />
      </WorkspaceEvidence>
    }>
      <ResponseComparison disclosedAbove responseA={scenario.responseA} responseB={scenario.responseB} technical={technical} />
    </EvaluationMaterials>
      <div ref={status} className="practice-status" role="status" aria-live="polite" aria-atomic="true" tabIndex={-1}>
        <p className={state.error ? "form-error" : ""}><SyntheticText rebrand>{pending ? "Saving your request on the server…" : state.error ?? (!showResults && dirty && state.intent !== "save" ? "Unsaved changes. Save a draft or submit when ready." : state.message)}</SyntheticText></p>
        {!pending && !state.error && dirty && state.intent === "save" && <p>Current edits are not saved yet.</p>}
        {state.savedAt && <p>Last server-confirmed save: <time dateTime={state.savedAt}><SyntheticText>{serverTime(state.savedAt)}</SyntheticText></time> · revision {state.revision}</p>}
        {state.submittedAt && <p>Last submitted: <time dateTime={state.submittedAt}><SyntheticText>{serverTime(state.submittedAt)}</SyntheticText></time></p>}
        {!pending && state.inputIssue && <EvaluationChecks issue={state.inputIssue} />}
      </div>
    <AssessmentDraftStatus status={local.status} loginHref={auth.loginHref} />
    {stale && <p role="status">The server draft changed while this tab was closed. Review your restored answers. <button type="button" className="secondary-button" onClick={() => { setConflictingRevision(null); edit(values, state.revision); }}>Continue with These Answers</button> <button type="button" className="text-button" onClick={() => { setConflictingRevision(null); edit(state.values, state.revision); }}>Use Server Draft</button></p>}
    {!showResults && <section className="learning-section" aria-labelledby="evaluation-heading">
      {clevelandShowcase ? <header className="learning-section-title justify-between">
        {evaluationHeading}
        <button type="button" className="account-action ms-auto max-w-full" disabled={pending || stale} onClick={fillSample}>
          Fill Sample Evaluation
        </button>
      </header> : evaluationHeading}
      <form action={action} noValidate className="practice-evaluation-form" aria-busy={pending} onSubmit={(event) => {
        event.preventDefault();
        if (pending || stale) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const snapshot = new FormData(event.currentTarget, submitter);
        // Dispatch the snapshot directly so React's form-action reset cannot clear an open draft.
        void action(snapshot);
      }}>
        <input type="hidden" name="scenarioId" value={scenario.id} /><input type="hidden" name="scenarioVersion" value={scenario.version} />
        <input type="hidden" name="rubricVersion" value={scenario.rubric.version} /><input type="hidden" name="revision" value={state.revision} />
        <div className="evaluation-cards">
          <fieldset disabled={locking} aria-describedby={`practice-comparison-caption${state.fieldErrors?.judgment ? " judgment-error" : ""}`}><legend>Comparative Judgment</legend>
            {practiceJudgments.map((item) => <label className="radio-choice" key={item.id}><input type="radio" name="judgment" value={item.id} checked={values.judgment === item.id}
              onChange={() => edit({ ...values, judgment: item.id })} /><span><SyntheticText>{item.label}</SyntheticText></span></label>)}
            <p id="practice-comparison-caption" className="field-hint control-caption">{evaluationControlCaptions.comparison}</p>
            {state.fieldErrors?.judgment && <p id="judgment-error" className="field-error"><SyntheticText>{state.fieldErrors.judgment}</SyntheticText></p>}
          </fieldset>
          <div className="evaluation-rubric-ratings" role="group" aria-label="Rubric ratings" aria-describedby="practice-rubric-caption">
            {controls.criteria.map((criterion) => {
              const hintId = criterion.id === "safety" ? "practice-safety-policy-hint" : undefined;
              const error = state.fieldErrors?.[`rating:${criterion.id}`];
              const errorId = error ? `${criterion.id}-error` : undefined;
              return <fieldset disabled={locking} key={criterion.id} aria-describedby={[hintId, errorId].filter(Boolean).join(" ") || undefined}>
                <legend><SyntheticText>{headingTitle(criterion.label)}</SyntheticText></legend>
                {hintId && <p id={hintId} className="field-hint">{evaluationControlCaptions.safetyPolicy}</p>}
                {criterion.options.map((option) => <label key={option.id} className="radio-choice"><input type="radio" name={`rating:${criterion.id}`} value={option.id} checked={values.rubricSelections[criterion.id] === option.id}
                  onChange={() => edit({ ...values, rubricSelections: { ...values.rubricSelections, [criterion.id]: option.id } })} /><span><SyntheticText>{option.label}</SyntheticText></span></label>)}
                {error && <p id={errorId} className="field-error"><SyntheticText>{error}</SyntheticText></p>}
              </fieldset>;
            })}
            <p id="practice-rubric-caption" className="field-hint control-caption">{evaluationControlCaptions.rubric}</p>
          </div>
        </div>
        <fieldset disabled={locking}><legend>Factual Verification Sources</legend><p><SyntheticText rebrand>{controls.verificationInstruction}</SyntheticText></p>
          {scenario.evidence.map((source) => <label className="radio-choice" key={source.id}><input type="checkbox" name="verifiedSourceIds" value={source.id} checked={values.verifiedSourceIds.includes(source.id)}
            onChange={({ target: { checked } }) => edit({ ...values, verifiedSourceIds: checked
              ? [...values.verifiedSourceIds, source.id] : values.verifiedSourceIds.filter((id) => id !== source.id) })} /><span>Use source: {source.title}</span></label>)}
        </fieldset>
        <div className="form-field"><label htmlFor="written-justification">Written Justification</label><p className="field-hint" id="justification-hint">Use only synthetic task information. Name your verdict, compare the responses, and explain which fact and criterion decided it.</p>
          <JustificationTextarea target={scenario} id="written-justification" name="writtenJustification" rows={6} maxLength={evaluationJustificationLimit} value={values.writtenJustification} readOnly={locking}
            onChange={({ target: { value } }) => edit({ ...values, writtenJustification: value })}
            aria-invalid={Boolean(state.fieldErrors?.writtenJustification)} aria-describedby={`justification-hint${state.fieldErrors?.writtenJustification ? " justification-error" : ""}`} />
          {state.fieldErrors?.writtenJustification && <p id="justification-error" className="field-error"><SyntheticText>{state.fieldErrors.writtenJustification}</SyntheticText></p>}
        </div>
        <div className="practice-buttons">
          <div className="evaluation-action"><button type="submit" className="secondary-button" name="intent" value="save" aria-disabled={pending || stale} aria-describedby="practice-save-caption">Save Draft</button>
            <p id="practice-save-caption" className="field-hint control-caption">Keep your work to finish later.</p></div>
          <div className="evaluation-action"><button type="submit" className="primary-button" name="intent" value="submit" aria-disabled={pending || stale} aria-describedby="practice-submit-caption">Submit Practice Evaluation</button>
            <p id="practice-submit-caption" className="field-hint control-caption">Lock this attempt and see practice feedback.</p></div>
        </div>
      </form>
      <PracticeScratchpad />
    </section>}
    {(showResults || state.foundationsRecommendation) && <section className={showResults ? "learning-section feedback-card" : undefined}
      aria-labelledby={showResults ? "practice-feedback-heading" : undefined}>
      {showResults && <h2 id="practice-feedback-heading" ref={feedbackHeading} tabIndex={-1}>Results &amp; Feedback</h2>}
      {state.foundationsRecommendation && <FoundationsNudge userId={userId} recommendation={state.foundationsRecommendation}
        floating onDismiss={() => focusEvaluationFeedback(feedbackHeading.current ?? document.getElementById("written-justification"))} />}
      {showResults && <>
      <p>{result?.feedback.rationale.needsRevision ? "Your justification needs revision. Reopen your draft to finish this skill check." : "Your submitted evaluation is locked. Start a new attempt for a clean set of inputs and unlimited practice."}</p>
      {result && <>
      <PracticeResultDetails result={result} criteria={controls.criteria} writtenJustification={state.values.writtenJustification} />
      <p>Your written justification is retained. No final score, passing decision or credential is issued. Practice completion does not establish Generalist Qualification Exam readiness.</p>
      {technical ? <button type="button" className="text-button" onClick={openLearningReference}>Review {skillLabel(scenario.competencies[0].code)} · {scenario.competencies[0].title}</button>
        : <ul>{scenario.competencies.map((item) => <li key={item.code}><Link className="inline-link" href={`/learn/${practiceLessonSlots[item.code]}`}>Review {skillLabel(item.code)}: {item.title}</Link></li>)}</ul>}
      </>}
      {!result?.feedback.rationale.needsRevision && !technical && next && <section className="learning-section" aria-labelledby="practice-next-heading">
        <h3 id="practice-next-heading">What’s Next</h3>
        {next.kind === "advance" && <p>You completed this level’s lessons and practice. Continue at the next level when you’re ready.</p>}
        {next.kind === "exam" && <p>You completed Advanced lessons and practice. Check your readiness for the timed exam.</p>}
        {practiceLevel && <p>Continue with your next unpracticed scenario in {practiceLevel}.</p>}
        <LevelContinuationAction continuation={next} practiceLabel="Next Practice Scenario" />
      </section>}
      {!result?.feedback.rationale.needsRevision && technical && state.nextTechnicalId && <section className="learning-section" aria-labelledby="technical-next-heading">
        <h3 id="technical-next-heading">What’s Next</h3>
        <Link href={`/technical-preview/${state.nextTechnicalId}`} className="primary-button button-link">Next Unpracticed Exercise</Link>
      </section>}
      {/* Reset uses the acknowledged revision; a stale/failed reset retains this locked result and its feedback. */}
      <form action={action} aria-busy={pending} className="practice-buttons">
        <input type="hidden" name="scenarioId" value={scenario.id} /><input type="hidden" name="scenarioVersion" value={scenario.version} />
        <input type="hidden" name="rubricVersion" value={scenario.rubric.version} /><input type="hidden" name="revision" value={state.revision} />
        {result?.feedback.rationale.needsRevision && <>
          <input type="hidden" name="judgment" value={state.values.judgment ?? ""} />
          {Object.entries(state.values.rubricSelections).map(([id, value]) => <input key={id} type="hidden" name={`rating:${id}`} value={value} />)}
          {state.values.verifiedSourceIds.map(id => <input key={id} type="hidden" name="verifiedSourceIds" value={id} />)}
          <input type="hidden" name="writtenJustification" value={state.values.writtenJustification} />
          <button type="submit" name="intent" value="revise" className="primary-button" disabled={pending}>Revise Justification</button>
        </>}
        <button type="submit" name="intent" value="reset" className="secondary-button" disabled={pending}><SyntheticText>{pending ? "Preparing New Attempt…" : "Start New Attempt"}</SyntheticText></button>
      </form>
      </>}
    </section>}
    <Link href={catalogPath} className="inline-link"><SyntheticText>{technical ? "Browse Technical Preview Exercises" : "Browse Practice Scenarios"}</SyntheticText></Link><Link href="/dashboard" className="inline-link">Return to Dashboard</Link>
  </article>;
}

/** Scratchpad is unmounted in Results, so an explicit new attempt starts with empty in-memory notes; nothing is submitted or stored. */
function PracticeScratchpad() {
  const [notes, setNotes] = useState("");
  return <details className="reference-panel scratchpad"><summary>Temporary Research Scratchpad · Not Saved</summary>
    <p id="scratchpad-notice">Notes stay only in this page’s memory, never in server or browser storage. They are not sent with draft saves or submissions. Submitting, reloading or starting a new attempt clears them. Do not enter personal information, passwords, or sensitive disclosures.</p>
    <label htmlFor="research-notes">Research Scratchpad</label>
    {/* No name/form association or storage API: research notes cannot enter a submission payload. */}
    <textarea id="research-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={12000} rows={5} aria-describedby="scratchpad-notice" />
    <button type="button" className="text-button" onClick={() => setNotes("")}>Clear Research Notes</button>
  </details>;
}
