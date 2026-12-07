import type { Competency, LearningLevel } from "@prisma/client";
import { z } from "zod";

const text = z.string().min(1);
/** Public educational content only: examples are explicitly fictional and never reference secure assessment rows. */
export const curriculumContentSchema = z.object({
  title: text, summary: text, objectives: z.array(text).min(2),
  sections: z.array(z.object({ heading: text, paragraphs: z.array(text).min(1) }).strict()).min(2),
  example: z.object({ label: z.literal("DEMO - SYNTHETIC"), judgment: z.enum(["A", "B", "TIE"]).optional(), task: text, rubric: text, source: text,
    responseA: text, responseB: text, reasoning: z.array(text).min(2) }).strict(),
  takeaways: z.array(text).min(2),
  selfCheck: z.object({ question: text, answer: text }).strict(),
  relatedPractice: z.array(z.enum(["G1", "G2", "G3", "G4", "G5", "G6"])).min(1),
}).strict();

export type CurriculumContent = z.infer<typeof curriculumContentSchema>;

export type WorkedJudgment = "A" | "B" | "TIE" | "BOTH_UNACCEPTABLE" | "NEEDS_CLARIFICATION";

// Before lessons stored the verdict alongside the worked example, the reader used these fixed slot judgments.
export const legacyWorkedComparisonJudgments = {
  FOUNDATIONS: { G1: "A", G2: "B", G3: "TIE", G4: "B", G5: "B", G6: "A" },
  INTERMEDIATE: { G1: "B", G2: "B", G3: "B", G4: "B", G5: "B", G6: "B" },
  ADVANCED: { G1: "TIE", G2: "B", G3: "BOTH_UNACCEPTABLE", G4: "B", G5: "NEEDS_CLARIFICATION", G6: "A" },
} as const satisfies Record<LearningLevel, Record<Competency, WorkedJudgment>>;
