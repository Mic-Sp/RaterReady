import "server-only";
import type { PrismaClient } from "@prisma/client";
import type { NextAuthConfig } from "next-auth";
import Google from "next-auth/providers/google";
import { googleCredentials, resolveGoogleCandidate, safeAuthRedirect } from "./google";
import { readGoogleIntent } from "./google-intent";
import Credentials from "next-auth/providers/credentials";
import { renewedSessionVersion } from "./session-renewal";
import { authenticateCredentials, findActiveSessionUser } from "./accounts";

/** Build the shared Auth.js configuration; injectable database enables real-provider integration tests. */
export function createAuthConfig(db: PrismaClient, secret: string): NextAuthConfig {
  const google = googleCredentials();
  return {
    secret,
    session: { strategy: "jwt", maxAge: 3 * 24 * 60 * 60 },
    pages: { signIn: "/login", error: "/login" },
    providers: [Credentials({
      name: "RaterReady",
      credentials: {
        accountCode: { label: "Account identifier", type: "text" },
        password: { label: "Password", type: "password" },
      },
      authorize: (credentials, request) => authenticateCredentials(db, credentials, request.headers, secret),
    }), ...(google ? [Google({ ...google, checks: ["pkce", "state", "nonce"],
      authorization: "https://accounts.google.com/o/oauth2/v2/auth?scope=openid%20email" })] : [])],
    callbacks: {
      redirect: safeAuthRedirect,
      async signIn({ account, user, profile }) {
        if (account?.provider !== "google") return true;
        try {
          const intent = await readGoogleIntent(secret);
          const result = await resolveGoogleCandidate(db, profile, intent);
          if (result.error && intent.local) return "/account?notice=google-link-failed";
          if (result.error) return `/login?error=${result.error}`;
          // In JWT mode Auth.js passes this same user into jwt(). Replace its provider-local identity.
          user.id = result.identity.id;
          user.sessionVersion = result.identity.sessionVersion;
          return true;
        } catch { return "/login?error=GoogleSignIn"; }
      },
      async jwt({ token, user, trigger }) {
        // Client session updates and token role claims never assign authority. Revalidate
        // status/version on every auth() or /api/auth/session request, including sign-in.
        const current = await findActiveSessionUser(db, {
          id: user?.id ?? token.sub,
          sessionVersion: trigger === "update" ? renewedSessionVersion(token.sub, token.sessionVersion) : user?.sessionVersion ?? token.sessionVersion,
        });
        if (!current) return null;
        return { sub: current.id, name: current.name, role: current.role,
          accountCode: current.accountCode, sessionVersion: current.sessionVersion, demoLabel: current.demoLabel,
          isSyntheticFixture: current.isSyntheticFixture, emailVerifiedAt: current.emailVerifiedAt };
      },
      session({ session, token }) {
        // jwt() has just validated this identity; expose a closed field list, never hashes.
        session.user.id = token.sub!;
        session.user.name = token.name!;
        session.user.role = token.role!;
        session.user.accountCode = token.accountCode!;
        session.user.sessionVersion = token.sessionVersion!;
        // Account lifecycle flags come from the fresh DB projection, never client session updates.
        session.user.demoLabel = token.demoLabel ?? null;
        session.user.isSyntheticFixture = token.isSyntheticFixture!;
        session.user.emailVerifiedAt = token.emailVerifiedAt ?? null;
        return session;
      },
    },
  };
}
