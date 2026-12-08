import { z } from "zod";

const option = z.enum(["0", "1", "2", "3"]).optional();
/** Accept only structured synthetic choices; no personal narrative or client scores are collected. */
export const diagnosticAnswersSchema = z.object({ G1: option, G2: option, G3: option, G4: option, G5: option, G6: option }).strict();
export type DiagnosticAnswers = z.infer<typeof diagnosticAnswersSchema>;
