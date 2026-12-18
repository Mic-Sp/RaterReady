"use server";

import { validateSentenceRange } from "../../lib/sentence-count";
import { phrasePracticeCoaching } from "../../server/practice/narrative";
import { revalidatePath } from "next/cache";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { evaluationInputIssue, type EvaluationInputIssue } from "../../lib/evaluation-input";
import { getActiveLevelContinuation, getNextTechnicalExercise } from "../../server/learning/progression";
import { getFoundationsRecommendation } from "../../server/learning/foundations-nudge";
import { loadPracticeScenario, type PracticeTrack } from "../../server/practice/service";
import { practiceDraftSchema, PracticeDraftConflict, saveOrSubmitPractice } from "../../server/practice/workspace";
import { PracticeEvaluationError } from "../../server/domain/practice-scoring";
import type { PracticeFormState } from "./form-state";

/**
 * Candidate-only action separates save/submit/reset intent. Ownership comes from the session,
 * metadata/controls are checked against the published practice DTO, and errors expose no keys.
 */
export async function updatePractice(previous: PracticeFormState, formData: FormData): Promise<PracticeFormState> {
  return updateForTrack(previous, formData, "GENERALIST");
}

/** Candidate-only Technical action uses a fixed track; posted track/identity/scores cannot change its scope. */
export async function updateTechnicalPreview(previous: PracticeFormState, formData: FormData): Promise<PracticeFormState> {
  return updateForTrack(previous, formData, "TECHNICAL_PREVIEW");
}

/** Shared validation preserves draft/concurrency semantics while both exported actions recheck authorization. */
async function updateForTrack(previous: PracticeFormState, formData: FormData, track: PracticeTrack): Promise<PracticeFormState> {
  const user = await requireCandidate();
  const sequence = previous.sequence + 1;
  if (formData.has("expectedUserId") && formData.get("expectedUserId") !== user.id) {
    return { ...previous, sequence, sessionDenied: true, error: "Sign back in with the account that opened this practice." };
  }
  const intent = formData.get("intent");
  const data = practiceDraftSchema.safeParse({
    scenarioId: formData.get("scenarioId"), scenarioVersion: Number(formData.get("scenarioVersion")), rubricVersion: Number(formData.get("rubricVersion")),
    revision: Number(formData.get("revision") ?? NaN), judgment: intent === "reset" ? undefined : formData.get("judgment") || undefined,
    rubricSelections: intent === "reset" ? {} : Object.fromEntries([...formData.entries()].filter(([name]) => name.startsWith("rating:")).map(([name, value]) => [name.slice(7), value])),
    verifiedSourceIds: intent === "reset" ? [] : formData.getAll("verifiedSourceIds"), writtenJustification: intent === "reset" ? "" : formData.get("writtenJustification") ?? "",
  });
  if (!data.success || (intent !== "save" && intent !== "submit" && intent !== "reset" && intent !== "revise")) {
    return { ...previous, sequence, error: "Check your practice selections and justification length, then try again.", fieldErrors: {},
      inputIssue: intent === "submit" && !data.success ? evaluationInputIssue(data.error.issues) : undefined };
  }
  const { judgment, rubricSelections, verifiedSourceIds, writtenJustification } = data.data;
  const values = { judgment, rubricSelections, verifiedSourceIds, writtenJustification };
  try {
    const scenario = await loadPracticeScenario(prisma, user.id, data.data.scenarioId, track);
    const fieldErrors: Record<string, string> = {};
    let inputIssue: EvaluationInputIssue | undefined;
    if (intent === "submit") {
      if (!judgment) {
        fieldErrors.judgment = "Choose a comparative judgment.";
        inputIssue = "comparison-required";
      }
      for (const criterion of scenario.rubric.practice?.criteria ?? []) {
        if (!rubricSelections[criterion.id]) {
          fieldErrors[`rating:${criterion.id}`] = "Choose a rating for this criterion.";
          inputIssue ??= "rubric-required";
        }
      }
      // Check the server-owned range before persistence so length corrections consume no attempts.
      const range = validateSentenceRange(writtenJustification, scenario.expectedSentenceMin, scenario.expectedSentenceMax);
      if (!range.valid) {
        const target = range.min == null ? `at most ${range.max}` : range.max == null ? `at least ${range.min}` : `${range.min}–${range.max}`;
        fieldErrors.writtenJustification = `We counted ${range.count} ${range.count === 1 ? "sentence" : "sentences"}. Write ${target} sentences.`;
        inputIssue ??= "sentence-count";
      } else if (!writtenJustification.trim()) {
        fieldErrors.writtenJustification = "Explain your judgment using the rubric and supplied evidence.";
        inputIssue ??= "justification-required";
      }
    }
    if (inputIssue) return { ...previous, sequence, values, result: undefined, fieldErrors, inputIssue, error: "Complete the highlighted evaluation fields, or save a partial draft." };
    // Reset is a CAS-protected empty draft save. It clears the submitted marker, never completed progress or past attempts.
    const saved = await saveOrSubmitPractice(prisma, user.id, data.data, intent === "submit", track);
    // Read the committed failure history for this action response so Results can show the nudge immediately.
    const intermediate = scenario.difficulty === "INTERMEDIATE";
    const foundations = saved.result && intermediate
      ? getFoundationsRecommendation(prisma, user.id).catch(() => undefined)
      : undefined;
    if (saved.result && !saved.result.feedback.rationale.needsRevision) {
      const findings = saved.result.feedback.rationale;
      findings.narrative = await phrasePracticeCoaching(findings, writtenJustification, user.isSyntheticFixture);
    }
    const eligibleForNext = saved.submittedAt && !saved.result?.feedback.rationale.needsRevision;
    const continuation = eligibleForNext && track === "GENERALIST"
      ? await getActiveLevelContinuation(prisma, user.id).catch(() => undefined)
      : undefined;
    const nextTechnicalId = eligibleForNext && track === "TECHNICAL_PREVIEW"
      ? await getNextTechnicalExercise(prisma, user.id).catch(() => undefined)
      : undefined;
    const foundationsRecommendation = await foundations;
    if (saved.result?.feedback.rationale.needsRevision && intermediate) revalidatePath("/learn", "layout");
    if (eligibleForNext && track === "GENERALIST") revalidatePath("/capstone");
    revalidatePath("/dashboard"); revalidatePath(track === "GENERALIST" ? "/practice" : "/technical-preview");
    return { sequence, revision: saved.revision, savedAt: saved.savedAt, submittedAt: saved.submittedAt, values, intent, continuation, nextTechnicalId, foundationsRecommendation,
      message: intent === "reset" ? "New practice attempt ready. All evaluation inputs are clear; completed practice remains saved."
        : intent === "revise" ? "Your draft is ready. Revise your justification and submit again."
        : intent === "save" ? "Draft saved on the server. No evaluation was submitted." : "Practice submitted. Your feedback is ready.",
      ...(saved.result ? { result: saved.result } : {}) };
  } catch (error) {
    const inputIssue = intent === "submit" && error instanceof PracticeEvaluationError && error.code === "INVALID_SUBMISSION" ? error.inputIssue ?? "format" : undefined;
    return { ...previous, sequence, ...(intent === "reset" || intent === "revise" ? {} : { values, result: undefined }), fieldErrors: {}, inputIssue,
      error: error instanceof PracticeDraftConflict || error instanceof PracticeEvaluationError ? error.message : "Practice could not be saved. Your current entries are still shown. Try again or reload your saved draft." };
  }
}
