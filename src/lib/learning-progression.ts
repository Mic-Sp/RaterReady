import type { Competency, LearningLevel } from "@prisma/client";

export const nextLearningLevel = {
  FOUNDATIONS: "INTERMEDIATE",
  INTERMEDIATE: "ADVANCED",
  ADVANCED: null,
} as const satisfies Record<LearningLevel, LearningLevel | null>;

export type LevelContinuation =
  | { kind: "practice"; scenarioId: string; level: LearningLevel }
  | { kind: "lesson"; competency: Competency; level: LearningLevel }
  | { kind: "advance"; level: LearningLevel; nextLevel: LearningLevel }
  | { kind: "exam" }
  | { kind: "unavailable"; level: LearningLevel };

/** Pick the first remaining exercise in competency order, consistently within one difficulty. */
export function nextUnpracticedScenario<T extends { id: string; title: string; difficulty: LearningLevel; competencies: readonly Competency[] }>(
  catalog: readonly T[], level: LearningLevel, submitted: ReadonlySet<string>,
) {
  return catalog.filter((item) => item.difficulty === level && !submitted.has(item.id)).sort((a, b) =>
    (a.competencies[0] ?? "").localeCompare(b.competencies[0] ?? "") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))[0];
}
