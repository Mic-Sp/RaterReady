"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { diagnosticTasks } from "../../lib/learning-content";
import { DiagnosticAlreadyCompletedError, saveDiagnostic } from "../../server/learning/service";

/** Candidate-only structured selection save/finish. Ignore client scores, identities and suggested levels. */
export async function saveDiagnosticAnswers(formData: FormData) {
  const user = await requireCandidate();
  if (formData.has("expectedUserId") && formData.get("expectedUserId") !== user.id) return "session-denied";
  const answers = Object.fromEntries(diagnosticTasks.flatMap(({ competency }) => formData.has(competency) ? [[competency, formData.get(competency)]] : []));
  const intent = formData.get("intent");
  if (intent !== "save" && intent !== "finish") return "invalid";
  try {
    await saveDiagnostic(prisma, user.id, answers, Number(formData.get("revision")), intent === "finish");
  } catch (error) {
    if (error instanceof DiagnosticAlreadyCompletedError) {
      revalidatePath("/diagnostic");
      return "already-completed";
    }
    // A stale tab or invalid answer cannot overwrite saved selections or create certification results.
    return "not-saved";
  }
  revalidatePath("/diagnostic");
  revalidatePath("/dashboard");
  if (intent === "finish") {
    revalidatePath("/onboarding");
    revalidatePath("/welcome");
  }
  return intent === "finish" ? "completed" : "saved";
}

/** Native form fallback uses the same guarded save and optimistic revision as the hydrated form. */
export async function submitDiagnostic(formData: FormData): Promise<void> {
  const notice = await saveDiagnosticAnswers(formData);
  redirect(notice === "already-completed" ? "/diagnostic" : `/diagnostic?notice=${notice}`);
}
