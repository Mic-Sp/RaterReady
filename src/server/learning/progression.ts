import "server-only";
import type { LearningLevel, Prisma } from "@prisma/client";
import { nextLearningLevel, nextUnpracticedScenario, type LevelContinuation } from "../../lib/learning-progression";
import { listGeneralistCatalogActivity, listPracticeScenarios } from "../practice/workspace";

/** Recommend a published exercise or unfinished lesson. Completing both is required for the guided level transition. */
export async function getLevelContinuation(db: Prisma.TransactionClient, candidateId: string, level: LearningLevel): Promise<LevelContinuation> {
  const catalog = await listPracticeScenarios(db, { level });
  const activity = await listGeneralistCatalogActivity(db, candidateId, catalog);
  const practice = nextUnpracticedScenario(catalog, level, activity.submittedScenarioIds);
  if (practice) return { kind: "practice", scenarioId: practice.id, level };

  const [lessons, progress] = await Promise.all([
    db.curriculumLesson.findMany({ where: { level }, orderBy: { competency: "asc" }, select: { competency: true } }),
    db.moduleProgress.findMany({ where: { candidateId, level }, select: { competency: true } }),
  ]);
  const completed = new Set(progress.map(({ competency }) => competency));
  const lesson = lessons.find(({ competency }) => !completed.has(competency));
  if (lesson) return { kind: "lesson", competency: lesson.competency, level };
  if (!catalog.length || !lessons.length) return { kind: "unavailable", level };
  const nextLevel = nextLearningLevel[level];
  return nextLevel ? { kind: "advance", level, nextLevel } : { kind: "exam" };
}

/** Compute post-practice recommendations from the saved active level, even after browsing another difficulty. */
export async function getActiveLevelContinuation(db: Prisma.TransactionClient, candidateId: string) {
  const { selectedLevel } = await db.candidateProfile.findUniqueOrThrow({ where: { userId: candidateId }, select: { selectedLevel: true } });
  return getLevelContinuation(db, candidateId, selectedLevel);
}
