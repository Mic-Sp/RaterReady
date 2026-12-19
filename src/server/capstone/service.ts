import "server-only";
import crypto from "node:crypto";
import { enqueueWrittenGrading } from "../ai/written-grading";
import { Prisma, type PrismaClient, type Competency, type ExamForm } from "@prisma/client";
import { z } from "zod";
import { calculateCapstoneDeadline, capstoneCooldownUntil, decideCapstoneReadiness, isCapstoneExpired, type CapstoneReadinessKind } from "../domain/capstone-timer";
import { capstoneDatabaseNow as databaseNow, lockCapstoneCandidate } from "./clock";
import type { FinalizedCapstoneResult } from "../../lib/capstone-results";
import { appealSelect, appealOrder } from "../appeals/projection";
import { generalistCompetencyOrder as competencies } from "../../lib/generalist-competencies";
import { capstonePracticeProgress } from "../domain/capstone-practice";
import { corePracticeFamily } from "../../lib/practice-domains";
import { listPracticeScenarios } from "../practice/workspace";
import { effectiveResult } from "../domain/effective-result";

const blueprintCode = "demo-generalist-capstone";
// Only allocation metadata is read. This lifecycle module never selects prompts, responses, keys, alternatives or explanations.
const blueprintSelect = {
  id: true, form: true, version: true, status: true, scoringPolicyId: true, baseDurationSeconds: true,
  retakeCooldownHours: true, requireGeneralistPractice: true, independentWorkPolicyVersion: true, independentWorkRulesJson: true,
  scoringPolicy: { select: { id: true, version: true, evaluationJudgmentPoints: true, rubricApplicationPoints: true,
    factualVerificationPoints: true, writtenJustificationPoints: true, passingThreshold: true } },
  slots: { orderBy: { position: "asc" }, select: { position: true, competency: true, writtenPrompt: true,
    pool: { select: { scenario: { select: { id: true, familyId: true, bank: true, track: true, status: true, isSyntheticFixture: true, competencies: true } } }, orderBy: { scenarioId: "asc" } } } },
} as const satisfies Prisma.CapstoneBlueprintSelect;
type Blueprint = Prisma.CapstoneBlueprintGetPayload<{ select: typeof blueprintSelect }>;
const attemptSelect = { id: true, status: true, startedAt: true, expiresAt: true, expiredAt: true, appliedTimeMultiplier: true,
  independentWorkAcknowledgedAt: true, independentWorkPolicyVersion: true, capstoneBlueprintId: true, scoringPolicyId: true, finalizedAt: true, passed: true,
  deterministicScore: true, writtenScore: true, finalScore: true,
  appeals: { select: appealSelect, orderBy: [...appealOrder] },
  reviewCase: { select: { status: true, finalizedAt: true, owner: { select: { accountCode: true } } } },
  capstoneBlueprint: { select: { form: true, retakeCooldownHours: true } } } as const satisfies Prisma.AssessmentAttemptSelect;
type Attempt = Prisma.AssessmentAttemptGetPayload<{ select: typeof attemptSelect }>;

export type CapstoneReadiness = {
  form: ExamForm; remediation: "NEEDED" | "COMPLETE" | null;
  kind: CapstoneReadinessKind; serverNow: string; timeMultiplier: number; grantedSeconds: number | null;
  practice: ReturnType<typeof capstonePracticeProgress>; practiceSubmissionCounts: Record<Competency, number>;
  remainingForms: number; cooldownUntil: string | null;
  blueprint: { id: string; version: number; baseDurationSeconds: number; retakeCooldownHours: number;
    requireGeneralistPractice: boolean; questionCount: number; writtenPromptCount: number; independentWorkPolicyVersion: string; rules: string[];
    scoringPolicy: { version: number; passingThreshold: number; judgment?: number; rubric?: number; verification?: number; written?: number } } | null;
  attempt: { id: string; status: string; startedAt: string; expiresAt: string; acknowledgedAt: string; appliedTimeMultiplier: number;
    remainingSeconds: number; blueprintVersion: number; scoringPolicyVersion: number } | null;
  lastExpiredAt: string | null;
  latestFinalized?: (FinalizedCapstoneResult & { form: ExamForm }) | null;
  earlierFormA: Pick<FinalizedCapstoneResult, "attemptId" | "finalScore"> | null;
};

/** Safe action failure categories; no database or private scenario content is reflected to a learner. */
export class CapstonePolicyError extends Error {
  constructor(public readonly reason: CapstoneReadinessKind | "ACKNOWLEDGMENT" | "STALE_POLICY") {
    super(reason === "ACKNOWLEDGMENT" ? "Read and acknowledge the Independent-Work Policy before starting."
      : reason === "EMAIL_UNVERIFIED" ? "Verify your email before starting a timed Generalist Qualification Exam. Learning and untimed practice remain available."
      : reason === "STALE_POLICY" ? "The exam policy changed. Reload this page and read the current policy."
      : "You can’t start a new exam right now. Reload this page to see your eligibility.");
    this.name = "CapstonePolicyError";
  }
}

/** Validate published pins before allocation, so malformed configuration fails closed rather than creating a broken exam. */
function validBlueprint(blueprint: Blueprint): boolean {
  const p = blueprint.scoringPolicy;
  return ["PUBLISHED", "RETIRED"].includes(blueprint.status) && blueprint.slots.length === 6
    && blueprint.slots.every((slot, index) => slot.position === index + 1 && slot.competency === competencies[index] && slot.pool.length > 0
      && slot.pool.every(({ scenario }) => scenario.bank === "CAPSTONE" && scenario.track === "GENERALIST" && scenario.status === "PUBLISHED"
        && scenario.isSyntheticFixture && scenario.competencies.includes(slot.competency)))
    && blueprint.slots.filter((slot) => slot.writtenPrompt !== null).length === 3
    && p.evaluationJudgmentPoints === 40 && p.rubricApplicationPoints === 30 && p.factualVerificationPoints === 25
    && p.writtenJustificationPoints === 5 && p.passingThreshold.toNumber() === 85;
}

/** Closed DTO conversion: pool membership and even unsubmitted question text stay on the server. */
function publicBlueprint(b: Blueprint, includeWeights: boolean): NonNullable<CapstoneReadiness["blueprint"]> {
  const p = b.scoringPolicy;
  return { id: b.id, version: b.version, baseDurationSeconds: b.baseDurationSeconds, retakeCooldownHours: b.retakeCooldownHours,
    requireGeneralistPractice: b.requireGeneralistPractice, questionCount: b.slots.length, writtenPromptCount: b.slots.filter((slot) => slot.writtenPrompt).length,
    independentWorkPolicyVersion: b.independentWorkPolicyVersion, rules: z.array(z.string().min(1)).min(1).parse(b.independentWorkRulesJson),
    scoringPolicy: { version: p.version, passingThreshold: p.passingThreshold.toNumber(), ...(includeWeights && { judgment: p.evaluationJudgmentPoints,
      rubric: p.rubricApplicationPoints, verification: p.factualVerificationPoints, written: p.writtenJustificationPoints }) } };
}

/** Existing attempts retain their original multiplier and deadline even when profile settings or the current blueprint change. */
function publicAttempt(a: Attempt, b: Blueprint, now: Date): NonNullable<CapstoneReadiness["attempt"]> {
  return { id: a.id, status: a.status, startedAt: a.startedAt.toISOString(), expiresAt: a.expiresAt!.toISOString(),
    acknowledgedAt: a.independentWorkAcknowledgedAt!.toISOString(), appliedTimeMultiplier: a.appliedTimeMultiplier,
    remainingSeconds: Math.max(0, Math.ceil((a.expiresAt!.getTime() - now.getTime()) / 1000)), blueprintVersion: b.version, scoringPolicyVersion: b.scoringPolicy.version };
}

/** Lock order is shared by start/read/resume. Expiry writes commit even when a later start is denied by cooldown. */
async function loadLockedState(tx: Prisma.TransactionClient, candidateId: string) {
  const profile = await lockCapstoneCandidate(tx, candidateId);
  const now = await databaseNow(tx);
  const expiring = await tx.assessmentAttempt.findMany({ where: { candidateId, mode: "CAPSTONE", track: "GENERALIST", capstoneBlueprintId: { not: null }, status: "IN_PROGRESS", expiresAt: { lte: now } }, select: { id: true } });
  await tx.assessmentAttempt.updateMany({ where: { candidateId, mode: "CAPSTONE", status: "IN_PROGRESS", expiresAt: { lte: now } }, data: { status: "EXPIRED", expiredAt: now } });
  for (const attempt of expiring) await enqueueWrittenGrading(tx, attempt.id);
  const records = await tx.assessmentAttempt.findMany({ where: { candidateId, mode: "CAPSTONE", track: "GENERALIST" }, orderBy: { startedAt: "desc" }, select: attemptSelect });
  // All readiness/pass/cooldown decisions use resolved revisions; the original stored grade remains immutable evidence.
  const attempts = records.map((a) => { const result = effectiveResult(a); return a.status === "FINALIZED" ? { ...a,
    deterministicScore: result.deterministicScore === null ? null : new Prisma.Decimal(result.deterministicScore),
    writtenScore: result.writtenScore === null ? null : new Prisma.Decimal(result.writtenScore), finalScore: result.finalScore === null ? null : new Prisma.Decimal(result.finalScore), passed: result.passed } : a; });
  const active = attempts.find((a) => a.status === "IN_PROGRESS" && a.expiresAt && !isCapstoneExpired(a.expiresAt, now));
  const pending = attempts.find((a) => ["SUBMITTED", "GRADING", "PENDING_REVIEW"].includes(a.status));
  const passed = attempts.find((a) => a.status === "FINALIZED" && a.passed);
  const lastFormA = attempts.find((a) => a.status === "FINALIZED" && (a.capstoneBlueprint?.form ?? "A") === "A");
  const failedA = lastFormA?.finalScore?.lt(85) ? lastFormA : null;
  // Only the owner's finalized review starts the remediation window. Unreviewed history cannot grant a retake.
  const reviewedAt = failedA?.reviewCase?.status === "FINALIZED" && failedA.reviewCase.owner?.accountCode === "admin-michael"
    ? failedA.reviewCase.finalizedAt : null;
  const usedFormB = attempts.some((a) => a.capstoneBlueprint?.form === "B");
  const pinned = active ?? pending ?? passed;
  const form = pinned?.capstoneBlueprint?.form ?? (reviewedAt || usedFormB ? "B" : "A");
  const blueprint = pinned?.capstoneBlueprintId
    ? await tx.capstoneBlueprint.findUnique({ where: { id: pinned.capstoneBlueprintId }, select: blueprintSelect })
    : await tx.capstoneBlueprint.findFirst({ where: { code: blueprintCode, form, status: "PUBLISHED", track: "GENERALIST", isSyntheticFixture: true }, orderBy: { version: "desc" }, select: blueprintSelect });
  // Only accepted core Generalist practice counts toward Form A depth or Form B remediation.
  const [practice, catalog, diagnostic] = await Promise.all([
    tx.submissionResponse.findMany({ where: { attempt: { candidateId, mode: "PRACTICE", track: "GENERALIST", status: { in: ["SUBMITTED", "FINALIZED"] } },
      scenario: { bank: "PRACTICE", track: "GENERALIST", isSyntheticFixture: true, family: corePracticeFamily } },
    select: { attempt: { select: { submittedAt: true } }, scenario: { select: { competencies: true, difficulty: true, family: { select: { code: true } } } } } }),
    listPracticeScenarios(tx),
    tx.diagnosticSession.findUnique({ where: { candidateId }, select: { status: true, suggestedLevel: true, completedAt: true } }),
  ]);
  const practiceReadiness = capstonePracticeProgress(catalog, practice.map(({ scenario }) => scenario), diagnostic);
  const practiceSubmissionCounts = { G1: 0, G2: 0, G3: 0, G4: 0, G5: 0, G6: 0 };
  for (const response of practice) {
    for (const code of new Set(response.scenario.competencies)) practiceSubmissionCounts[code]++;
  }
  let remediation: CapstoneReadiness["remediation"] = null;
  if (reviewedAt && form === "B" && !usedFormB) {
    const practicedAfterReview = practice.some(({ attempt }) => attempt.submittedAt && attempt.submittedAt > reviewedAt);
    remediation = practicedAfterReview ? "COMPLETE" : "NEEDED";
  }
  const exposures = await tx.scenarioExposure.findMany({ where: { candidateId }, select: { familyId: true } });
  const used = new Set(exposures.map((row) => row.familyId));
  const available = blueprint?.slots.map((slot) => ({ position: slot.position, scenarios: slot.pool.map((item) => item.scenario).filter((s) => !used.has(s.familyId)) })) ?? [];
  const remainingForms = !(form === "B" && usedFormB) && available.length === 6 ? Math.min(...available.map((slot) => new Set(slot.scenarios.map((s) => s.familyId)).size)) : 0;
  const cooldown = capstoneCooldownUntil(attempts.map((a) => ({ ...a, cooldownHours: a.capstoneBlueprint?.retakeCooldownHours ?? blueprint?.retakeCooldownHours ?? 48 })), now);
  const finalized = attempts.find((a) => a.status === "FINALIZED" && a.finalizedAt && a.deterministicScore !== null && a.writtenScore !== null && a.finalScore !== null && a.passed !== null);
  const view: CapstoneReadiness = { form, remediation, kind: "UNAVAILABLE", serverNow: now.toISOString(), timeMultiplier: profile.timeMultiplier, grantedSeconds: null,
    practice: practiceReadiness, practiceSubmissionCounts, remainingForms, cooldownUntil: cooldown?.toISOString() ?? null,
    blueprint: null, attempt: null, lastExpiredAt: attempts.find((a) => a.status === "EXPIRED")?.expiresAt?.toISOString() ?? null,
    earlierFormA: finalized?.capstoneBlueprint?.form === "B" && lastFormA?.finalScore
      ? { attemptId: lastFormA.id, finalScore: lastFormA.finalScore.toNumber() } : null,
    latestFinalized: finalized ? { form: finalized.capstoneBlueprint?.form ?? "A", attemptId: finalized.id, deterministicScore: finalized.deterministicScore!.toNumber(), writtenScore: finalized.writtenScore!.toNumber(),
      finalScore: finalized.finalScore!.toNumber(), passed: finalized.passed!, finalizedAt: finalized.finalizedAt!.toISOString(),
      retakeAvailableAfter: finalized.passed || finalized.capstoneBlueprint?.form === "B" ? null : new Date(finalized.finalizedAt!.getTime() + (finalized.capstoneBlueprint?.retakeCooldownHours ?? 48) * 3600000).toISOString() } : null };
  if (blueprint && validBlueprint(blueprint) && (!active || (active.capstoneBlueprintId === blueprint.id && active.scoringPolicyId === blueprint.scoringPolicyId))) {
    try {
      view.blueprint = publicBlueprint(blueprint, !active);
      const multiplier = active?.appliedTimeMultiplier ?? profile.timeMultiplier;
      view.grantedSeconds = (calculateCapstoneDeadline(now, blueprint.baseDurationSeconds, multiplier).getTime() - now.getTime()) / 1000;
      view.kind = decideCapstoneReadiness({ active: Boolean(active), pendingReview: Boolean(pending || (!passed && failedA && !reviewedAt)),
        passed: Boolean(passed), usedRetake: usedFormB, needsRemediation: remediation === "NEEDED", cooldown: Boolean(cooldown),
        missingPractice: form === "A" && blueprint.requireGeneralistPractice && view.practice.missing.length > 0, remainingForms });
      if (active?.capstoneBlueprintId) view.attempt = publicAttempt(active, blueprint, now);
    } catch { view.kind = "UNAVAILABLE"; view.blueprint = null; view.attempt = null; }
  }
  // Verification gates NEW live timed attempts only. Existing timers remain resumable;
  // synthetic demo accounts keep their pre-verified behavior and all other policies remain pinned.
  if (!active && !profile.user.isSyntheticFixture && !profile.user.emailVerifiedAt) view.kind = "EMAIL_UNVERIFIED";
  return { view, blueprint, available, profile };
}

/** Candidate-authorized DAL: each read/resume lazily persists expiry under a database row lock; returns metadata only. */
export async function getCapstoneReadiness(db: PrismaClient, candidateId: string): Promise<CapstoneReadiness> {
  return db.$transaction(async (tx) => (await loadLockedState(tx, candidateId)).view, { timeout: 15000 });
}

const startSchema = z.object({ acknowledged: z.literal(true), blueprintId: z.string().min(1), blueprintVersion: z.number().int().positive(),
  scoringPolicyVersion: z.number().int().positive(), independentWorkPolicyVersion: z.string().min(1) }).strict();

/**
 * Candidate-authorized DAL. Reserve fresh families, pinned blank responses and one server deadline atomically.
 * Duplicate starts return the same active attempt; neither a retry nor resume resets the timer or acknowledgment.
 */
export async function startCapstoneAttempt(db: PrismaClient, candidateId: string, input: unknown): Promise<CapstoneReadiness> {
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) throw new CapstonePolicyError("ACKNOWLEDGMENT");
  const outcome = await db.$transaction(async (tx) => {
    const state = await loadLockedState(tx, candidateId);
    const { view, blueprint } = state;
    if (view.kind === "EMAIL_UNVERIFIED") return { view, error: "EMAIL_UNVERIFIED" as const };
    if (!blueprint || !view.blueprint || parsed.data.blueprintId !== blueprint.id || parsed.data.blueprintVersion !== blueprint.version
      || parsed.data.scoringPolicyVersion !== blueprint.scoringPolicy.version || parsed.data.independentWorkPolicyVersion !== blueprint.independentWorkPolicyVersion) {
      return { view, error: "STALE_POLICY" as const };
    }
    if (view.kind === "ACTIVE") return { view, error: null };
    if (view.kind !== "READY") return { view, error: view.kind };
    const startedAt = await databaseNow(tx);
    const expiresAt = calculateCapstoneDeadline(startedAt, blueprint.baseDurationSeconds, state.profile.timeMultiplier);
    // READY guarantees nonempty pools after family exclusion. Only a new attempt draws.
    const assigned = state.available.map(({ position, scenarios }) => ({
      position, scenario: scenarios[crypto.randomInt(scenarios.length)],
    }));
    if (new Set(assigned.map((item) => item.scenario.familyId)).size !== 6) return { view, error: "UNAVAILABLE" as const };
    const attempt = await tx.assessmentAttempt.create({ data: { candidateId, mode: "CAPSTONE", track: "GENERALIST", level: state.profile.selectedLevel,
      status: "IN_PROGRESS", capstoneBlueprintId: blueprint.id, scoringPolicyId: blueprint.scoringPolicyId, startedAt, expiresAt,
      independentWorkAcknowledgedAt: startedAt, independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion, appliedTimeMultiplier: state.profile.timeMultiplier }, select: attemptSelect });
    await tx.submissionResponse.createMany({ data: assigned.map((item) => ({ attemptId: attempt.id, scenarioId: item.scenario.id, position: item.position })) });
    await tx.scenarioExposure.createMany({ data: assigned.map((item) => ({ candidateId, familyId: item.scenario.familyId, firstSeenAt: startedAt })) });
    return { view: { ...view, kind: "ACTIVE" as const, remediation: null, blueprint: publicBlueprint(blueprint, false), serverNow: startedAt.toISOString(), remainingForms: Math.max(0, view.remainingForms - 1), attempt: publicAttempt(attempt, blueprint, startedAt) }, error: null };
  }, { timeout: 15000 });
  // Expected denials happen after the transaction commits, preserving automatic expiry observations.
  if (outcome.error) throw new CapstonePolicyError(outcome.error);
  return outcome.view;
}

/** Resume only this learner's active unexpired attempt. There is no client-supplied attempt ID, clock or deadline. */
export async function resumeCapstoneAttempt(db: PrismaClient, candidateId: string): Promise<CapstoneReadiness> {
  const view = await getCapstoneReadiness(db, candidateId);
  if (view.kind !== "ACTIVE") throw new CapstonePolicyError(view.kind);
  return view;
}
