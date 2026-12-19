import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { integrityThresholds, summarizeIntegrity, type IntegrityReportInput } from "../domain/capstone-integrity";
import { capstoneDatabaseNow, lockCapstoneCandidate } from "./clock";

export const integritySelect = {
  startedAt: true, submittedAt: true,
  integritySessions: { select: {
    focusLossCount: true, awayMs: true, blockedPasteCount: true, captureShortcutCount: true, tabSwitchCount: true, idleMs: true,
  } },
} as const satisfies Prisma.AssessmentAttemptSelect;

/** Bound browser observations by the submitted exam's server timestamps before projecting advisory status. */
export function attemptIntegrity(attempt: Prisma.AssessmentAttemptGetPayload<{ select: typeof integritySelect }>) {
  const elapsedMs = attempt.submittedAt ? Math.max(0, attempt.submittedAt.getTime() - attempt.startedAt.getTime()) : 0;
  return summarizeIntegrity(attempt.integritySessions, elapsedMs);
}

/** Serialize checkpoints with submission/expiry. Reordered and retried reports cannot lower or duplicate a count. */
export async function recordCapstoneIntegrity(db: PrismaClient, candidateId: string, attemptId: string, report: IntegrityReportInput) {
  if (!attemptId || attemptId.length > 100) return false;
  return db.$transaction(async (tx) => {
    await lockCapstoneCandidate(tx, candidateId);
    const [attempt] = await tx.$queryRaw<{ startedAt: Date; expiresAt: Date }[]>`SELECT "startedAt", "expiresAt" FROM "AssessmentAttempt"
      WHERE id = ${attemptId} AND "candidateId" = ${candidateId} AND mode = 'CAPSTONE' AND track = 'GENERALIST'
        AND status = 'IN_PROGRESS' AND "isSyntheticFixture" AND "capstoneBlueprintId" IS NOT NULL AND "expiresAt" > clock_timestamp() FOR UPDATE`;
    if (!attempt) return false;
    const now = await capstoneDatabaseNow(tx);
    if (now >= attempt.expiresAt) return false;
    const elapsed = now.getTime() - attempt.startedAt.getTime();
    const recorded = await saveIntegrityCheckpoint(tx, candidateId, attemptId, report, elapsed);
    if (await capstoneDatabaseNow(tx) >= attempt.expiresAt) throw new Error("Capstone deadline crossed during checkpoint.");
    return recorded;
  });
}

/** Caller holds the candidate and attempt locks. A final checkpoint can accompany the on-time submission atomically. */
export async function saveIntegrityCheckpoint(tx: Prisma.TransactionClient, candidateId: string, attemptId: string,
  report: IntegrityReportInput, elapsed: number) {
  const { documentId } = report;
  const rows = await tx.capstoneIntegritySession.findMany({ where: { attemptId } });
  const previous = rows.find((row) => row.documentId === documentId);
  const counters = {
    focusLossCount: Math.max(previous?.focusLossCount ?? 0, report.focusLossCount),
    blockedPasteCount: Math.max(previous?.blockedPasteCount ?? 0, report.blockedPasteCount),
    captureShortcutCount: Math.max(previous?.captureShortcutCount ?? 0, report.captureShortcutCount),
    awayMs: Math.max(previous?.awayMs ?? 0, Math.min(elapsed, report.awayMs)),
    tabSwitchCount: Math.max(previous?.tabSwitchCount ?? 0, report.tabSwitchCount ?? 0),
    idleMs: Math.max(previous?.idleMs ?? 0, Math.min(elapsed, report.idleMs ?? 0)),
  };
  // Limit storage per attempt even if a client invents document IDs.
  if (!previous && rows.length >= 128) return false;
  await tx.capstoneIntegritySession.upsert({ where: { attemptId_documentId: { attemptId, documentId } },
    create: { attemptId, documentId, ...counters }, update: counters });
  const totals = summarizeIntegrity([...rows.filter((r) => r !== previous), counters], elapsed);
  for (const [signal, threshold] of Object.entries(integrityThresholds) as [keyof typeof integrityThresholds, number][]) {
    if (totals[signal] >= threshold) {
      await tx.auditEvent.createMany({ skipDuplicates: true, data: { actorUserId: candidateId,
        eventKey: `capstone-integrity:${attemptId}:${signal}:v1`, action: "CAPSTONE_INTEGRITY_THRESHOLD",
        targetType: "AssessmentAttempt", targetId: attemptId, metadataJson: { signal, threshold, observed: totals[signal] } } });
    }
  }
  return true;
}
