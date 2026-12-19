import "server-only";
import { Prisma, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { integrityReport } from "../domain/capstone-integrity";
import { saveIntegrityCheckpoint } from "./integrity";
import { capstoneDraftResponseSchema, capstoneResponseComplete, type CapstoneDraftResponse } from "../../lib/capstone-responses";
import { capstoneDatabaseNow, lockCapstoneCandidate } from "./clock";
import { scoreCapstoneResponses } from "../domain/capstone-scoring";
import { writtenRubricSchema } from "../ai/written-contract";
import { enqueueWrittenGrading } from "../ai/written-grading";
import type { GradingRuntime } from "../ai/judges";
import type { FinalizedCapstoneResult } from "../../lib/capstone-results";
import { credentialPrivateSelect, credentialPrivateView } from "../credentials/projection";
import { appealSelect, appealOrder, appealView } from "../appeals/projection";
import { effectiveResult } from "../domain/effective-result";
import { assessmentRubricTitles, labelEvidenceSources } from "../../lib/assessment-presentation";
import { evaluationInputIssue, type EvaluationInputIssue } from "../../lib/evaluation-input";

const idSchema = z.string().min(1).max(100);
const metaSelect = {
  id: true, status: true, revision: true, startedAt: true, expiresAt: true, submittedAt: true, expiredAt: true, submissionKey: true,
  deterministicScore: true, writtenScore: true, finalScore: true, passed: true, finalizedAt: true, capstoneBlueprintId: true, scoringPolicyId: true,
  capstoneBlueprint: { select: { form: true, version: true, scoringPolicyId: true, retakeCooldownHours: true, slots: { orderBy: { position: "asc" }, select: { position: true, competency: true, writtenPrompt: true } } } },
  scoringPolicy: { select: { version: true, evaluationJudgmentPoints: true, rubricApplicationPoints: true,
    factualVerificationPoints: true, writtenJustificationPoints: true } },
  responses: { select: { position: true, savedAt: true, gradingJobs: { select: { status: true } } } },
  reviewCase: { select: { status: true } },
  credential: { select: credentialPrivateSelect },
  appeals: { select: appealSelect, orderBy: [...appealOrder] },
} as const satisfies Prisma.AssessmentAttemptSelect;
type Meta = Prisma.AssessmentAttemptGetPayload<{ select: typeof metaSelect }>;

// Deliberate deep allowlists: practice coaching, answer keys, alternatives and expert explanations never enter a workspace DTO.
const publicScenarioSelect = { id: true, version: true, title: true, prompt: true, responseA: true, responseB: true, bank: true, track: true, status: true, isSyntheticFixture: true,
  expectedSentenceMin: true, expectedSentenceMax: true, lengthInstruction: true,
  evidenceJson: true, rubric: { select: { version: true, criteriaJson: true } } } as const satisfies Prisma.ScenarioSelect;
const publicRubricSchema = z.object({
  written: writtenRubricSchema,
  practice: z.object({ criteria: z.array(z.object({ id: z.string(), label: z.string(), options: z.array(z.object({ id: z.enum(["A_ONLY", "B_ONLY", "BOTH_MEET", "NEITHER_MEETS"]), label: z.string() })) })).min(1).max(12) }),
});
const evidenceSchema = z.object({ sources: z.array(z.object({ id: z.string(), text: z.string() })) });

export type CapstoneSnapshot = { id: string; status: string; revision: number; serverNow: string; startedAt: string; expiresAt: string;
  savedAt: string | null; submittedAt: string | null; deterministicScore: number | null; blueprintVersion: number; scoringPolicyVersion: number;
  result?: FinalizedCapstoneResult | null;
  writtenGrading?: "QUEUED" | "EVALUATING" | "AWAITING_OWNER_REVIEW" | "NOT_STARTED" };
export type CapstoneWorkspace = { snapshot: CapstoneSnapshot; slots: Awaited<ReturnType<typeof loadPublicSlots>> };
export type CapstoneMutationCode = "SAVED" | "SUBMITTED" | "CONFLICT" | "EXPIRED" | "LOCKED" | "INCOMPLETE" | "INVALID" | "CONFIRMATION" | "UNAVAILABLE";
export type CapstoneMutationResult = { ok: boolean; code: CapstoneMutationCode; snapshot: CapstoneSnapshot | null; incompletePositions?: number[]; inputIssue?: EvaluationInputIssue };

/** Unknown/other-owned/unpinned attempts share one unavailable behavior and cannot disclose scenario content. */
export class CapstoneWorkspaceError extends Error { constructor() { super("This capstone attempt is unavailable."); this.name = "CapstoneWorkspaceError"; } }

/** Project freeze-state metadata while keeping the form identifier and scoring details server-side. */
function snapshot(a: Meta, now: Date): CapstoneSnapshot {
  const effective = effectiveResult(a);
  // Candidate projection deliberately selects statuses only, never votes, rationales, routing reasons or raw receipts.
  const jobs = a.responses.flatMap((r) => r.gradingJobs);
  const writtenGrading = jobs.some((j) => j.status === "RUNNING") ? "EVALUATING" : jobs.some((j) => j.status === "QUEUED") ? "QUEUED"
    : jobs.length === 6 || a.reviewCase ? "AWAITING_OWNER_REVIEW" : "NOT_STARTED";
  return { id: a.id, status: a.status, revision: a.revision, serverNow: now.toISOString(), startedAt: a.startedAt.toISOString(), expiresAt: a.expiresAt!.toISOString(),
    savedAt: a.revision > 0 && a.responses.length ? new Date(Math.max(...a.responses.map((r) => r.savedAt.getTime()))).toISOString() : null,
    submittedAt: a.submittedAt?.toISOString() ?? null, deterministicScore: a.status === "FINALIZED" ? effective.deterministicScore : a.deterministicScore?.toNumber() ?? null,
    // Only a finalized summary leaves the server: no question/key, judge vote or review rationale is selected for results.
    result: a.status === "FINALIZED" && a.finalizedAt && a.deterministicScore !== null && a.writtenScore !== null && a.finalScore !== null && a.passed !== null
      ? { attemptId: a.id, deterministicScore: effective.deterministicScore!, writtenScore: effective.writtenScore!, finalScore: effective.finalScore!,
        passed: effective.passed, finalizedAt: a.finalizedAt.toISOString(), credential: a.credential ? credentialPrivateView(a.credential) : null,
        originalFinalScore: effective.adjusted ? a.finalScore.toNumber() : null, appeals: a.appeals.map(appealView),
        retakeAvailableAfter: effective.passed || a.capstoneBlueprint!.form === "B" ? null : new Date(a.finalizedAt.getTime() + a.capstoneBlueprint!.retakeCooldownHours * 3600000).toISOString() } : null,
    blueprintVersion: a.capstoneBlueprint!.version, scoringPolicyVersion: a.scoringPolicy!.version, writtenGrading };
}

/** Candidate then attempt row locks serialize read/save/submit; expiry observations commit as ordinary outcomes. */
async function lockedAttempt(tx: Prisma.TransactionClient, candidateId: string, attemptId: string) {
  await lockCapstoneCandidate(tx, candidateId);
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "AssessmentAttempt" WHERE "id" = ${attemptId} AND "candidateId" = ${candidateId} AND "mode" = 'CAPSTONE' AND "track" = 'GENERALIST' FOR UPDATE`;
  if (!rows.length) throw new CapstoneWorkspaceError();
  let a = await tx.assessmentAttempt.findFirst({ where: { id: attemptId, candidateId, mode: "CAPSTONE", track: "GENERALIST", isSyntheticFixture: true }, select: metaSelect });
  if (!a?.expiresAt || !a.capstoneBlueprint || !a.scoringPolicy || a.capstoneBlueprint.scoringPolicyId !== a.scoringPolicyId) throw new CapstoneWorkspaceError();
  const now = await capstoneDatabaseNow(tx);
  if (a.status === "IN_PROGRESS" && now >= a.expiresAt) {
    await tx.assessmentAttempt.update({ where: { id: a.id }, data: { status: "EXPIRED", expiredAt: now } });
    await enqueueWrittenGrading(tx, a.id);
    a = await tx.assessmentAttempt.findUniqueOrThrow({ where: { id: a.id }, select: metaSelect });
  }
  return { a, now };
}

/** Owned assigned questions only, in immutable slot order; arbitrary private JSON fields are stripped recursively. */
async function loadPublicSlots(tx: Prisma.TransactionClient, a: Meta) {
  const rows = await tx.submissionResponse.findMany({ where: { attemptId: a.id }, orderBy: { position: "asc" },
    select: { position: true, selectionsJson: true, writtenJustification: true, scenario: { select: publicScenarioSelect } } });
  if (rows.length !== 6 || a.capstoneBlueprint!.slots.length !== 6) throw new CapstoneWorkspaceError();
  const policy = a.scoringPolicy!;
  const deterministicWeights = { evaluationJudgment: policy.evaluationJudgmentPoints, rubricApplication: policy.rubricApplicationPoints,
    factualVerification: policy.factualVerificationPoints };
  return rows.map((row, index) => {
    const slot = a.capstoneBlueprint!.slots[index];
    const s = row.scenario;
    if (row.position !== index + 1 || slot.position !== row.position || s.bank !== "CAPSTONE" || s.track !== "GENERALIST" || s.status !== "PUBLISHED" || !s.isSyntheticFixture) throw new CapstoneWorkspaceError();
    const rubric = publicRubricSchema.parse(s.rubric.criteriaJson);
    const evidence = evidenceSchema.parse(s.evidenceJson).sources;
    const selections = z.object({ judgment: capstoneDraftResponseSchema.shape.judgment,
      rubricSelections: capstoneDraftResponseSchema.shape.rubricSelections.default({}), verifiedSourceIds: capstoneDraftResponseSchema.shape.verifiedSourceIds.default([]) }).parse(row.selectionsJson);
    const draft = capstoneDraftResponseSchema.parse({ position: row.position, ...selections, writtenJustification: row.writtenJustification ?? "" });
    return { position: row.position, competency: slot.competency, writtenPrompt: slot.writtenPrompt,
      title: s.title, scenarioVersion: s.version, prompt: s.prompt, responseA: s.responseA, responseB: s.responseB, evidence: labelEvidenceSources(evidence),
      expectedSentenceMin: s.expectedSentenceMin, expectedSentenceMax: s.expectedSentenceMax, lengthInstruction: s.lengthInstruction,
      rubric: { title: assessmentRubricTitles.CAPSTONE, version: s.rubric.version, criteria: rubric.practice.criteria,
        deterministicWeights, writtenWeight: policy.writtenJustificationPoints }, draft };
  });
}

/** Candidate-authorized DAL: expired/submitted attempts return a question-free lock screen; every read rechecks PostgreSQL time. */
export async function loadCapstoneWorkspace(db: PrismaClient, candidateId: string, attemptId: string): Promise<CapstoneWorkspace> {
  idSchema.parse(attemptId);
  return db.$transaction(async (tx) => {
    const { a, now } = await lockedAttempt(tx, candidateId, attemptId);
    if (a.status !== "IN_PROGRESS") return { snapshot: snapshot(a, now), slots: [] };
    const slots = await loadPublicSlots(tx, a);
    const checkedAt = await capstoneDatabaseNow(tx);
    if (checkedAt >= a.expiresAt!) {
      const expired = await tx.assessmentAttempt.update({ where: { id: a.id }, data: { status: "EXPIRED", expiredAt: checkedAt }, select: metaSelect });
      await enqueueWrittenGrading(tx, a.id);
      return { snapshot: { ...snapshot(expired, checkedAt), writtenGrading: "QUEUED" }, slots: [] };
    }
    return { snapshot: snapshot(a, checkedAt), slots };
  }, { timeout: 15000 });
}

/** Lightweight owned timer/status poll; no question data or client clock input is accepted. */
export async function getCapstoneSnapshot(db: PrismaClient, candidateId: string, attemptId: string): Promise<CapstoneSnapshot> {
  idSchema.parse(attemptId);
  return db.$transaction(async (tx) => { const { a, now } = await lockedAttempt(tx, candidateId, attemptId); return snapshot(a, now); }, { timeout: 15000 });
}

const saveSchema = z.object({ attemptId: idSchema, revision: z.number().int().nonnegative(), responses: z.array(capstoneDraftResponseSchema).length(6) }).strict();
// Use the same counter defaults as the checkpoint endpoint. Invalid telemetry cannot block a submission.
const submitSchema = z.object({ attemptId: idSchema, revision: z.number().int().nonnegative(), confirmed: z.literal(true), integrity: integrityReport.optional().catch(undefined) }).strict();

/** Validate membership using only public controls; partial saves may omit judgments/ratings, but cannot inject criteria, sources or extra prose. */
function draftInputIssue(drafts: CapstoneDraftResponse[], slots: CapstoneWorkspace["slots"]): EvaluationInputIssue | undefined {
  for (const [index, draft] of drafts.entries()) {
    const slot = slots[index];
    if (draft.position !== index + 1 || draft.position !== slot.position) return "format";
    if (Object.keys(draft.rubricSelections).some((id) => !slot.rubric.criteria.some((criterion) => criterion.id === id))
      || draft.verifiedSourceIds.some((id) => !slot.evidence.some((source) => source.id === id))) return "unsupported-choice";
    if (slot.writtenPrompt === null && draft.writtenJustification !== "") return "unexpected-justification";
  }
}

/** Rollback a crossing-deadline write, then persist expiry separately; no partially saved response set can survive the failed transaction. */
async function mutate(db: PrismaClient, candidateId: string, attemptId: string, operation: (tx: Prisma.TransactionClient) => Promise<CapstoneMutationResult>): Promise<CapstoneMutationResult> {
  try { return await db.$transaction(operation, { timeout: 15000 }); }
  catch {
    try {
      const current = await getCapstoneSnapshot(db, candidateId, attemptId);
      return { ok: false, code: current.status === "EXPIRED" ? "EXPIRED" : current.status !== "IN_PROGRESS" ? "LOCKED" : "UNAVAILABLE", snapshot: current };
    } catch { return { ok: false, code: "UNAVAILABLE", snapshot: null }; }
  }
}

/** Whole-attempt CAS autosave: one revision covers all six slots; stale tabs never merge over newer server work. */
export async function saveCapstoneDraft(db: PrismaClient, candidateId: string, input: unknown): Promise<CapstoneMutationResult> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID", snapshot: null, inputIssue: evaluationInputIssue(parsed.error.issues) };
  const data = parsed.data;
  return mutate(db, candidateId, data.attemptId, async (tx) => {
    const { a, now } = await lockedAttempt(tx, candidateId, data.attemptId);
    const current = snapshot(a, now);
    if (a.status !== "IN_PROGRESS") return { ok: false, code: a.status === "EXPIRED" ? "EXPIRED" : "LOCKED", snapshot: current };
    if (a.revision !== data.revision) return { ok: false, code: "CONFLICT", snapshot: current };
    const slots = await loadPublicSlots(tx, a);
    const drafts = [...data.responses].sort((l, r) => l.position - r.position);
    const inputIssue = draftInputIssue(drafts, slots);
    if (inputIssue) return { ok: false, code: "INVALID", snapshot: current, inputIssue };
    const savedAt = await capstoneDatabaseNow(tx);
    if (savedAt >= a.expiresAt!) { await tx.assessmentAttempt.update({ where: { id: a.id }, data: { status: "EXPIRED", expiredAt: savedAt } }); await enqueueWrittenGrading(tx, a.id); return { ok: false, code: "EXPIRED", snapshot: { ...current, status: "EXPIRED", serverNow: savedAt.toISOString(), writtenGrading: "QUEUED" } }; }
    const changed = await tx.assessmentAttempt.updateMany({ where: { id: a.id, candidateId, revision: data.revision, status: "IN_PROGRESS", expiresAt: { gt: savedAt } }, data: { revision: { increment: 1 } } });
    if (changed.count !== 1) return { ok: false, code: "CONFLICT", snapshot: current };
    for (const response of drafts) {
      const { position, writtenJustification, judgment, rubricSelections, verifiedSourceIds } = response;
      const selections = { ...(judgment ? { judgment } : {}), rubricSelections, verifiedSourceIds };
      await tx.submissionResponse.update({ where: { attemptId_position: { attemptId: a.id, position } }, data: { selectionsJson: selections, writtenJustification: slots[position - 1].writtenPrompt ? writtenJustification : null, revision: { increment: 1 }, savedAt } });
    }
    const checkedAt = await capstoneDatabaseNow(tx);
    if (checkedAt >= a.expiresAt!) throw new Error("Capstone deadline crossed during save.");
    return { ok: true, code: "SAVED", snapshot: { ...current, revision: a.revision + 1, savedAt: savedAt.toISOString(), serverNow: checkedAt.toISOString() } };
  });
}

/**
 * Confirmation finalizes the saved response snapshot, not posted answers/scores. Private keys
 * exist only inside this transaction. A stable server idempotency key makes retries return
 * the original receipt without rescoring, even after the original exam deadline.
 */
export async function submitCapstoneAttempt(db: PrismaClient, candidateId: string, input: unknown, runtime: GradingRuntime = {}): Promise<CapstoneMutationResult> {
  const parsed = submitSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "CONFIRMATION", snapshot: null };
  const data = parsed.data;
  return mutate(db, candidateId, data.attemptId, async (tx) => {
    const { a, now } = await lockedAttempt(tx, candidateId, data.attemptId);
    const current = snapshot(a, now);
    if (a.submissionKey && a.submittedAt && a.status !== "IN_PROGRESS" && a.status !== "EXPIRED") {
      if (a.status !== "FINALIZED") await enqueueWrittenGrading(tx, a.id, runtime);
      return { ok: true, code: "SUBMITTED", snapshot: snapshot(await tx.assessmentAttempt.findUniqueOrThrow({ where: { id: a.id }, select: metaSelect }), now) };
    }
    if (a.status !== "IN_PROGRESS") return { ok: false, code: a.status === "EXPIRED" ? "EXPIRED" : "LOCKED", snapshot: current };
    if (a.revision !== data.revision) return { ok: false, code: "CONFLICT", snapshot: current };
    const slots = await loadPublicSlots(tx, a);
    const incompletePositions = slots.filter((slot) => !capstoneResponseComplete(
      slot.draft, slot.rubric.criteria.map((c) => c.id), Boolean(slot.writtenPrompt),
      slot.expectedSentenceMin, slot.expectedSentenceMax,
    )).map((slot) => slot.position);
    if (incompletePositions.length) return { ok: false, code: "INCOMPLETE", snapshot: current, incompletePositions };
    // Private grading projection is confined to final submission and never shared with the public loader.
    const responses = await tx.submissionResponse.findMany({ where: { attemptId: a.id }, orderBy: { position: "asc" },
      select: { position: true, scenario: { select: { id: true, version: true, bank: true, status: true, track: true, isSyntheticFixture: true,
        answerKeyJson: true, allowedAlternativesJson: true, evidenceJson: true, rubric: { select: { id: true, version: true, criteriaJson: true } } } } } });
    const p = await tx.scoringPolicy.findUniqueOrThrow({ where: { id: a.scoringPolicyId! }, select: {
      evaluationJudgmentPoints: true, rubricApplicationPoints: true, factualVerificationPoints: true, writtenJustificationPoints: true, passingThreshold: true,
    } });
    const deterministicScore = scoreCapstoneResponses(responses.map((r) => { const { position: _position, ...answer } = slots[r.position - 1].draft; void _position;
      return { position: r.position, scenario: r.scenario, submission: { scenarioId: r.scenario.id, scenarioVersion: r.scenario.version, rubricVersion: r.scenario.rubric.version, ...answer } }; }),
      { ...p, passingThreshold: p.passingThreshold.toNumber() });
    const submittedAt = await capstoneDatabaseNow(tx);
    if (submittedAt >= a.expiresAt!) { await tx.assessmentAttempt.update({ where: { id: a.id }, data: { status: "EXPIRED", expiredAt: submittedAt } }); await enqueueWrittenGrading(tx, a.id); return { ok: false, code: "EXPIRED", snapshot: { ...current, status: "EXPIRED", serverNow: submittedAt.toISOString(), writtenGrading: "QUEUED" } }; }
    await tx.assessmentAttempt.update({ where: { id: a.id }, data: { status: "PENDING_REVIEW", submittedAt, submissionKey: `capstone:${a.id}`, deterministicScore,
      writtenScore: null, finalScore: null, passed: null, revision: { increment: 1 } } });
    if (data.integrity) await saveIntegrityCheckpoint(tx, candidateId, a.id, data.integrity, submittedAt.getTime() - a.startedAt.getTime());
    await enqueueWrittenGrading(tx, a.id, runtime);
    return { ok: true, code: "SUBMITTED", snapshot: { ...current, status: "PENDING_REVIEW", revision: a.revision + 1, serverNow: submittedAt.toISOString(), submittedAt: submittedAt.toISOString(), deterministicScore, writtenGrading: "QUEUED" } };
  });
}
