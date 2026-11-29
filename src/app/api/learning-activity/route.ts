import { z } from "zod";
import { consumeActivityBudget } from "../../../server/auth/registration-rate-limit";
import { env } from "../../../lib/env";
import { requireCandidate } from "../../../lib/auth";
import { prisma } from "../../../lib/prisma";
import { AuthorizationError } from "../../../server/auth/guards";

const activity = z.strictObject({ lesson: z.boolean() });
const maxBytes = 1024;

async function readActivity(request: Request) {
  if (Number(request.headers.get("content-length")) > maxBytes) return 413;
  const reader = request.body?.getReader();
  if (!reader) return 400;
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > maxBytes) {
        await reader.cancel();
        return 413;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const parsed = activity.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))));
    return parsed.success ? parsed.data : 400;
  } catch {
    return 400;
  } finally {
    reader.releaseLock();
  }
}

/** Record privacy-minimal engagement for the current learner only. This signal has no effect on practice coverage or eligibility. */
export async function POST(request: Request) {
  const learner = await requireCandidate().catch((error: unknown) => {
    if (error instanceof AuthorizationError) return error;
    throw error;
  });
  if (learner instanceof AuthorizationError) return new Response(null, { status: learner.status });
  // Require JSON, which cannot be sent by a cross-site form without a CORS preflight.
  if (request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
  if (!await consumeActivityBudget(prisma, learner.id, env.AUTH_SECRET)) return new Response(null, { status: 429 });
  const input = await readActivity(request);
  if (typeof input === "number") return new Response(null, { status: input });
  const firstLesson = input.lesson;
  // Database time and a write throttle make repeated mounts harmless. The only client
  // signal is whether the rendered page was a lesson. No route, IP, or history is stored.
  await prisma.$executeRaw`
    UPDATE "CandidateProfile" AS profile
    SET "lastActiveAt" = date_trunc('milliseconds', clock_timestamp()),
        "firstLessonOpenedAt" = CASE WHEN ${firstLesson === true}
          THEN COALESCE(profile."firstLessonOpenedAt", date_trunc('milliseconds', clock_timestamp())) ELSE profile."firstLessonOpenedAt" END
    FROM "User" AS account
    WHERE profile."userId" = account."id" AND account."id" = ${learner.id}
      AND account."role" = 'CANDIDATE' AND account."accountStatus" = 'ACTIVE' AND account."sessionVersion" = ${learner.sessionVersion}
      AND (profile."lastActiveAt" IS NULL OR profile."lastActiveAt" < clock_timestamp() - INTERVAL '5 minutes'
        OR (${firstLesson === true} AND profile."firstLessonOpenedAt" IS NULL))`;
  return new Response(null, { status: 204 });
}
