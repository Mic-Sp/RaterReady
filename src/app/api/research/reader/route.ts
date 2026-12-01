import { z } from "zod";
import { requireCandidate } from "../../../../lib/auth";
import { env } from "../../../../lib/env";
import { prisma } from "../../../../lib/prisma";
import { AuthorizationError } from "../../../../server/auth/guards";
import { consumeResearchBudget } from "../../../../server/auth/registration-rate-limit";
import { readSmallJson } from "../../../../server/read-small-json";
import { readSource } from "../../../../server/research/reader";

const source = z.strictObject({ link: z.string().min(1).max(2048) });

/** Meter authenticated previews against the shared research quota, independently of exam search counts. */
export async function POST(request: Request) {
  try {
    const learner = await requireCandidate();
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return new Response(null, { status: 415 });
    const input = await readSmallJson(request, source, 4096);
    if (typeof input === "number") return new Response(null, { status: input });
    if (!await consumeResearchBudget(prisma, learner.id, env.AUTH_SECRET)) return new Response(null, { status: 429 });
    return Response.json(await readSource(input.link), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return new Response(null, { status: error instanceof AuthorizationError ? error.status : 502 });
  }
}
