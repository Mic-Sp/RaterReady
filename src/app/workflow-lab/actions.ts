"use server";

import type { WorkflowLabProgress } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";

/** Save an advisory milestone for the signed-in learner. A late start can never undo completion. */
export async function recordWorkflowLabProgress(progress: Exclude<WorkflowLabProgress, "NOT_STARTED">): Promise<WorkflowLabProgress> {
  const user = await requireCandidate();
  if (progress !== "IN_PROGRESS" && progress !== "COMPLETED") throw new Error("Invalid workflow lab progress.");

  const changed = await prisma.candidateProfile.updateMany({
    where: { userId: user.id, workflowLabProgress: progress === "IN_PROGRESS" ? "NOT_STARTED" : { not: "COMPLETED" } },
    data: { workflowLabProgress: progress },
  });
  if (changed.count) {
    for (const path of ["/dashboard", "/learn", "/welcome", "/workflow-lab"]) revalidatePath(path);
    return progress;
  }

  const profile = await prisma.candidateProfile.findUniqueOrThrow({
    where: { userId: user.id }, select: { workflowLabProgress: true },
  });
  return profile.workflowLabProgress;
}
