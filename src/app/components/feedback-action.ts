"use server";
import { after } from "next/server";
import { headers } from "next/headers";
import { requireCandidate } from "../../lib/auth";
import { prisma } from "../../lib/prisma";
import { notifyFeedback } from "../../server/auth/email-delivery";
import { saveFeedback } from "../../server/feedback/submission";

/** Accept a learner note and schedule notification only once its database transaction commits. */
export async function submitFeedback(input: unknown) {
  const user = await requireCandidate();
  const agent = (await headers()).get("user-agent");
  // A Prisma exception can include the attempted insert. Keep it out of framework logs.
  const result = await saveFeedback(prisma, user, input, agent).catch(() => ({
    error: "We could not save your feedback. Please try again.",
  }));
  if ("error" in result) return result.error;
  const item = result.item;
  after(() => notifyFeedback(item));
  return null;
}
