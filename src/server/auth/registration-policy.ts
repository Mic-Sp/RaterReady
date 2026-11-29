import "server-only";

/** Only an explicit true opens production enrollment; local development defaults open. */
export function publicRegistrationAllowed(): boolean {
  return process.env.ALLOW_PUBLIC_REGISTRATION === undefined
    ? process.env.NODE_ENV !== "production"
    : process.env.ALLOW_PUBLIC_REGISTRATION === "true";
}
