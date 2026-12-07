import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

type SessionRenewal = { id: string; previousVersion: number; nextVersion: number };

// Auth.js' public session update endpoint accepts client data. A renewal permit exists
// only in the server action that committed the version change and holds the current cookie.
const renewal = new AsyncLocalStorage<SessionRenewal>();

/** Scope an already-committed version change to the Auth.js update in the current request. */
export function withSessionRenewal<T>(permit: SessionRenewal, update: () => Promise<T>) {
  return renewal.run(permit, update);
}

/** Match only the authenticated cookie that initiated this server-side renewal. */
export function renewedSessionVersion(id: string | undefined, previousVersion: number | undefined) {
  const permit = renewal.getStore();
  return permit && permit.id === id && permit.previousVersion === previousVersion ? permit.nextVersion : previousVersion;
}
