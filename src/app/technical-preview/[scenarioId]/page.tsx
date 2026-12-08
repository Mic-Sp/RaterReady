import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requirePageRole } from "../../../server/auth/page-access";
import { prisma } from "../../../lib/prisma";
import { loadPracticeWorkspace } from "../../../server/practice/workspace";
import { PracticeEvaluationError } from "../../../server/domain/practice-scoring";
import { getNextTechnicalExercise } from "../../../server/learning/progression";
import { PracticeWorkspace } from "../../practice/workspace";

export const metadata: Metadata = { title: "Technical Preview Exercise | RaterReady" };

/** Candidate boundary fixes TECHNICAL_PREVIEW before loading a key-free DTO and this learner's own draft. */
export default async function TechnicalExercisePage({ params }: { params: Promise<{ scenarioId: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const { scenarioId } = await params;
  let data: Awaited<ReturnType<typeof loadPracticeWorkspace>>;
  try {
    data = await loadPracticeWorkspace(prisma, user.id, scenarioId, "TECHNICAL_PREVIEW");
  } catch (error) {
    if (error instanceof PracticeEvaluationError) notFound();
    throw error;
  }
  const nextTechnicalId = data.draft?.submittedAt && !data.result?.feedback.rationale.needsRevision ? await getNextTechnicalExercise(prisma, user.id) : undefined;
  return <PracticeWorkspace key={`${user.id}:${data.scenario.id}`} userId={user.id} {...data} nextTechnicalId={nextTechnicalId} />;
}
