import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { AuthIdentity } from "./accounts";
import { AuthorizationError } from "./guards";
import { hashPassword, verifyPassword } from "./passwords";
import { consumeLifecycleBudget } from "./registration-rate-limit";

/** Restrict mutations to the same still-active Closed Alpha candidate session that was authorized. */
function ownEditableAccount(actor: AuthIdentity): Prisma.UserWhereInput {
  if (actor.role !== "CANDIDATE" || actor.isSyntheticFixture) throw new AuthorizationError(403);
  return { id: actor.id, role: "CANDIDATE", isSyntheticFixture: false, deletedAt: null, accountStatus: "ACTIVE",
    sessionVersion: actor.sessionVersion, closedAlphaConsentAcceptedAt: { not: null }, closedAlphaConsentVersion: { not: null } };
}

/** Write only the display name after checking the account and session version at mutation time. */
export async function saveDisplayName(db: PrismaClient, actor: AuthIdentity, name: string) {
  const result = await db.user.updateMany({ where: ownEditableAccount(actor), data: { name } });
  return result.count === 1;
}

/** Verify the current password when present, then atomically rotate the hash and record safe audit metadata. */
export async function changeAccountPassword(db: PrismaClient, actor: AuthIdentity, password: string, currentPassword: string, secret: string) {
  const where = ownEditableAccount(actor);
  const account = await db.user.findFirst({ where, select: { passwordHash: true, googleSubject: true } });
  if (!account || (!account.passwordHash && !account.googleSubject)) return { status: "unavailable" } as const;
  if (!await consumeLifecycleBudget(db, "CHANGE_PASSWORD", actor.id, secret)) return { status: "limited" } as const;
  if (account.passwordHash && !await verifyPassword(currentPassword, account.passwordHash)) return { status: "incorrect" } as const;
  const passwordHash = await hashPassword(password);
  return db.$transaction(async tx => {
    const [saved] = await tx.user.updateManyAndReturn({ where: { ...where, passwordHash: account.passwordHash, googleSubject: account.googleSubject },
      // PostgreSQL increments the session version when the password changes.
      data: { passwordHash }, select: { sessionVersion: true } });
    if (!saved) return { status: "unavailable" } as const;
    await tx.auditEvent.create({ data: { action: account.passwordHash ? "ACCOUNT_PASSWORD_CHANGED" : "ACCOUNT_PASSWORD_SET",
      eventKey: `account-security:${actor.id}:${saved.sessionVersion}`, actorUserId: actor.id, targetType: "User", targetId: actor.id } });
    return { status: "saved", version: saved.sessionVersion } as const;
  });
}

/** Invalidate existing tokens with a compare-and-set version bump. The action renews its cookie after commit. */
export async function revokeOtherAccountSessions(db: PrismaClient, actor: AuthIdentity) {
  const where = ownEditableAccount(actor);
  return db.$transaction(async tx => {
    const [saved] = await tx.user.updateManyAndReturn({ where, data: { sessionVersion: { increment: 1 } }, select: { sessionVersion: true } });
    if (!saved) return null;
    await tx.auditEvent.create({ data: { action: "OTHER_SESSIONS_REVOKED", eventKey: `account-security:${actor.id}:${saved.sessionVersion}`, actorUserId: actor.id, targetType: "User", targetId: actor.id } });
    return saved.sessionVersion;
  });
}
