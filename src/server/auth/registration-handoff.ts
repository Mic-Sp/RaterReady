import "server-only";
import { cookies } from "next/headers";
import { signIn } from "../../lib/auth";
import { registrationSchema } from "../../lib/registration";

/** Sign in an admitted registration through the rate-limited Credentials provider. Failure leaves the committed account usable. */
export async function signInAfterRegistration(input: unknown): Promise<boolean> {
  const parsed = registrationSchema.safeParse(input);
  if (!parsed.success) return false; // Honeypots receive the generic acknowledgment without authentication.
  try {
    const target = await signIn("credentials", { accountCode: parsed.data.email, password: parsed.data.password,
      registrationHandoff: "true", redirect: false, redirectTo: "/welcome" });
    if (typeof target !== "string" || new URL(target).pathname !== "/welcome") return false;
    const jar = await cookies();
    return jar.getAll().some(({ name, value }) => /^(?:__Secure-)?authjs\.session-token(?:\.\d+)?$/.test(name) && Boolean(value));
  } catch {
    return false;
  }
}
