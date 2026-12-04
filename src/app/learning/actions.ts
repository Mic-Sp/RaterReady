"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { completeLesson, getCurriculumLessons, learningLevelSchema, selectLearningLevel, skipDiagnostic, startDiagnostic } from "../../server/learning/service";

/** Candidate-only explicit placement/override. A client can select a level, never another learner. */
export async function chooseLevel(formData: FormData): Promise<void> {
  const user = await requireCandidate();
  const level = learningLevelSchema.safeParse(formData.get("level"));
  if (!level.success) redirect("/onboarding?notice=invalid-level");
  await selectLearningLevel(prisma, user.id, level.data);
  revalidatePath("/dashboard");
  revalidatePath("/onboarding");
  revalidatePath("/welcome");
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
  revalidatePath("/dashboard");
  revalidatePath("/diagnostic");
  redirect(profile.onboardingCompletedAt ? "/dashboard?notice=diagnostic-skipped" : "/onboarding?notice=diagnostic-skipped");
}

/** Save reading progress only and redirect within the published curriculum for that level. */
export async function markLessonComplete(formData: FormData): Promise<void> {
  const user = await requireCandidate();
  const { level, competency } = await completeLesson(prisma, user.id, formData.get("level"), formData.get("competency"));
  const lessons = await getCurriculumLessons(prisma, level);
  const next = lessons[lessons.findIndex((lesson) => lesson.competency === competency) + 1];
  revalidatePath("/dashboard");
  revalidatePath("/learn", "layout");
  redirect(next ? `/learn/${next.competency}?level=${level}` : `/dashboard?notice=lesson-saved&lessonLevel=${level}`);
}
