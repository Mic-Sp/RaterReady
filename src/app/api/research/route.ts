import { z } from "zod";
import { requireCandidate } from "../../../lib/auth";
import { env } from "../../../lib/env";
import { prisma } from "../../../lib/prisma";
import { AuthorizationError } from "../../../server/auth/guards";
import { consumeResearchBudget } from "../../../server/auth/registration-rate-limit";
import { readSmallJson } from "../../../server/read-small-json";
import { searchResearch } from "../../../server/research/search";

const query = z.strictObject({ q: z.string().trim().min(1).max(300), attemptId: z.string().min(1).max(100).optional() });

/** Authenticate and meter every search before dispatch. Only a server-admitted, on-time exam query increments telemetry. */
export async function POST(request: Request) {
  try {
    const learner = await requireCandidate();
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return new Response(null, { status: 415 });
    const input = await readSmallJson(request, query, 2048);
    if (typeof input === "number") return new Response(null, { status: input });
    if (!await consumeResearchBudget(prisma, learner.id, env.AUTH_SECRET)) return new Response(null, { status: 429 });
    if (input.attemptId) {
      // A single guarded increment serializes with submission and other tabs without changing autosave revision.
      const admitted = await prisma.$executeRaw`UPDATE "AssessmentAttempt" SET "researchQueryCount" = "researchQueryCount" + 1
        WHERE id = ${input.attemptId} AND "candidateId" = ${learner.id} AND mode = 'CAPSTONE' AND track = 'GENERALIST'
          AND status = 'IN_PROGRESS' AND "isSyntheticFixture" AND "capstoneBlueprintId" IS NOT NULL AND "expiresAt" > clock_timestamp()`;
      if (!admitted) return new Response(null, { status: 404 });
    }
    return Response.json(await searchResearch(input.q), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return new Response(null, { status: error instanceof AuthorizationError ? error.status : 503 });
  }
}
