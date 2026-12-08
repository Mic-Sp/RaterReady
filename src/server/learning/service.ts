import "server-only";
import type { Competency, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { diagnosticAnswersSchema, diagnosticVersion, evaluateDiagnostic } from "../domain/diagnostic";
import { curriculumContentSchema } from "../../lib/curriculum";

export const learningLevelSchema = z.enum(["FOUNDATIONS", "INTERMEDIATE", "ADVANCED"]);
export const competencySchema = z.enum(["G1", "G2", "G3", "G4", "G5", "G6"]);

/** Read only the guarded learner's profile, independent completion records and advisory selections. */
export async function getLearningSnapshot(db: PrismaClient, candidateId: string) {
  const profile = await db.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, include: {
    moduleProgress: true, diagnostic: true, practiceProgress: true,
  } });
  return { ...profile, curriculum: await getCurriculumLessons(db, profile.selectedLevel) };
}

/** Read validated public instruction in stable slot order; never query Scenario or secure grading data. */
export async function getCurriculumLessons(db: PrismaClient, input: unknown) {
  const level = learningLevelSchema.parse(input);
  const rows = await db.curriculumLesson.findMany({ where: { level }, orderBy: { competency: "asc" } });
  return rows.map(({ competency, contentJson }) => ({ level, competency, ...curriculumContentSchema.parse(contentJson) }));
}

/** Save an explicit level choice and atomically close onboarding. Welcome submissions can only make the first choice. */
export async function selectLearningLevel(db: PrismaClient, candidateId: string, input: unknown, options?: {
  firstChoiceOnly?: boolean;
  workflowLabRecommended?: boolean;
}) {
  const selectedLevel = learningLevelSchema.parse(input);
  return db.$transaction(async (tx) => {
    const profile = await tx.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, select: { onboardingCompletedAt: true } });
    if (!profile.onboardingCompletedAt) {
      const startedIntermediateFromDiagnostic = selectedLevel === "INTERMEDIATE" && Boolean(await tx.candidateProfile.findFirst({
        where: {
          userId: candidateId,
          diagnostic: { is: { status: "COMPLETED", suggestedLevel: { in: ["INTERMEDIATE", "ADVANCED"] } } },
          moduleProgress: { none: { level: "FOUNDATIONS" } },
          attempts: { none: { mode: "PRACTICE", track: "GENERALIST", level: "FOUNDATIONS" } },
        },
        select: { userId: true },
      }));
      // Only the first choice records the starting path and its optional recommendation.
      const firstChoice = await tx.candidateProfile.updateMany({
        where: { userId: candidateId, onboardingCompletedAt: null },
        data: {
          selectedLevel, onboardingCompletedAt: new Date(), startedIntermediateFromDiagnostic,
          workflowLabRecommended: options?.firstChoiceOnly === true && options.workflowLabRecommended === true,
        },
      });
      if (firstChoice.count) return tx.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId } });
    }
    if (options?.firstChoiceOnly) return null;
    return tx.candidateProfile.update({ where: { userId: candidateId }, data: { selectedLevel } });
  });
}

/** Idempotent, self-marked reference-lesson completion; not a practice score or readiness certification. */
export async function completeLesson(db: PrismaClient, candidateId: string, level: unknown, code: unknown) {
  const parsedLevel = learningLevelSchema.parse(level);
  const competency = competencySchema.parse(code);
  // A valid enum alone must not create progress for a lesson that has not been published by seeding.
  await db.curriculumLesson.findUniqueOrThrow({ where: { level_competency: { level: parsedLevel, competency } }, select: { competency: true } });
  return db.moduleProgress.upsert({
    where: { candidateId_competency_level: { candidateId, competency, level: parsedLevel } },
    create: { candidateId, competency, level: parsedLevel }, update: {},
  });
}

/** Resume current selections or start a fresh draft for the new question bank. Completed feedback stays immutable. */
export async function startDiagnostic(db: PrismaClient, candidateId: string) {
  return db.$transaction(async (tx) => {
    const existing = await tx.diagnosticSession.findUnique({ where: { candidateId } });
    if (existing?.status === "COMPLETED") return { ...existing, questionBankUpdated: false };
    const questionBankUpdated = existing !== null && existing.version !== diagnosticVersion;
    // The option indices identify different answers in the new bank. Bump the revision to invalidate old tabs.
    const session = await tx.diagnosticSession.upsert({ where: { candidateId }, create: { candidateId, version: diagnosticVersion },
      update: { status: "IN_PROGRESS", revision: { increment: 1 }, ...(questionBankUpdated ? { version: diagnosticVersion, answersJson: {} } : {}) } });
    await tx.candidateProfile.update({ where: { userId: candidateId }, data: { diagnosticStatus: "IN_PROGRESS" } });
    return { ...session, questionBankUpdated };
  }, { isolationLevel: "Serializable" });
}

/** Skip before or during questions without explanation, penalty, lost lessons or level changes. */
export async function skipDiagnostic(db: PrismaClient, candidateId: string) {
  return db.$transaction(async (tx) => {
    const session = await tx.diagnosticSession.findUnique({ where: { candidateId } });
    if (session?.status !== "COMPLETED") {
      await tx.diagnosticSession.upsert({ where: { candidateId }, create: { candidateId, version: diagnosticVersion, status: "SKIPPED" },
        update: { status: "SKIPPED", revision: { increment: 1 } } });
      await tx.candidateProfile.update({ where: { userId: candidateId }, data: { diagnosticStatus: "SKIPPED" } });
    }
    const profile = await tx.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId } });
    return { ...profile, diagnosticCompleted: session?.status === "COMPLETED" };
  }, { isolationLevel: "Serializable" });
}

/** A completed diagnostic can only be viewed, including from stale tabs. */
export class DiagnosticAlreadyCompletedError extends Error {
  constructor() { super("This skills check is already complete."); this.name = "DiagnosticAlreadyCompletedError"; }
}

/** Save bounded selections with optimistic concurrency; completion writes advisory feedback only. */
export async function saveDiagnostic(db: PrismaClient, candidateId: string, input: unknown, revision: number, finish: boolean) {
  const answers = diagnosticAnswersSchema.parse(input);
  z.number().int().nonnegative().parse(revision);
  const feedback = evaluateDiagnostic(answers);
  if (finish && feedback.answeredCount === 0) throw new Error("Choose a response or skip the check.");
  return db.$transaction(async (tx) => {
    const changed = await tx.diagnosticSession.updateMany({ where: { candidateId, revision, status: "IN_PROGRESS", version: diagnosticVersion },
      data: { answersJson: answers, revision: { increment: 1 }, ...(finish ? { status: "COMPLETED", feedbackJson: feedback, suggestedLevel: feedback.suggestedLevel, completedAt: new Date() } : {}) } });
    if (changed.count !== 1) {
      const session = await tx.diagnosticSession.findUnique({ where: { candidateId }, select: { status: true } });
      if (session?.status === "COMPLETED") throw new DiagnosticAlreadyCompletedError();
      throw new Error("The skills check changed. Reload it before saving.");
    }
    if (finish) await tx.candidateProfile.update({ where: { userId: candidateId }, data: { diagnosticStatus: "COMPLETED" } });
    return feedback;
  });
}

/** Find the next unfinished lesson at a chosen level; earlier-level completions remain independent. */
export function nextLesson(progress: { competency: Competency; level: string }[], level: string): Competency {
  return (["G1", "G2", "G3", "G4", "G5", "G6"] as const).find((code) => !progress.some((item) => item.level === level && item.competency === code)) ?? "G1";
}
