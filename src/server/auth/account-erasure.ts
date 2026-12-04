import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { requireCandidate } from "../../lib/auth";
import { lockControlPanelOwner, requireControlPanelOwner } from "../admin/owner";
import { capstoneDatabaseNow } from "../capstone/clock";
import type { AuthIdentity } from "./accounts";

const confirmation = z.literal("DELETE");
const ownerInput = z.strictObject({ target: z.string().min(1).max(100), confirmation });

/** Erase only the confirmed learner as the current owner. Synthetic cleanup is owner-only. */
export async function eraseLearnerAsOwner(db: PrismaClient, input: unknown) {
  const owner = await requireControlPanelOwner();
  const parsed = ownerInput.safeParse(input);
  if (!parsed.success || parsed.data.target === owner.id) return false;
  return db.$transaction(async tx => {
    await lockControlPanelOwner(tx, owner);
    return eraseAccount(tx, parsed.data.target, owner, "OWNER_REQUEST");
  });
}

/** Self-erasure derives the target from the current session and never acts on shared demo identities. */
export async function eraseOwnAccount(db: PrismaClient, input: unknown) {
  const candidate = await requireCandidate();
  if (candidate.isSyntheticFixture || !confirmation.safeParse(input).success) return false;
  return db.$transaction(tx => eraseAccount(tx, candidate.id, candidate, "LEARNER_REQUEST"));
}

async function eraseAccount(tx: Prisma.TransactionClient, target: string, actor: AuthIdentity,
  reason: "OWNER_REQUEST" | "LEARNER_REQUEST") {
  // Profile first, then attempts. Existing credential and appeal paths take the attempt
  // lock before touching audit actors. Lock the user last to serialize recovery and access.
  await tx.$queryRaw`SELECT "userId" FROM "CandidateProfile" WHERE "userId" = ${target} FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "AssessmentAttempt" WHERE "candidateId" = ${target} ORDER BY "id" FOR UPDATE`;
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${target} FOR UPDATE`;
  const user = await tx.user.findUnique({ where: { id: target }, select: {
    role: true, accountCode: true, accountStatus: true, sessionVersion: true, isSyntheticFixture: true, deletedAt: true,
  } });
  if (!user || user.role !== "CANDIDATE" || user.accountCode === "admin-michael") return false;
  if (reason === "LEARNER_REQUEST" && (user.isSyntheticFixture || user.accountStatus !== "ACTIVE" || user.sessionVersion !== actor.sessionVersion)) return false;
  if (user.deletedAt) return true;

  if (user.isSyntheticFixture) await tx.testerFeedback.deleteMany({ where: { userId: target } });
  else await tx.testerFeedback.updateMany({ where: { userId: target }, data: { userId: null, browser: null } });

  const removed = user.isSyntheticFixture && await canRemoveDemo(tx, target);
  if (removed) {
    await removeDemo(tx, target);
  } else {
    const deletedAt = await capstoneDatabaseNow(tx);
    // The security trigger pins the increment to one when identity or status changes.
    await tx.user.update({ where: { id: target }, data: {
      email: null, googleSubject: null, emailVerifiedAt: null, name: "Deleted account", passwordHash: null,
      closedAlphaConsentAcceptedAt: null, closedAlphaConsentVersion: null, accountStatus: "REVOKED", deletedAt,
      sessionVersion: { increment: 1 },
    } });
    await tx.authToken.deleteMany({ where: { userId: target, consumedAt: null } });
    await tx.credential.updateMany({ where: { attempt: { candidateId: target }, revokedAt: null },
      data: { revokedAt: deletedAt, status: "REVOKED", publicShareEnabled: false, publicDisplayName: null } });
    await tx.credential.updateMany({ where: { attempt: { candidateId: target }, OR: [{ status: { not: "REVOKED" } }, { publicShareEnabled: true }, { publicDisplayName: { not: null } }] },
      data: { status: "REVOKED", publicShareEnabled: false, publicDisplayName: null } });
  }

  await tx.auditEvent.create({ data: {
    eventKey: `account-erased:${target}`, action: "ACCOUNT_ERASED", actorUserId: actor.id, targetType: "User", targetId: target,
    metadataJson: { reason, method: removed ? "DEMO_REMOVAL" : "ANONYMIZED_ERASURE" },
  } });
  return true;
}

async function canRemoveDemo(tx: Prisma.TransactionClient, target: string) {
  const audit = await tx.auditEvent.findFirst({
    where: { OR: [{ actorUserId: target }, { targetType: "User", targetId: target }] }, select: { id: true },
  });
  if (audit) return false;
  const reviews = await tx.reviewCase.count({ where: { ownerId: target } });
  if (reviews) return false;
  // Grading receipts hold historical IDs without foreign keys. Preserve their attempt references.
  const [receipt] = await tx.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM "AiGradingReceipt" r JOIN "AssessmentAttempt" a ON a."id" = r."attemptId"
      WHERE a."candidateId" = ${target}) AS found`;
  return !receipt.found;
}

async function removeDemo(tx: Prisma.TransactionClient, target: string) {
  const attempt = { candidateId: target };
  await tx.aiGradingJob.deleteMany({ where: { response: { attempt } } });
  await tx.assessmentAppeal.deleteMany({ where: { attempt } });
  await tx.credential.deleteMany({ where: { attempt } });
  await tx.reviewCase.deleteMany({ where: { attempt } });
  await tx.submissionResponse.deleteMany({ where: { attempt } });
  await tx.assessmentAttempt.deleteMany({ where: attempt });
  await tx.practiceDraft.deleteMany({ where: { candidateId: target } });
  await tx.practiceProgress.deleteMany({ where: { candidateId: target } });
  await tx.moduleProgress.deleteMany({ where: { candidateId: target } });
  await tx.diagnosticSession.deleteMany({ where: { candidateId: target } });
  await tx.scenarioExposure.deleteMany({ where: { candidateId: target } });
  await tx.candidateProfile.deleteMany({ where: { userId: target } });
  await tx.authToken.deleteMany({ where: { userId: target } });
  await tx.user.delete({ where: { id: target } });
}
