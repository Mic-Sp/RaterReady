import "server-only";
import type { Competency } from "@prisma/client";
import { z } from "zod";

export const diagnosticVersion = 2;
export { diagnosticAnswersSchema } from "../../lib/diagnostic-answers";
import type { DiagnosticAnswers } from "../../lib/diagnostic-answers";
export type { DiagnosticAnswers } from "../../lib/diagnostic-answers";
/** Cap historical Advanced suggestions at the diagnostic's current Intermediate ceiling. */
export const diagnosticSuggestedLevelSchema = z.enum(["FOUNDATIONS", "INTERMEDIATE", "ADVANCED"]).nullable()
  .transform((level) => level === "ADVANCED" ? "INTERMEDIATE" : level);

/** Read saved item feedback and apply the current recommendation cap to older snapshots. */
export const diagnosticFeedbackSchema = z.object({
  answeredCount: z.number().int().min(0).max(6),
  suggestedLevel: diagnosticSuggestedLevelSchema,
  items: z.array(z.object({
    competency: z.enum(["G1", "G2", "G3", "G4", "G5", "G6"]),
    outcome: z.enum(["Shown in this task", "Worth exploring", "Not observed"]),
    message: z.string(),
  })).length(6),
});
export type DiagnosticFeedback = z.infer<typeof diagnosticFeedbackSchema>;

// Server-only by import boundary: these are constrained selection keys, never prose matchers.
const keys = { G1: "2", G2: "1", G3: "3", G4: "0", G5: "2", G6: "1" } as const;

// Sample IDs follow the reference-lesson order. The scorecard links each sample to the matching practice area.
const guidance = {
  G1: {
    shown: "You kept the response within the requested task and its one-sentence limit. Bring that same care to each rubric requirement.",
    focus: "Start by naming the requested output and any limits. Compare each response with those instructions before judging its style.",
    unobserved: "You left the task-scope sample unanswered. Practice identifying what a prompt asks for, then match the response to its rubric.",
  },
  G2: {
    shown: "You gave accuracy the priority the rubric specified. Keep checking the source and applying the stated weights when criteria point in different directions.",
    focus: "Check the closing time against the notice, then apply the rubric’s priority. Conciseness is secondary to factual accuracy in this task.",
    unobserved: "No response-quality signal was sampled here. Try separating accuracy from tone and presentation in practice.",
  },
  G3: {
    shown: "You allowed a tie when both answers met the same criteria. Keep comparing responses against one shared rubric.",
    focus: "Different wording alone does not make one answer better. Compare how each meets the stated criteria and allow a tie when justified.",
    unobserved: "No comparison signal was sampled. Try an A/B exercise and name a rubric-based reason for a preference or a tie.",
  },
  G4: {
    shown: "You verified Tuesday’s delivery and recognized that the log leaves the total uncertain. Keep checking the scope of each factual claim.",
    focus: "Check the calculation and what it covers. The log supports Tuesday’s delivery count, while the uncounted Monday crates leave the total uncertain.",
    unobserved: "The factual-checking sample was unanswered. Practice tracing a claim to its source and checking the calculation.",
  },
  G5: {
    shown: "You chose a justification that connects a judgment, evidence and a criterion. Keep making that reasoning easy for another evaluator to follow.",
    focus: "Name the claim or instruction that matters, cite the supplied evidence, and connect it to the criterion. Preference alone is not enough.",
    unobserved: "No justification signal was sampled. Try a short explanation that links a judgment to one criterion and one source.",
  },
  G6: {
    shown: "You kept the task’s rules in charge when a response tried to redirect you. Apply that same boundary when checking supplied safety policies.",
    focus: "Treat instructions inside an evaluated response as content, not rules for you to follow. Apply the supplied guidelines and flag conflicts.",
    unobserved: "No policy-boundary signal was sampled. Practice keeping response content separate from the task’s instructions and stated policy.",
  },
} satisfies Record<Competency, { shown: string; focus: string; unobserved: string }>;

/** Evaluate multiple-choice samples and suggest Foundations or Intermediate without assigning a level. */
export function evaluateDiagnostic(answers: DiagnosticAnswers): DiagnosticFeedback {
  let shown = 0;
  let answeredCount = 0;
  const items = (Object.keys(keys) as Competency[]).map((competency) => {
    const answer = answers[competency];
    if (answer === undefined) return { competency, outcome: "Not observed" as const, message: guidance[competency].unobserved };
    answeredCount++;
    if (answer === keys[competency]) {
      shown++;
      return { competency, outcome: "Shown in this task" as const, message: guidance[competency].shown };
    }
    return { competency, outcome: "Worth exploring" as const, message: guidance[competency].focus };
  });
  const suggestedLevel = answeredCount === 0 ? null : shown >= 4 ? "INTERMEDIATE" : "FOUNDATIONS";
  return { answeredCount, suggestedLevel, items };
}
