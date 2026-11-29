import "server-only";
import { ingressKey } from "../auth/registration-rate-limit";

// One minute of bounded, process-local state. No persistent visitor identifiers or database work.
let windowStart = 0;
const counts = new Map<string, number>();
let requests = 0;

/** Admit credential lookups before Prisma, with a per-ingress and total instance ceiling. */
export function admitVerification(headers: Pick<Headers, "get">, now = Date.now()): boolean {
  if (now - windowStart >= 60_000) {
    windowStart = now;
    counts.clear();
    requests = 0;
  }
  const key = ingressKey(headers);
  const count = counts.get(key) ?? 0;
  if (count >= 60 || requests >= 600) return false;
  counts.set(key, count + 1);
  requests++;
  return true;
}
