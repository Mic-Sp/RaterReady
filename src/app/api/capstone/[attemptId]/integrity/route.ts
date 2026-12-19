import { readSmallJson } from "../../../../../server/read-small-json";
import { requireCandidate } from "../../../../../lib/auth";
import { prisma } from "../../../../../lib/prisma";
import { AuthorizationError } from "../../../../../server/auth/guards";
import { integrityReport } from "../../../../../server/domain/capstone-integrity";
import { recordCapstoneIntegrity } from "../../../../../server/capstone/integrity";

/** Accept a bounded checkpoint for an owned active exam, default omitted advisory counters, and return no exam data. */
export async function POST(request: Request, { params }: { params: Promise<{ attemptId: string }> }) {
  try {
    const candidate = await requireCandidate();
    if (request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
    const report = await readSmallJson(request, integrityReport);
    if (typeof report === "number") return new Response(null, { status: report });
    const { attemptId } = await params;
    const accepted = await recordCapstoneIntegrity(prisma, candidate.id, attemptId, report);
    return new Response(null, { status: accepted ? 204 : 404 });
  } catch (error) {
    return new Response(null, { status: error instanceof AuthorizationError ? error.status : 503 });
  }
}
