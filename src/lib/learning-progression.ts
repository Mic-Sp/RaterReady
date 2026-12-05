import type { Competency, LearningLevel } from "@prisma/client";
import { generalistCompetencyOrder } from "./generalist-competencies";

const difficultyOrder = { FOUNDATIONS: 0, INTERMEDIATE: 1, ADVANCED: 2 } satisfies Record<LearningLevel, number>;
type GeneralistScenario = { id: string; difficulty: LearningLevel; competencies: readonly Competency[] };

function primaryCompetencyRank({ competencies }: GeneralistScenario) {
  return competencies.length ? generalistCompetencyOrder.indexOf(competencies[0]) : generalistCompetencyOrder.length;
}

/** Sort tiers in progression order and group scenarios by their primary displayed competency. */
export function compareGeneralistScenarios(a: GeneralistScenario, b: GeneralistScenario) {
  return difficultyOrder[a.difficulty] - difficultyOrder[b.difficulty]
    || primaryCompetencyRank(a) - primaryCompetencyRank(b) || a.id.localeCompare(b.id);
}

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
export function nextUnpracticedScenario<T extends GeneralistScenario>(
  catalog: readonly T[], level: LearningLevel, submitted: ReadonlySet<string>,
) {
  return catalog.filter((item) => item.difficulty === level && !submitted.has(item.id)).sort(compareGeneralistScenarios)[0];
}
