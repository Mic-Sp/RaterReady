import "server-only";
import { cookies } from "next/headers";
import { decode, encode } from "next-auth/jwt";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../lib/registration";

const salt = "raterready-google-intent";
const options = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production",
  path: "/api/auth/callback/google" };

export type GoogleIntent = { consent: boolean; local?: { id: string; sessionVersion: number } };

/** Carry explicit enrollment consent or the authenticated account to connect through the OIDC round trip. */
export async function beginGoogleIntent(secret: string, { consent, local }: GoogleIntent) {
  const maxAge = 600;
  const token = await encode({ secret, salt, maxAge, token: {
    terms: consent ? CLOSED_ALPHA_TERMS_VERSION : null, sub: local?.id, sessionVersion: local?.sessionVersion,
  } });
  (await cookies()).set(salt, token, { ...options, maxAge });
}

/** Consume the short-lived browser receipt. Direct protocol requests cannot assert consent or local identity. */
export async function readGoogleIntent(secret: string): Promise<GoogleIntent> {
  const jar = await cookies();
  const token = jar.get(salt)?.value;
  if (!token) return { consent: false };
  jar.set(salt, "", { ...options, maxAge: 0 });
  const receipt = await decode({ secret, salt, token });
  return { consent: receipt?.terms === CLOSED_ALPHA_TERMS_VERSION,
    local: receipt?.sub && typeof receipt.sessionVersion === "number" ? { id: receipt.sub, sessionVersion: receipt.sessionVersion } : undefined };
}
