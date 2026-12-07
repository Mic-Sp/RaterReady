import type { Competency, DiagnosticStatus, LearningLevel } from "@prisma/client";
import { generalistCompetencyOrder } from "../../lib/generalist-competencies";

type PracticeScenario = { difficulty: LearningLevel; competencies: readonly Competency[]; family: { code: string } };
type PracticeRecord = Pick<PracticeScenario, "difficulty" | "family">;
type Placement = { status: DiagnosticStatus; completedAt: Date | null; suggestedLevel: LearningLevel | null };

/** Count accepted catalog scenarios once per family and difficulty, then evaluate the Form A practice requirement. */
export function capstonePracticeProgress(catalog: readonly PracticeScenario[], accepted: readonly PracticeRecord[], diagnostic: Placement | null) {
  const placement = diagnostic?.status === "COMPLETED" && diagnostic.completedAt ? diagnostic.suggestedLevel : null;
  const accelerated = placement === "INTERMEDIATE" || placement === "ADVANCED";
  // Keep same-level historical completions. A version from a different level belongs to its original exercise.
  const submitted = new Set(accepted.map(({ difficulty, family }) => `${difficulty}:${family.code}`));
  const practiced = catalog.filter(({ difficulty, family }) => submitted.has(`${difficulty}:${family.code}`));
  const completedSkills = new Set(practiced.map(({ difficulty, competencies }) => `${difficulty}:${competencies[0]}`));
  const missing = generalistCompetencyOrder.flatMap(competency => {
    const hasIntermediate = completedSkills.has(`INTERMEDIATE:${competency}`);
    if (accelerated) return hasIntermediate || completedSkills.has(`ADVANCED:${competency}`) ? [] : [{ competency, level: "INTERMEDIATE" as const }];
    return (["FOUNDATIONS", "INTERMEDIATE"] as const)
      .filter(level => !completedSkills.has(`${level}:${competency}`)).map(level => ({ competency, level }));
  });
  const required = generalistCompetencyOrder.length * (accelerated ? 1 : 2);
  return { placement, accelerated, total: catalog.length, practiced: practiced.length,
    required, completed: required - missing.length, missing };
}
