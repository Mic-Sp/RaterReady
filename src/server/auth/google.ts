import "server-only";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { GoogleIntent } from "./google-intent";
import { z } from "zod";
import { CLOSED_ALPHA_TERMS_VERSION, normalizeEmail } from "../../lib/registration";
import { publicRegistrationAllowed } from "./registration-policy";

/** Register the provider only when both server-side settings are present. */
export function googleCredentials() {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Canonicalize Auth.js return URLs against the application origin before redirecting. */
export function safeAuthRedirect({ url, baseUrl }: { url: string; baseUrl: string }) {
  try {
    const target = new URL(url, baseUrl);
    if (["http:", "https:"].includes(target.protocol) && target.origin === baseUrl && !target.username && !target.password) return target.href;
  } catch { /* Malformed targets use the learner landing page. */ }
  return new URL("/dashboard", baseUrl).href;
}

const profileSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().transform(normalizeEmail).pipe(z.email().max(254)),
  email_verified: z.literal(true),
  hd: z.string().min(1).optional(),
});
const selection = { id: true, sessionVersion: true } as const;

/** Resolve a verified OIDC identity with its stored role. Enrollment and new links remain candidate-only. */
export async function resolveGoogleCandidate(db: PrismaClient, profile: unknown, intent: GoogleIntent) {
  const parsed = profileSchema.safeParse(profile);
  if (!parsed.success) return { error: "GoogleVerification" } as const;
  const { sub, email } = parsed.data;
  const authoritative = email.endsWith("@gmail.com") || Boolean(parsed.data.hd);
  return db.$transaction(async tx => {
    // Serialize repeat callbacks before the first insert. Unique indexes also guard cross-provider races.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${email}, 0))`;
    const linked = await tx.user.findUnique({ where: { googleSubject: sub }, select: { ...selection, accountStatus: true } });
    // Once linked, the stable subject identifies the account even if Google changes its email.
    // The JWT callback independently rechecks status and session version before issuing a cookie.
    if (linked) {
      if (linked.accountStatus !== "ACTIVE") return { error: "AccessDenied" } as const;
      if (intent.local && (linked.id !== intent.local.id || linked.sessionVersion !== intent.local.sessionVersion)) return { error: "GoogleMismatch" } as const;
      return { identity: linked } as const;
    }
    const user = await tx.user.findUnique({ where: { email }, select: {
      ...selection, googleSubject: true, accountStatus: true, role: true, isSyntheticFixture: true, deletedAt: true,
      emailVerifiedAt: true, closedAlphaConsentAcceptedAt: true, closedAlphaConsentVersion: true,
    } });
    if (intent.local && (user?.id !== intent.local.id || user.sessionVersion !== intent.local.sessionVersion)) return { error: "GoogleMismatch" } as const;
    if (user) {
      if (user.role !== "CANDIDATE" || user.isSyntheticFixture || user.deletedAt || user.accountStatus !== "ACTIVE" ||
          !user.closedAlphaConsentAcceptedAt || !user.closedAlphaConsentVersion ||
          user.googleSubject !== null) return { error: "AccessDenied" } as const;
      // Linking requires proof of both accounts when the password signup is unverified
      // or Google does not control the mailbox (a third-party address can be reassigned).
      if ((!user.emailVerifiedAt || !authoritative) && !intent.local) return { error: "GoogleLocalVerification" } as const;
      const identity = await tx.user.update({ where: { id: user.id, email, sessionVersion: user.sessionVersion, AND: { googleSubject: { equals: null } } },
        data: { googleSubject: sub, emailVerifiedAt: user.emailVerifiedAt ?? (authoritative ? new Date() : null),
          candidateProfile: { upsert: { create: {}, update: {} } } }, select: selection });
      return { identity } as const;
    }

    const invited = process.env.GOOGLE_ALPHA_INVITED_EMAILS?.split(",").some(value => normalizeEmail(value) === email);
    if (!publicRegistrationAllowed() && !(invited && authoritative)) return { error: "GoogleEnrollmentClosed" } as const;
    if (!intent.consent) return { error: "GoogleConsent" } as const;
    const now = new Date();
    const identity = await tx.user.create({ data: {
      googleSubject: sub, email, emailVerifiedAt: authoritative ? now : null, name: "RaterReady learner", accountCode: `candidate-${randomUUID()}`,
      role: "CANDIDATE", closedAlphaConsentAcceptedAt: now, closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      candidateProfile: { create: {} },
    }, select: selection });
    await tx.auditEvent.createMany({ data: [
      { eventKey: `candidate-registration:${identity.id}`, action: "LIVE_CANDIDATE_REGISTERED", actorUserId: identity.id,
        targetType: "User", targetId: identity.id, metadataJson: { isSyntheticFixture: false } },
      { eventKey: `closed-alpha-consent:${identity.id}:${CLOSED_ALPHA_TERMS_VERSION}`, action: "CLOSED_ALPHA_CONSENT_ACCEPTED",
        actorUserId: identity.id, targetType: "User", targetId: identity.id,
        metadataJson: { termsVersion: CLOSED_ALPHA_TERMS_VERSION, acceptedAt: now.toISOString(), source: "GOOGLE_SIGN_IN" } },
    ] });
    return { identity } as const;
  });
}
