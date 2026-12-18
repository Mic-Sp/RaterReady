import type { ZodIssue } from "zod";

/** Published response limit shared by the editor and server validation. */
export const evaluationJustificationLimit = 12_000;

export type EvaluationInputIssue = "format" | "length" | "sentence-count" | "unsupported-choice" | "unexpected-justification"
  | "comparison-required" | "rubric-required" | "justification-required" | "exam-incomplete";

/** Classify only public input rules. Never surface parser details or submitted values. */
export function evaluationInputIssue(issues: readonly ZodIssue[]): EvaluationInputIssue {
  return issues.some((issue) => issue.code === "too_big" && issue.path.at(-1) === "writtenJustification") ? "length" : "format";
}
