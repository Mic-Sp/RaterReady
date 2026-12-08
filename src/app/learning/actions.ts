"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { getLevelContinuation } from "../../server/learning/progression";
import { completeLesson, getCurriculumLessons, learningLevelSchema, selectLearningLevel, skipDiagnostic, startDiagnostic } from "../../server/learning/service";

/** Candidate-only explicit placement/override. A client can select a level, never another learner. */
export async function chooseLevel(formData: FormData): Promise<void> {
  await saveLevelChoice(formData, false);
}

/** Complete the optional welcome flow with an explicit first level. Stale forms cannot alter later placement. */
export async function completeWelcomeCheckIn(formData: FormData): Promise<void> {
  await saveLevelChoice(formData, true);
}

/** Guard the account and validate a level before writing placement or refreshing learner pages. */
async function saveLevelChoice(formData: FormData, firstChoiceOnly: boolean) {
  const user = await requireCandidate();
  const level = learningLevelSchema.safeParse(formData.get("level"));
  if (!level.success) redirect("/onboarding?notice=invalid-level");
  const workflowLabRecommended = firstChoiceOnly && formData.get("workflowLabRecommended") === "true";
  const saved = await selectLearningLevel(prisma, user.id, level.data, {
    firstChoiceOnly,
    ...(workflowLabRecommended ? { workflowLabRecommended } : {}),
  });
  if (firstChoiceOnly && !saved) redirect("/dashboard");
  revalidatePath("/dashboard");
  revalidatePath("/learn");
  revalidatePath("/onboarding");
  revalidatePath("/welcome");
  revalidatePath("/practice", "layout");
  redirect("/dashboard?notice=level-saved");
}

/** Candidate-only start/resume; taking the untimed diagnostic is never a prerequisite. */
export async function beginSkillsCheck(): Promise<void> {
  const user = await requireCandidate();
  const { questionBankUpdated } = await startDiagnostic(prisma, user.id);
  revalidatePath("/diagnostic");
  redirect(questionBankUpdated ? "/diagnostic?notice=updated" : "/diagnostic");
}

/** Candidate-only skip: no answers or explanation required, and completed progress is untouched. */
export async function skipSkillsCheck(): Promise<void> {
  const user = await requireCandidate();
  const profile = await skipDiagnostic(prisma, user.id);
  if (profile.diagnosticCompleted) redirect("/diagnostic");
  revalidatePath("/dashboard");
  revalidatePath("/diagnostic");
  redirect(profile.onboardingCompletedAt ? "/dashboard?notice=diagnostic-skipped" : "/onboarding?notice=diagnostic-skipped");
}

/** Save reading progress and continue into the next published lesson or same-level practice. */
export async function markLessonComplete(formData: FormData): Promise<void> {
  const user = await requireCandidate();
  const { level, competency } = await completeLesson(prisma, user.id, formData.get("level"), formData.get("competency"));
  const lessons = await getCurriculumLessons(prisma, level);
  const next = lessons[lessons.findIndex((lesson) => lesson.competency === competency) + 1];
  revalidatePath("/dashboard");
  revalidatePath("/learn", "layout");
  if (next) redirect(`/learn/${next.competency}?level=${level}`);
  const continuation = await getLevelContinuation(prisma, user.id, level);
  if (continuation.kind === "practice") redirect(`/practice/${continuation.scenarioId}`);
  redirect(`/dashboard?notice=lesson-saved&lessonLevel=${level}`);
}

/** Advance only the guarded learner's current level once its published lessons and practice are complete. */
export async function advanceLearningLevel(formData: FormData): Promise<void> {
  const user = await requireCandidate();
  const level = learningLevelSchema.safeParse(formData.get("level"));
  if (!level.success) redirect("/dashboard");
  const nextLevel = await prisma.$transaction(async (tx) => {
    const profile = await tx.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, select: { selectedLevel: true } });
    if (profile.selectedLevel !== level.data) return null;
    const continuation = await getLevelContinuation(tx, user.id, level.data);
    if (continuation.kind !== "advance") return null;
    // A stale completion button cannot override a concurrent manual change or advance twice.
    const changed = await tx.candidateProfile.updateMany({
      where: { userId: user.id, selectedLevel: level.data }, data: { selectedLevel: continuation.nextLevel },
    });
    return changed.count === 1 ? continuation.nextLevel : null;
  });
  if (!nextLevel) redirect("/dashboard");
  for (const path of ["/dashboard", "/learn", "/practice", "/onboarding", "/welcome"]) revalidatePath(path);
  redirect(`/learn?level=${nextLevel}`);
}
