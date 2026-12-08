import type { LearningLevel } from "@prisma/client";
import { learningLevels } from "../../lib/learning-content";
import { diagnosticSuggestedLevelSchema } from "../../server/domain/diagnostic";
import { StatusBadge } from "../components/status-badge";

/** Show the saved advisory outcome as a non-interactive completion status. */
export function CompletedSkillsCheck({ suggestedLevel }: { suggestedLevel: LearningLevel | null }) {
  const suggestion = diagnosticSuggestedLevelSchema.parse(suggestedLevel);
  const level = learningLevels.find(({ code }) => code === suggestion);
  return <p><StatusBadge tone="success">Completed</StatusBadge>{level && <> · Suggested starting level is {level.title}.</>}</p>;
}
