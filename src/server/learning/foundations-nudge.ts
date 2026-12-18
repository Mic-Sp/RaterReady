import "server-only";
import type { PrismaClient } from "@prisma/client";
import { mechanicalTrapPrefix } from "../../lib/practice-domains";
import { diagnosticSuggestedLevelSchema } from "../domain/diagnostic";

export type FoundationsRecommendation = "diagnostic-start" | "diagnostic-suggestion" | "review";

/** Use the guarded learner's submitted Intermediate revisions to decide whether to suggest Foundations. */
export async function getFoundationsRecommendation(db: PrismaClient, candidateId: string): Promise<FoundationsRecommendation | undefined> {
  const coreHistory = { responses: { none: { scenario: { family: { code: { startsWith: mechanicalTrapPrefix } } } } } };
  const revisions = await db.assessmentAttempt.findMany({
    where: {
      candidateId, mode: "PRACTICE", level: "INTERMEDIATE", submittedAt: { not: null },
      ...coreHistory,
      OR: [{ practiceFailureCount: { gt: 0 } }, { status: "NEEDS_REVISION" }],
    },
    take: 3,
    select: { track: true, status: true, revision: true, practiceFailureCount: true,
      responses: { where: { position: 1 }, select: { scenario: { select: { familyId: true } } } },
    },
  });
  let total = 0;
  let repeatedExercise = false;
  const failuresByExercise = new Map<string, number>();
  for (const attempt of revisions) {
    // Legacy receipts may represent multiple failed submissions. Draft revisions track edits only.
    const legacyFailures = attempt.status === "NEEDS_REVISION" ? Math.max(1, attempt.revision) : 0;
    const failures = Math.max(attempt.practiceFailureCount ?? 0, legacyFailures);
    total += failures;
    const family = attempt.responses[0]?.scenario.familyId;
    const exercise = family ? `${attempt.track}:${family}` : undefined;
    const count = failures + (exercise ? failuresByExercise.get(exercise) ?? 0 : 0);
    if (exercise) failuresByExercise.set(exercise, count);
    if (count >= 2) repeatedExercise = true;
  }
  if (!repeatedExercise && total < 3) return;

  const profile = await db.candidateProfile.findUnique({
    where: { userId: candidateId },
    select: { startedIntermediateFromDiagnostic: true, onboardingCompletedAt: true,
      diagnostic: { select: { status: true, suggestedLevel: true, completedAt: true } },
      moduleProgress: { where: { level: "FOUNDATIONS" }, take: 1, select: { id: true } },
      attempts: { where: { mode: "PRACTICE", track: "GENERALIST", level: "FOUNDATIONS", ...coreHistory }, take: 1, select: { id: true } },
    },
  }).catch(() => null);
  if (profile?.startedIntermediateFromDiagnostic) return "diagnostic-start";
  const diagnostic = profile?.diagnostic;
  // Older profiles may have a recommendation on record without evidence of their actual first choice.
  if (profile?.startedIntermediateFromDiagnostic === null && diagnostic?.status === "COMPLETED"
    && !profile.moduleProgress.length && !profile.attempts.length
    && diagnostic.completedAt && profile.onboardingCompletedAt && diagnostic.completedAt <= profile.onboardingCompletedAt
    && diagnosticSuggestedLevelSchema.parse(diagnostic.suggestedLevel) === "INTERMEDIATE") return "diagnostic-suggestion";
  return "review";
}
