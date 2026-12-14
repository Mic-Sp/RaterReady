"use server";

import { requireCandidate } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Recheck the signed-in learner at launch because a persistent layout can outlive an exam start in another tab. */
export async function canStartTour() {
  const user = await requireCandidate();
  const exam = await prisma.assessmentAttempt.findFirst({
    where: { candidateId: user.id, mode: "CAPSTONE", status: "IN_PROGRESS", expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  return !exam;
}
