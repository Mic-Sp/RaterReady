import "server-only";
import type { Prisma, PrismaClient, Role } from "@prisma/client";
import { z } from "zod";
import { consumeLoginBudget, ingressKey } from "./registration-rate-limit";
import { verifyPassword } from "./passwords";
import { normalizeEmail } from "../../lib/registration";

/** Minimal identity returned to Auth.js/guards. No password hashes or learner data. */
export type AuthIdentity = {
  id: string;
  name: string;
  accountCode: string;
  role: Role;
  sessionVersion: number;
  isSyntheticFixture: boolean;
  emailVerifiedAt: string | null;
  demoLabel: string | null;
};

const identitySelect = {
  id: true, name: true, accountCode: true, role: true, sessionVersion: true,
  accountStatus: true, deletedAt: true, isSyntheticFixture: true, email: true, emailVerifiedAt: true,
  closedAlphaConsentAcceptedAt: true, closedAlphaConsentVersion: true,
} as const;

const credentialsSchema = z.object({
  registrationHandoff: z.literal("true").optional(),
  accountCode: z.string().trim().min(1).max(254),
  password: z.string().min(8).max(128),
});
const sessionIdentitySchema = z.object({ id: z.string().min(1), sessionVersion: z.number().int().nonnegative() });
const approvedAccounts: Readonly<Record<string, Role>> = {
  "demo-marcus": "CANDIDATE",
  "demo-elena": "CANDIDATE",
  "admin-michael": "ADMIN_REVIEWER",
};

/**
 * Seed accounts retain exact code/role checks. Active live candidates with recorded consent
 * may learn while verification is pending. The timed-exam service independently gates new
 * live attempts on verification. Live reviewers are authorized by their stored role.
 * Sign-in fields cannot provision an account, select its role or establish verification/consent.
 */
function activeIdentity(user: {
  id: string; name: string; accountCode: string; role: Role; sessionVersion: number;
  accountStatus: string; deletedAt: Date | null; isSyntheticFixture: boolean; email: string | null; emailVerifiedAt: Date | null;
  closedAlphaConsentAcceptedAt: Date | null; closedAlphaConsentVersion: string | null;
}): AuthIdentity | null {
  if (user.deletedAt || user.accountStatus !== "ACTIVE") return null;
  const reserved = Object.hasOwn(approvedAccounts, user.accountCode);
  const liveRoleAllowed = user.role === "CANDIDATE" || user.role === "ADMIN_REVIEWER";
  if (user.isSyntheticFixture) {
    if (!reserved || approvedAccounts[user.accountCode] !== user.role) return null;
  } else if (reserved || !liveRoleAllowed || !user.email
    || !user.closedAlphaConsentAcceptedAt || !user.closedAlphaConsentVersion?.trim()) return null;
  // Derived account labels never reuse a stale database demoLabel on a live identity.
  return { id: user.id, name: user.name, accountCode: user.accountCode, role: user.role, sessionVersion: user.sessionVersion,
    isSyntheticFixture: user.isSyntheticFixture, emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
    demoLabel: user.isSyntheticFixture ? "DEMO - SYNTHETIC" : null };
}

const concurrentLogins = 4;
let pendingLogins = 0;

/** Bound local DB admissions and deployment-wide KDF work before querying an identity. */
export async function authenticateCredentials(db: PrismaClient, credentials: unknown, headers?: Headers, secret = process.env.AUTH_SECRET ?? ""): Promise<AuthIdentity | null> {
  if (pendingLogins >= concurrentLogins) return null;
  pendingLogins++;
  try {
    const parsed = credentialsSchema.safeParse(credentials);
    const identifier = parsed.success ? normalizeEmail(parsed.data.accountCode) : "invalid";
    if (!await consumeLoginBudget(db, identifier, ingressKey(headers), secret)) return null;
    return await db.$transaction(async (tx) => {
      // Transaction-scoped slots are released automatically on success, rollback or disconnect.
      for (let slot = 0; slot < concurrentLogins; slot++) {
        const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`SELECT pg_try_advisory_xact_lock(20261128, ${slot}::int) AS acquired`;
        if (lock.acquired) return verifyAdmitted(tx, parsed);
      }
      return null;
    });
  } catch {
    return null;
  } finally {
    pendingLogins--;
  }
}

/** Admitted unknown and invalid identifiers receive the same dummy hash check as other failures. */
async function verifyAdmitted(db: Prisma.TransactionClient, parsed: ReturnType<typeof credentialsSchema.safeParse>) {
  let user = null;
  try {
    user = await db.user.findUnique({
      // Live sign-in uses normalized email; existing demo/provisioned codes remain compatible.
      where: parsed.success && parsed.data.accountCode.includes("@")
        ? { email: normalizeEmail(parsed.data.accountCode) }
        : { accountCode: parsed.success ? parsed.data.accountCode : "__invalid_credentials__" },
      select: { ...identitySelect, passwordHash: true },
    });
  } catch {
    // Database outages fail closed without leaking account details or connection secrets.
  }
  const valid = await verifyPassword(parsed.success ? parsed.data.password : "", user?.passwordHash ?? null);
  if (!parsed.success || !valid || !user) return null;
  // This optional restriction only narrows eligibility; it cannot grant a role or skip password verification.
  if (parsed.data.registrationHandoff && (user.role !== "CANDIDATE" || user.isSyntheticFixture)) return null;
  return activeIdentity(user);
}

/**
 * Re-read the database on every session/guard check. Signed cookies identify the user
 * and session version only; current account status and permissions come from PostgreSQL.
 */
export async function findActiveSessionUser(db: PrismaClient, identity: unknown): Promise<AuthIdentity | null> {
  const parsed = sessionIdentitySchema.safeParse(identity);
  if (!parsed.success) return null;
  try {
    const user = await db.user.findUnique({ where: { id: parsed.data.id }, select: identitySelect });
    if (!user || user.sessionVersion !== parsed.data.sessionVersion) return null;
    return activeIdentity(user);
  } catch {
    return null;
  }
}
