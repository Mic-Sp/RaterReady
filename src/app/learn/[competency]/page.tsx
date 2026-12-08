import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageRole } from "../../../server/auth/page-access";
import { prisma } from "../../../lib/prisma";
import { competencySchema, getCurriculumLessons, getLearningSnapshot, learningLevelSchema } from "../../../server/learning/service";
import { LessonReader } from "../lesson-reader";
import { listPracticeScenarios } from "../../../server/practice/workspace";
import { LearningActivity } from "../../components/learning-activity";
import { FoundationsNudge } from "../../components/foundations-nudge";
import { getFoundationsRecommendation } from "../../../server/learning/foundations-nudge";

export const metadata: Metadata = { title: "Generalist curriculum lesson | RaterReady" };

/** Candidate-only instruction, freely viewable at any level; no Scenario keys or assessment state are loaded. */
export default async function LessonPage({ params, searchParams }: { params: Promise<{ competency: string }>; searchParams: Promise<{ level?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const code = competencySchema.safeParse((await params).competency);
  if (!code.success) notFound();
  const profile = await getLearningSnapshot(prisma, user.id);
  const level = learningLevelSchema.safeParse((await searchParams).level ?? profile.selectedLevel);
  if (!level.success) notFound();
  const lessons = level.data === profile.selectedLevel ? profile.curriculum : await getCurriculumLessons(prisma, level.data);
  const lesson = lessons.find((item) => item.competency === code.data);
  if (!lesson) notFound();
  const completed = new Set(profile.moduleProgress.filter((item) => item.level === level.data).map((item) => item.competency));
  const catalog = await listPracticeScenarios(prisma, { level: level.data });
  const related = lesson.relatedPractice.flatMap((competency) => {
    const scenario = catalog.find((item) => item.competencies.includes(competency));
    return scenario ? [scenario] : [];
  });
  const relatedScenarios = [...new Map(related.map((item) => [item.id, item])).values()];
  const recommendation = level.data === "INTERMEDIATE" ? await getFoundationsRecommendation(prisma, user.id).catch(() => undefined) : undefined;
  return <><LessonReader lesson={lesson} lessons={lessons} completed={completed.has(code.data)} completedCount={completed.size} relatedScenarios={relatedScenarios}
    recommendation={recommendation && <FoundationsNudge userId={user.id} recommendation={recommendation} />} /><LearningActivity lesson /></>;
}
