// Playwright web-server preload only. Fulfill the fixed Resend endpoint locally, without recording mail contents.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin === "https://api.resend.com") {
    if (url.pathname !== "/emails" || (init?.method ?? input.method) !== "POST") {
      throw new Error("Unexpected email provider request.");
    }
    // Exercise best-effort feedback delivery without sending mail or capturing the note.
    if (new Headers(init?.headers ?? input.headers).get("Idempotency-Key")?.startsWith("raterready-feedback-")) {
      return Promise.resolve(new Response(null, { status: 503 }));
    }
    return Promise.resolve(Response.json({ id: crypto.randomUUID() }));
  }
  return originalFetch(input, init);
};
