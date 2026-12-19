import { writtenSkillPrompt } from "../../../../lib/skill-labels";
import { examFormLabels } from "../../../../lib/capstone-results";
import { IconHeading } from "../../../components/icon-badge";
import { DemoBadge, SyntheticBlock, OperatorSyntheticText as SyntheticText } from "../../../components/demo-badge";
import { syntheticBody } from "../../../../lib/synthetic-presentation";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { prisma } from "../../../../lib/prisma";
import { requirePageRole } from "../../../../server/auth/page-access";
import { inspectReviewCase } from "../../../../server/review/service";
import { validateOwnerScores } from "../../../../server/domain/adjudication";
import { writtenRubricSchema } from "../../../../server/ai/written-contract";
import { reviewReasonLabels, reviewTimestamp } from "../../../../lib/review-presentation";
import { EvaluationMaterials } from "../../../components/evaluation-materials";
import { ResponseComparison } from "../../../components/response-comparison";
import { ReviewForm } from "../review-form";
import { StatusBadge } from "../../../components/status-badge";

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return ms > 0 && seconds === 0 ? "<1s" : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export const metadata: Metadata = { title: "Owner Adjudication | RaterReady" };

/**
 * The server chooses the two-stage workspace from persisted preliminary scores. Locked
 * votes are absent from HTML/RSC payloads, rather than visually hidden. Named task,
 * rubric and comparison regions preserve keyboard/screen-reader order at every width.
 */
export default async function ReviewCasePage({ params }: { params: Promise<{ reviewCaseId: string }> }) {
  await requirePageRole("ADMIN_REVIEWER");
  const { reviewCaseId } = await params;
  let view: Awaited<ReturnType<typeof inspectReviewCase>>;
  try { view = await inspectReviewCase(prisma, reviewCaseId); } catch { notFound(); }
  const unlocked = view.stage === "ADJUDICATION" ? view : null;
  const completed = unlocked?.status === "FINALIZED";
  const finalScores = completed ? validateOwnerScores(unlocked.finalScores, view.prompts.map((p) => p.responseId)) : null;
  return <article className={`page-card learning-page reviewer-layout reviewer-workspace review-stage-${unlocked ? "comparison" : "independent"}`} aria-labelledby="review-heading">
    <nav aria-label="Reviewer navigation"><Link href="/admin" className="inline-link">Return to reviewer console</Link></nav>
    <p className="eyebrow"><DemoBadge /> · Owner adjudication · {examFormLabels[view.form]}</p>
    <IconHeading id="review-heading" icon="review" tone="slate"><SyntheticText>{completed ? "Finalized Owner Review" : unlocked ? "Stage 2: AI Vote Comparison & Final Disposition" : "Stage 1: Independent Rubric Evaluation"}</SyntheticText></IconHeading>
    <p className="page-intro">Attempt reference: <SyntheticText>{view.attemptId}</SyntheticText></p>
    <section aria-labelledby="integrity-heading">
      <h2 id="integrity-heading">Session Integrity</h2>
      {view.integrity.sessionVerification === "VERIFIED"
        ? <StatusBadge tone="success">Proctoring Signals Clear</StatusBadge>
        : <StatusBadge tone="warning">Review Flagged</StatusBadge>}
      <p className="field-hint">Browser-reported signals across exam tabs are advisory. Research queries count searches accepted by the server. Only the assessment rubric determines the score.</p>
      <dl className="timing-grid">
        <div><dt>Tab switches</dt><dd>{view.integrity.recorded ? view.integrity.tabSwitchCount : "Unavailable"}</dd></div>
        <div><dt>Foreground idle time</dt><dd>{view.integrity.recorded ? duration(view.integrity.idleMs) : "Unavailable"}</dd></div>
        <div><dt>Focus losses</dt><dd>{view.integrity.recorded ? view.integrity.focusLossCount : "Unavailable"}</dd></div>
        <div><dt>Total away time</dt><dd>{view.integrity.recorded ? duration(view.integrity.awayMs) : "Unavailable"}</dd></div>
        <div><dt>Blocked paste attempts</dt><dd>{view.integrity.recorded ? view.integrity.blockedPasteCount : "Unavailable"}</dd></div>
        <div><dt>Capture-shortcut triggers</dt><dd>{view.integrity.recorded ? view.integrity.captureShortcutCount : "Unavailable"}</dd></div>
        <div><dt>Research queries</dt><dd>{view.integrity.researchQueryCount}</dd></div>
        <div><dt>Elapsed exam duration</dt><dd>{duration(view.integrity.elapsedMs)}</dd></div>
      </dl>
    </section>
    {unlocked ? <p className="success-note">Independent criterion scores saved on the server at <SyntheticText>{reviewTimestamp(view.preliminarySavedAt!)}</SyntheticText>. The original independent evaluation is preserved.</p>
      : <aside className="demo-notice" aria-label="Rubric-first lock"><p>Evaluate all three written prompts independently. AI judge scores, rationales, versions and agreement flags unlock only after you save preliminary criterion scores.</p></aside>}
    {unlocked && <p>Review routing: <SyntheticText>{unlocked.gradingReasons.map((reason) => reviewReasonLabels[reason]).join(" · ")}</SyntheticText></p>}
    {view.prompts.map((prompt) => {
      const rubric = writtenRubricSchema.parse((prompt.scenario.rubric.criteriaJson as { written?: unknown }).written);
      const evaluation = z.object({ practice: z.object({ description: z.string(), criteria: z.array(z.object({ label: z.string() })) }) })
        .parse(prompt.scenario.rubric.criteriaJson).practice;
      const sources = z.object({ sources: z.array(z.object({ id: z.string(), text: z.string() })) }).parse(prompt.scenario.evidenceJson).sources;
      const comparison = unlocked?.votes.find((v) => v.responseId === prompt.responseId);
      const preliminary = unlocked?.preliminaryScores.responses.find((s) => s.responseId === prompt.responseId);
      const final = finalScores?.responses.find((s) => s.responseId === prompt.responseId);
      return <section className="learning-section review-prompt-card" aria-labelledby={`prompt-${prompt.position}`} key={prompt.responseId}>
        <h2 id={`prompt-${prompt.position}`}>Written Prompt · Slot {prompt.position}</h2>
        <EvaluationMaterials id={`review-${prompt.position}-materials`} responseTitle="Candidate Justification to Review" reference={<>
          <h3>Task Prompt</h3><p><SyntheticText rebrand>{prompt.scenario.prompt}</SyntheticText></p>
          <section className="learning-section independent-rubric-card" aria-labelledby={`rubric-${prompt.position}`}><IconHeading as="h3" id={`rubric-${prompt.position}`} icon="rubric">Frozen Written Rubric · Version {prompt.scenario.rubric.version}</IconHeading>
            <p><SyntheticText rebrand>{evaluation.description}</SyntheticText></p><p>Evaluation criteria: <SyntheticText>{evaluation.criteria.map((criterion) => criterion.label).join(" · ")}</SyntheticText></p>
            <dl className="rubric-list"><dt>Rubric alignment (0–2)</dt><dd><SyntheticText rebrand>{rubric.alignment.description}</SyntheticText></dd>
              <dt>Evidence & reasoning (0–2)</dt><dd><SyntheticText rebrand>{rubric.evidence.description}</SyntheticText></dd><dt>Clarity (0–1)</dt><dd><SyntheticText rebrand>{rubric.clarity.description}</SyntheticText></dd></dl>
            <IconHeading as="h3" icon="evidence" tone="emerald">Supplied Evidence</IconHeading><ul>{sources.map((source) => <li key={source.id}><SyntheticText rebrand>{source.text}</SyntheticText></li>)}</ul>
          </section>
          <ResponseComparison responseA={prompt.scenario.responseA} responseB={prompt.scenario.responseB} idPrefix={`review-${prompt.position}`} />
        </>}>
          <h3>Written Prompt</h3><p><SyntheticText rebrand>{writtenSkillPrompt(prompt.writtenPrompt)}</SyntheticText></p>
          <h3>Candidate Written Justification</h3>
          <blockquote className="candidate-justification"><SyntheticText rebrand>{prompt.writtenJustification || "No written justification was submitted."}</SyntheticText></blockquote>
        </EvaluationMaterials>
        {/* Stage 2 surfaces exist only for the server-unlocked projection; styling never substitutes for the rubric-first boundary. */}
        {comparison && preliminary && <section className="judge-comparison-card" aria-labelledby={`comparison-${prompt.position}`}>
          <h3 id={`comparison-${prompt.position}`}>Criterion Comparison · Slot {prompt.position}</h3>
          <p><SyntheticText>{comparison.agreement === true ? "Judges agree on every criterion." : comparison.agreement === false ? "Judge disagreement: criterion scores differ." : "Judge comparison unavailable: a vote is missing or a provider fallback requires owner evaluation."}</SyntheticText></p>
          <div className="judge-grid"><section className="response-panel" aria-labelledby={`owner-${prompt.position}`}><h3 id={`owner-${prompt.position}`}>Owner Preliminary Scores</h3>
            <p>Rubric alignment: {preliminary.alignment} / 2</p><p>Evidence & reasoning: {preliminary.evidence} / 2</p><p>Clarity: {preliminary.clarity} / 1</p>
            {final && <p>Final owner scores: alignment {final.alignment} / 2, evidence & reasoning {final.evidence} / 2, clarity {final.clarity} / 1.</p>}</section>
            {comparison.judges.map((judge) => <section className="response-panel" key={judge.judgeSlot} aria-labelledby={`judge-${prompt.position}-${judge.judgeSlot}`}>
              <h3 id={`judge-${prompt.position}-${judge.judgeSlot}`}>Judge {judge.judgeSlot} · Slot {prompt.position}</h3>
              <p className="simulation-label"><SyntheticBlock>Demonstration grading output</SyntheticBlock></p>
              {judge.vote ? <><p>Rubric alignment: {judge.vote.alignment} / 2</p><p>Evidence & reasoning: {judge.vote.evidence} / 2</p><p>Clarity: {judge.vote.clarity} / 1</p><p>Rationale: <SyntheticText>{syntheticBody(judge.vote.rationale) ?? judge.vote.rationale}</SyntheticText></p></>
                : <p>Provider status: <SyntheticText>{judge.status}</SyntheticText>. No valid criterion vote is available; this is not an automatic candidate failure.</p>}
              {"modelVersion" in judge && <><p>Model version: <SyntheticText>{judge.modelVersion}</SyntheticText></p><p>Prompt version: <SyntheticText>{judge.promptVersion}</SyntheticText></p></>}
            </section>)}
          </div>
        </section>}
      </section>;
    })}
    <section className="learning-section" aria-labelledby="owner-decision-heading"><h2 id="owner-decision-heading"><SyntheticText>{completed ? "Recorded Final Disposition" : unlocked ? "Final Owner Disposition" : "Independent Owner Evaluation"}</SyntheticText></h2>
      {completed ? <><p className="success-note">Owner review finalized. The attempt’s 100-point score and outcome are recorded.</p><h3>Written Adjudication Rationale</h3><p><SyntheticText>{unlocked.rationale}</SyntheticText></p></>
        : <ReviewForm key={view.stage} reviewCaseId={reviewCaseId} prompts={view.prompts.map(({ responseId, position }) => ({ responseId, position }))}
          preliminary={unlocked?.preliminaryScores} />}
    </section>
  </article>;
}
