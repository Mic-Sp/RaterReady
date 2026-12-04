// Test-server preload. Google discovery and code exchange stay entirely inside the fixture.
const { generateKeyPairSync, sign } = process.getBuiltinModule("node:crypto");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const issuer = "https://accounts.google.com";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === issuer + "/.well-known/openid-configuration") {
    return Response.json({ issuer, authorization_endpoint: issuer + "/o/oauth2/v2/auth",
      token_endpoint: "https://oauth2.googleapis.com/token", userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo" });
  }
  if (url.href !== "https://oauth2.googleapis.com/token") return originalFetch(input, init);
  const body = new URLSearchParams(await new Request(input, init).text());
  const [sub, nonce] = body.get("code").split(".");
  const now = Math.floor(Date.now() / 1000);
  const encoded = [ { alg: "RS256" }, { iss: issuer, aud: "synthetic-client", sub, nonce, iat: now, exp: now + 60,
    email: sub + "@example.invalid", hd: "example.invalid", email_verified: true } ]
    .map(value => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  const signature = sign("RSA-SHA256", Buffer.from(encoded), privateKey).toString("base64url");
  return Response.json({ token_type: "Bearer", access_token: "synthetic-token", id_token: encoded + "." + signature });
};
