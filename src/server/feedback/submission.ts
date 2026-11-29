import "server-only";
import { FeedbackCategory, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { isFeedbackPath } from "../../lib/feedback";
import type { AuthIdentity } from "../auth/accounts";

const FEEDBACK_HOURLY_LIMIT = 25;

const inputSchema = z.strictObject({
  category: z.enum(FeedbackCategory),
  message: z.string().trim().min(1).max(2000).refine(text => !text.includes("\0")),
  path: z.string().max(200).refine(isFeedbackPath),
});

function browserFamily(header: string | null) {
  const ua = header?.slice(0, 1024) ?? "";
  for (const [token, family] of [["Edg/", "Edge"], ["Firefox/", "Firefox"], ["FxiOS/", "Firefox"], ["Chrome/", "Chrome"], ["CriOS/", "Chrome"], ["Safari/", "Safari"]]) {
    if (ua.includes(token)) return family;
  }
  return "Other";
}

/** Serialize the rolling budget and active-session check with erasure before inserting learner prose. */
export async function saveFeedback(db: PrismaClient, user: Pick<AuthIdentity, "id" | "sessionVersion">, input: unknown, agent: string | null) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose a category and enter a note of up to 2,000 characters." } as const;
  return db.$transaction(async tx => {
    const active = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "User" WHERE "id" = ${user.id}
      AND "sessionVersion" = ${user.sessionVersion} AND "deletedAt" IS NULL AND "role" = 'CANDIDATE' AND "accountStatus" = 'ACTIVE' FOR UPDATE`;
    if (!active.length) return { error: "Sign in again to send feedback." } as const;
    const count = await tx.testerFeedback.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600000) } } });
    if (count >= FEEDBACK_HOURLY_LIMIT) {
      return { error: `You have sent ${FEEDBACK_HOURLY_LIMIT} notes in the past hour. Please try again later.` } as const;
    }
    const item = await tx.testerFeedback.create({ data: { userId: user.id, browser: browserFamily(agent), ...parsed.data },
      select: { id: true, message: true, category: true, path: true } });
    return { item } as const;
  });
}
