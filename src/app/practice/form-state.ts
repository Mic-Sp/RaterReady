import type { LevelContinuation } from "../../lib/learning-progression";
import type { EvaluationInputIssue } from "../../lib/evaluation-input";
import type { PracticeDraftInput } from "../../server/practice/workspace";
import type { evaluatePracticeScenario } from "../../server/domain/practice-scoring";
import type { FoundationsRecommendation } from "../../server/learning/foundations-nudge";

/** Serializable own-draft state only. Scratchpad and secure scenario keys are never action arguments/results. */
export type PracticeFormState = {
  sequence: number; revision: number; savedAt: string | null; submittedAt: string | null;
  sessionDenied?: boolean; message: string; error?: string; fieldErrors?: Record<string, string>;
  inputIssue?: EvaluationInputIssue;
  values: Omit<PracticeDraftInput, "revision" | "scenarioId" | "scenarioVersion" | "rubricVersion">;
  intent?: "save" | "submit" | "reset" | "revise";
  continuation?: LevelContinuation;
  nextTechnicalId?: string;
  foundationsRecommendation?: FoundationsRecommendation;
  result?: ReturnType<typeof evaluatePracticeScenario>;
};
