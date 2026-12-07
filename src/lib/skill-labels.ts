import type { Competency } from "@prisma/client";
import { generalistCompetencyOrder } from "./generalist-competencies";
import { technicalPreviewCompetencies, type TechnicalPreviewCompetency } from "./technical-preview-content";

type SkillCode = Competency | TechnicalPreviewCompetency["code"];

/** Use the canonical curriculum positions for display while keeping route and database keys intact. */
export function skillLabel(code: SkillCode): string {
  const technicalIndex = technicalPreviewCompetencies.findIndex((skill) => skill.code === code);
  if (technicalIndex >= 0) return `Technical Skill ${technicalIndex + 1}`;
  return `Skill ${generalistCompetencyOrder.findIndex((skill) => skill === code) + 1}`;
}

/** Adapt the skill reference in frozen exam prompts without modifying the stored question. */
export function writtenSkillPrompt(prompt: string): string {
  return prompt.replace(/\byour (G[1-6]) judgment\b/g, (_, code: Competency) => `your ${skillLabel(code)} judgment`);
}
