import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { redirect } from "next/navigation";
import { prisma } from "../../lib/prisma";
import { getCurriculumLessons, getLearningSnapshot, learningLevelSchema } from "../../server/learning/service";
import { learningLevels } from "../../lib/learning-content";
import { LearningDashboard } from "./learning-dashboard";
import { getCapstoneReadiness } from "../../server/capstone/service";
import { listCandidateCredentials } from "../../server/credentials/service";
import { getCandidateOpportunities } from "../../server/opportunities/service";

export const metadata: Metadata = { title: "Candidate dashboard | RaterReady" };

/** Candidate-only Server Component; authorize before rendering identity or any dashboard content. */
export default async function CandidateDashboardPage({ searchParams }: { searchParams: Promise<{ notice?: string; lessonLevel?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const profile = await getLearningSnapshot(prisma, user.id);
  if (!profile.onboardingCompletedAt) redirect("/onboarding");
  const { notice, lessonLevel } = await searchParams;
  const savedLevel = learningLevelSchema.safeParse(lessonLevel);
  let readingSummary: string | undefined;
  // Show progress for a browsed level while recommendations continue to use the selected level.
  if (notice === "lesson-saved" && savedLevel.success && savedLevel.data !== profile.selectedLevel) {
    const lessons = await getCurriculumLessons(prisma, savedLevel.data);
    const completed = new Set(profile.moduleProgress.filter((item) => item.level === savedLevel.data).map((item) => item.competency));
    const title = learningLevels.find((item) => item.code === savedLevel.data)!.title;
    readingSummary = `${title} · ${lessons.filter((lesson) => completed.has(lesson.competency)).length} of ${lessons.length} lessons marked complete.`;
  }
  const readiness = await getCapstoneReadiness(prisma, user.id);
  const credentials = await listCandidateCredentials(prisma);
  const opportunities = await getCandidateOpportunities(prisma, false);
  return <LearningDashboard user={user} profile={profile} notice={notice} readingSummary={readingSummary} readiness={readiness} credentials={credentials} opportunities={opportunities} />;
}
