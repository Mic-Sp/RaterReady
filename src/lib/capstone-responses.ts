import { validateSentenceRange } from "./sentence-count";
import { z } from "zod";
import { evaluationJustificationLimit } from "./evaluation-input";

/** Public structured-input contract only; temporary research notes and private keys are not accepted fields. */
export const capstoneDraftResponseSchema = z.object({
  position: z.number().int().min(1).max(6), judgment: z.enum(["A_BETTER", "B_BETTER", "TIE", "BOTH_UNACCEPTABLE"]).optional(),
  rubricSelections: z.record(z.string().min(1).max(64), z.enum(["A_ONLY", "B_ONLY", "BOTH_MEET", "NEITHER_MEETS"])).refine((value) => Object.keys(value).length <= 12),
  verifiedSourceIds: z.array(z.string().min(1).max(100)).max(30), writtenJustification: z.string().max(evaluationJustificationLimit),
}).strict();
export type CapstoneDraftResponse = z.infer<typeof capstoneDraftResponseSchema>;

/** Check required controls and sentence bounds at submission. Partial drafts can still autosave. */
export function capstoneResponseComplete(
  response: CapstoneDraftResponse, criterionIds: string[], writtenRequired: boolean,
  min?: number | null, max?: number | null,
): boolean {
  if (!response.judgment || !criterionIds.every((id) => Boolean(response.rubricSelections[id]))) return false;
  if (!writtenRequired) return true;
  return Boolean(response.writtenJustification.trim()) && validateSentenceRange(response.writtenJustification, min, max).valid;
}
