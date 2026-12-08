// Next's Server Action transport preserves the text of a plain-text proxy denial.
export const assessmentSessionDenied = "Sign in again to continue this assessment.";

/** Accept only local learner assessment pages, including their original query and fragment. */
export function assessmentReturnPath(input: unknown): string | undefined {
  if (typeof input !== "string" || !input.startsWith("/") || input.startsWith("//") || input.includes("\\")) return;
  try {
    const url = new URL(input, "https://raterready.invalid");
    if (url.origin === "https://raterready.invalid" &&
      /^\/(?:diagnostic|(?:practice|technical-preview|capstone)\/[\w-]+)\/?$/.test(url.pathname)) {
      return url.pathname + url.search + url.hash;
    }
  } catch { /* Invalid input uses the normal role landing page. */ }
}
