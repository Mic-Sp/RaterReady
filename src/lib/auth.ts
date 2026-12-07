import "server-only";
import NextAuth from "next-auth";
import { env } from "./env";
import { prisma } from "./prisma";
import { createAuthConfig } from "../server/auth/config";
import { withSessionRenewal } from "../server/auth/session-renewal";
import { authorizeSession } from "../server/auth/guards";

/** Auth.js handlers/session helpers; with database-backed session revocation. */
const { handlers, auth, signIn, signOut, unstable_update } = NextAuth(createAuthConfig(prisma, env.AUTH_SECRET));
export { handlers, auth, signIn, signOut };

/** Renew only the requesting cookie after its authorized settings mutation invalidates older versions. */
export async function renewCurrentSession(id: string, previousVersion: number, nextVersion: number) {
  const session = await withSessionRenewal({ id, previousVersion, nextVersion }, () => unstable_update({}));
  return session?.user.id === id && session.user.sessionVersion === nextVersion;
}

/** Require a current authenticated account and return its minimal database-verified identity. */
export async function requireSession() {
  return authorizeSession(prisma, await auth());
}

/** Candidate-only guard for route handlers and Server Actions; admins are not candidate accounts. */
export async function requireCandidate() {
  return authorizeSession(prisma, await auth(), "CANDIDATE");
}

/** Sole owner/admin guard; candidate sessions and stale or revoked permissions fail closed. */
export async function requireAdmin() {
  return authorizeSession(prisma, await auth(), "ADMIN_REVIEWER");
}
