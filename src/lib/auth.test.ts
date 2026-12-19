import { NextRequest, type NextFetchEvent } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@prisma/client";
import { demoAccounts } from "../../prisma/fixtures";
import { testPasswords } from "../../prisma/test-helpers";
import { readDemoPasswords } from "../../prisma/demo-passwords";
import { hashPassword } from "../server/auth/passwords";

const state = vi.hoisted(() => ({ cookie: "", findUnique: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../server/auth/registration-rate-limit", () => ({ consumeLoginBudget: async () => true, ingressKey: () => "shared" }));
vi.mock("./prisma", () => {
  const tx = { user: { findUnique: state.findUnique }, $queryRaw: async () => [{ acquired: true }] };
  return { prisma: { ...tx, $transaction: (work: (client: typeof tx) => unknown) => work(tx) } };
});
vi.mock("./env", () => ({ env: { AUTH_SECRET: "DEMO - SYNTHETIC auth test secret at least 32 characters" } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: state.cookie, host: "localhost", "x-forwarded-proto": "http" }) }));

import { handlers, requireAdmin, requireCandidate, requireSession } from "./auth";
import { proxy } from "../proxy";
import { AuthorizationError } from "../server/auth/guards";

import { CLOSED_ALPHA_TERMS_VERSION } from "./registration";

let records: User[];
let initial: User[];

/** Exercise real Auth.js CSRF, Credentials, encrypted cookies and session callbacks in-process. */
async function login(accountCode: string, password: string, extras: Record<string, string> = {}) {
  const csrfResponse = await handlers.GET(new NextRequest("http://localhost/api/auth/csrf"));
  const { csrfToken } = await csrfResponse.json();
  const csrfCookies = csrfResponse.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
  const response = await handlers.POST(new NextRequest("http://localhost/api/auth/callback/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1", cookie: csrfCookies.join("; ") },
    body: new URLSearchParams({ csrfToken, accountCode, password, callbackUrl: "http://localhost/", ...extras }),
  }));
  const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(";")[0]);
  return { response, body: await response.json(), cookie: [...csrfCookies, ...cookies].join("; ") };
}

/** Requests the real session endpoint; no fabricated session objects or role claims. */
async function session(cookie: string) {
  const response = await handlers.GET(new NextRequest("http://localhost/api/auth/session", { headers: { cookie } }));
  return response.json();
}

/** Runs the actual middleware with Auth.js cookie decoding and DB-rechecking guards. */
async function protectedRequest(path: string, cookie = "") {
  return proxy(new NextRequest(`http://localhost${path}`, { headers: { cookie, host: "localhost", "x-forwarded-proto": "http" } }), {} as NextFetchEvent);
}

beforeAll(async () => {
  initial = await Promise.all(demoAccounts.map(async (account) => ({
    googleSubject: null, id: account.accountCode, accountCode: account.accountCode, name: account.name, role: account.role,
    passwordHash: await hashPassword(testPasswords[account.accountCode]), accountStatus: "ACTIVE" as const,
    email: null, emailVerifiedAt: new Date("2026-11-20T00:00:00.000Z"), closedAlphaConsentAcceptedAt: null, closedAlphaConsentVersion: null,
    sessionVersion: 0, deletedAt: null, demoLabel: "DEMO - SYNTHETIC", isSyntheticFixture: true, createdAt: new Date(), updatedAt: new Date(),
  })));
});

beforeEach(() => {
  // Expected generic CredentialsSignin/invalid-cookie failures are asserted below.
  vi.spyOn(console, "error").mockImplementation(() => {});
  state.cookie = "";
  records = initial.map((record) => ({ ...record }));
  state.findUnique.mockReset();
  state.findUnique.mockImplementation(async ({ where }: { where: { id?: string; accountCode?: string; email?: string } }) =>
    records.find((record) => where.id ? record.id === where.id : where.email ? record.email === where.email : record.accountCode === where.accountCode) ?? null);
});

afterEach(() => vi.restoreAllMocks());

describe("Credentials and database-authoritative RBAC", () => {
  it("establishes a real encrypted HttpOnly session for the welcome handoff and retains candidate-only access", async () => {
    const input = { email: "new-alpha@example.invalid", password: "River9!x", consent: "accepted", consentVersion: CLOSED_ALPHA_TERMS_VERSION };
    records.push({ ...initial[0], id: "new-alpha", accountCode: "candidate-new-alpha", email: input.email, passwordHash: await hashPassword(input.password),
      isSyntheticFixture: false, emailVerifiedAt: null, closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION });
    const response = await login(input.email, input.password);
    expect(response.response.headers.getSetCookie().some((cookie) => cookie.startsWith("authjs.session-token=") && cookie.includes("HttpOnly"))).toBe(true);
    state.cookie = response.cookie;
    expect((await session(state.cookie)).user).toMatchObject({ id: "new-alpha", role: "CANDIDATE", isSyntheticFixture: false, demoLabel: null, emailVerifiedAt: null });
    expect((await protectedRequest("/welcome", state.cookie))?.headers.get("x-middleware-next")).toBe("1");
    expect((await requireCandidate()).id).toBe("new-alpha");
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
  });

  it("rotates a valid cookie after 16 idle minutes and accepts the renewed cookie past the original expiry", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const start = Date.UTC(2026, 11, 7, 12);
      const windowMs = 3 * 24 * 60 * 60 * 1000;
      vi.setSystemTime(start);
      const original = await login("demo-marcus", testPasswords["demo-marcus"]);
      expect((await session(original.cookie)).expires).toBe(new Date(start + windowMs).toISOString());
      vi.setSystemTime(start + 16 * 60000);
      const response = await handlers.GET(new NextRequest("http://localhost/api/auth/session", { headers: { cookie: original.cookie } }));
      expect((await response.json()).expires).toBe(new Date(Date.now() + windowMs).toISOString());
      const renewed = response.headers.getSetCookie().find(value => value.startsWith("authjs.session-token="))!.split(";")[0];
      vi.setSystemTime(start + windowMs + 120000);
      expect(await session(original.cookie)).toBeNull();
      expect((await protectedRequest("/practice/example", renewed))?.headers.get("x-middleware-next")).toBe("1");
      state.cookie = renewed;
      expect((await requireCandidate()).accountCode).toBe("demo-marcus");
    } finally { vi.useRealTimers(); }
  });

  it.each([8, 128])("accepts a %i-character password from seed validation through authentication", async (length) => {
    const password = "x".repeat(length);
    const passwords = readDemoPasswords({
      NODE_ENV: "test",
      DEMO_MARCUS_PASSWORD: password,
      DEMO_ELENA_PASSWORD: testPasswords["demo-elena"],
      DEMO_MICHAEL_PASSWORD: testPasswords["admin-michael"],
    });
    records[0].passwordHash = await hashPassword(passwords["demo-marcus"]);
    const result = await login("demo-marcus", password);
    expect((await session(result.cookie)).user).toMatchObject({ accountCode: "demo-marcus", role: "CANDIDATE" });
  });

  it.each(demoAccounts)("authenticates $accountCode with the current database role", async (account) => {
    const result = await login(account.accountCode, testPasswords[account.accountCode]);
    expect(result.body.url).toBe("http://localhost/");
    const current = await session(result.cookie);
    expect(current.user).toMatchObject({ id: account.accountCode, role: account.role, demoLabel: "DEMO - SYNTHETIC" });
    expect(JSON.stringify(current)).not.toContain("passwordHash");
    expect(JSON.stringify(current)).not.toContain(testPasswords[account.accountCode]);
    state.cookie = result.cookie;
    expect((await requireSession()).accountCode).toBe(account.accountCode);
    if (account.role === "CANDIDATE") expect((await requireCandidate()).role).toBe("CANDIDATE");
    else expect((await requireAdmin()).role).toBe("ADMIN_REVIEWER");
  });

  it("returns identical generic Auth.js failures for bad passwords, unknown, disabled and revoked accounts", async () => {
    const wrong = await login("demo-marcus", "wrong password");
    const unknown = await login("unknown-account", testPasswords["demo-marcus"]);
    records[0].accountStatus = "DISABLED";
    const disabled = await login("demo-marcus", testPasswords["demo-marcus"]);
    records[0].accountStatus = "REVOKED";
    const revoked = await login("demo-marcus", testPasswords["demo-marcus"]);
    for (const failure of [wrong, unknown, disabled, revoked]) {
      expect(failure.response.status).toBe(wrong.response.status);
      expect(failure.body).toEqual(wrong.body);
      expect(new URL(failure.body.url).searchParams.get("error")).toBe("CredentialsSignin");
      expect(failure.response.headers.getSetCookie().some((cookie) => cookie.startsWith("authjs.session-token="))).toBe(false);
      expect(await session(failure.cookie)).toBeNull();
    }
  });

  it("rejects malformed, non-fixture and unapproved accounts, including inherited object keys", async () => {
    for (const accountCode of ["", "constructor", "toString"]) {
      expect(new URL((await login(accountCode, testPasswords["demo-marcus"])).body.url).searchParams.get("error")).toBe("CredentialsSignin");
    }
    records[0].isSyntheticFixture = false;
    expect(await session((await login("demo-marcus", testPasswords["demo-marcus"])).cookie)).toBeNull();
  });

  it("ignores client-selected roles at login and rejects learners from admin guards", async () => {
    const result = await login("demo-marcus", testPasswords["demo-marcus"], { role: "ADMIN_REVIEWER" });
    state.cookie = result.cookie;
    expect((await requireCandidate()).role).toBe("CANDIDATE");
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403, message: "Forbidden." });
  });

  it("propagates verified live candidate lifecycle flags through real cookies, sessions and guards", async () => {
    records.push({ ...initial[0], id: "alpha-candidate", accountCode: "alpha-candidate", name: "Alpha Candidate",
      isSyntheticFixture: false, email: "alpha@example.invalid", closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: "alpha-v1" });
    const result = await login("alpha-candidate", testPasswords["demo-marcus"], { isSyntheticFixture: "true", role: "ADMIN_REVIEWER" });
    const current = await session(result.cookie);
    expect(current.user).toMatchObject({ isSyntheticFixture: false, emailVerifiedAt: initial[0].emailVerifiedAt!.toISOString(), demoLabel: null, role: "CANDIDATE" });
    expect(JSON.stringify(current)).not.toMatch(/passwordHash|closedAlphaConsent|alpha@example/);
    state.cookie = result.cookie;
    expect(await requireCandidate()).toMatchObject({ accountCode: "alpha-candidate", isSyntheticFixture: false, demoLabel: null });
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
    // A current DB verification change defeats even a correctly signed older cookie.
    records[3].emailVerifiedAt = null;
    records[3].sessionVersion += 1; // Mirror the database's lifecycle revocation trigger.
    expect(await session(result.cookie)).toBeNull();
  });

  it("accepts normalized email sign-in while verification is pending without granting admin authority", async () => {
    records.push({ ...initial[0], id: "pending", accountCode: "candidate-generated", email: "alpha@example.invalid", emailVerifiedAt: null,
      isSyntheticFixture: false, closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: "alpha-v1" });
    const result = await login(" ALPHA@EXAMPLE.INVALID ", testPasswords["demo-marcus"]);
    expect((await session(result.cookie)).user).toMatchObject({ id: "pending", isSyntheticFixture: false, emailVerifiedAt: null, demoLabel: null });
    state.cookie = result.cookie;
    expect((await requireCandidate()).emailVerifiedAt).toBeNull();
    await expect(requireAdmin()).rejects.toMatchObject({ status: 403 });
    for (const path of ["/welcome", "/onboarding", "/dashboard", "/practice"]) {
      expect((await protectedRequest(path, result.cookie))?.headers.get("x-middleware-next")).toBe("1");
    }
  });

  it.each(["no-consent", "unapproved-synthetic"])("fails closed for %s provisioning", async (kind) => {
    records.push({ ...initial[0], id: "alpha", accountCode: "alpha", isSyntheticFixture: kind === "unapproved-synthetic",
      email: "alpha@example.invalid", emailVerifiedAt: null,
      closedAlphaConsentAcceptedAt: kind === "no-consent" ? null : new Date(), closedAlphaConsentVersion: "alpha-v1",
      role: "CANDIDATE" });
    expect(await session((await login("alpha", testPasswords["demo-marcus"])).cookie)).toBeNull();
  });

  it("allows a provisioned live reviewer through the admin console and review route guards", async () => {
    records.push({ ...initial[0], id: "live-reviewer", accountCode: "live-reviewer", role: "ADMIN_REVIEWER",
      isSyntheticFixture: false, email: "reviewer@example.invalid", closedAlphaConsentAcceptedAt: new Date(),
      closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION });
    const result = await login("reviewer@example.invalid", testPasswords["demo-marcus"]);
    expect((await session(result.cookie)).user).toMatchObject({ accountCode: "live-reviewer", role: "ADMIN_REVIEWER" });
    state.cookie = result.cookie;
    await expect(requireAdmin()).resolves.toMatchObject({ id: "live-reviewer" });
    for (const path of ["/admin", "/admin/reviews", "/admin/reviews/case-1"]) {
      expect((await protectedRequest(path, result.cookie))?.headers.get("x-middleware-next")).toBe("1");
    }
    await expect(requireCandidate()).rejects.toMatchObject({ status: 403 });
  });

  it.each(["/admin", "/admin/review/attempt-1", "/api/admin/review", "/%61dmin/review", "/admin%2Freview", "/%2fadmin/review"])("blocks a learner from %s in middleware", async (path) => {
    const result = await login("demo-marcus", testPasswords["demo-marcus"]);
    const response = await protectedRequest(path, result.cookie);
    expect(response?.status).toBe(403);
    expect(await response?.json()).toEqual({ error: "Forbidden." });
  });

  it("permits current admins through middleware but rejects them from candidate-only guards", async () => {
    const result = await login("admin-michael", testPasswords["admin-michael"]);
    expect((await protectedRequest("/admin/review/attempt-1", result.cookie))?.headers.get("x-middleware-next")).toBe("1");
    state.cookie = result.cookie;
    await expect(requireCandidate()).rejects.toMatchObject({ status: 403 });
    expect((await protectedRequest("/dashboard", result.cookie))?.status).toBe(403);
    expect((await protectedRequest("/capstone", result.cookie))?.status).toBe(403);
    expect((await protectedRequest("/welcome", result.cookie))?.status).toBe(403);
  });

  it("redirects anonymous browser navigation to sign-in while denying unauthorized mutations", async () => {
    const headers = { accept: "text/html", host: "localhost", "x-forwarded-proto": "http" };
    const response = await proxy(new NextRequest("http://localhost/dashboard", { headers }), {} as NextFetchEvent);
    expect(response?.status).toBe(307);
    expect(response?.headers.get("location")).toBe("http://localhost/login");
    const mutation = await proxy(new NextRequest("http://localhost/dashboard", { method: "POST", headers }), {} as NextFetchEvent);
    expect(mutation?.status).toBe(401);
  });

  it("serves a generic browser 404 for denied default-private HTML paths without opening the route", async () => {
    const headers = { accept: "text/html", host: "localhost", "x-forwarded-proto": "http" };
    const url = "http://localhost/unlisted-private-sentinel";
    const response = await proxy(new NextRequest(url, { headers }), {} as NextFetchEvent);
    expect(response?.status).toBe(404);
    expect(response?.headers.get("cache-control")).toBe("no-store");
    const html = await response?.text();
    expect(html).toContain("Page Not Found");
    expect(html).not.toContain("unlisted-private-sentinel");
    const head = await proxy(new NextRequest(url, { headers, method: "HEAD" }), {} as NextFetchEvent);
    expect(head?.status).toBe(404);
    expect(await head?.text()).toBe("");
    expect((await proxy(new NextRequest(url, { headers, method: "POST" }), {} as NextFetchEvent))?.status).toBe(401);
  });

  it.each(["/learner", "/dashboard", "/welcome", "/practice/1", "/capstone", "/admin", "/api/admin/review", "/api/authentication", "/future-learner-route", "/verify-email/private", "/forgot-password/private", "/reset-password/private"])("requires authentication for %s", async (path) => {
    expect((await protectedRequest(path))?.status).toBe(401);
  });

  it.each(["/", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/verify/demo-slug", "/api/auth/csrf"])("keeps %s public without a database lookup", async (path) => {
    expect((await protectedRequest(path))?.headers.get("x-middleware-next")).toBe("1");
    expect(state.findUnique).not.toHaveBeenCalled();
  });

  it.each(["DISABLED", "REVOKED"] as const)("rejects an existing cookie on the next request after %s", async (accountStatus) => {
    const result = await login("demo-marcus", testPasswords["demo-marcus"]);
    records[0].accountStatus = accountStatus;
    expect(await session(result.cookie)).toBeNull();
    expect((await protectedRequest("/dashboard", result.cookie))?.status).toBe(401);
    state.cookie = result.cookie;
    await expect(requireCandidate()).rejects.toBeInstanceOf(AuthorizationError);
  });

  it("rejects revoked session versions even when the account is active", async () => {
    const result = await login("admin-michael", testPasswords["admin-michael"]);
    records[2].sessionVersion += 1;
    expect(await session(result.cookie)).toBeNull();
    expect((await protectedRequest("/admin", result.cookie))?.status).toBe(401);
    state.cookie = result.cookie;
    await expect(requireAdmin()).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a stale admin role and fails closed on database outages", async () => {
    const result = await login("admin-michael", testPasswords["admin-michael"]);
    records[2].role = "CANDIDATE";
    expect((await protectedRequest("/admin", result.cookie))?.status).toBe(401);
    state.findUnique.mockRejectedValue(new Error("private database details"));
    expect((await protectedRequest("/dashboard", result.cookie))?.status).toBe(401);
    expect(await session(result.cookie)).toBeNull();
  });

  it("rejects tampered cookies and missing CSRF tokens", async () => {
    expect((await protectedRequest("/admin", "authjs.session-token=tampered"))?.status).toBe(401);
    const response = await handlers.POST(new NextRequest("http://localhost/api/auth/callback/credentials", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1" },
      body: new URLSearchParams({ accountCode: "demo-marcus", password: testPasswords["demo-marcus"] }),
    }));
    expect(new URL((await response.json()).url).searchParams.get("error")).not.toBeNull();
    expect(response.headers.getSetCookie().some((cookie) => cookie.startsWith("authjs.session-token="))).toBe(false);
  });
});

it("only renews the requesting cookie when a verified server mutation supplies the matching version transition", async () => {
  const { createAuthConfig } = await import("../server/auth/config");
  const { withSessionRenewal } = await import("../server/auth/session-renewal");
  const { prisma } = await import("./prisma");
  const jwt = createAuthConfig(prisma, "test-secret").callbacks!.jwt!;
  const [candidate, other] = records;
  candidate.sessionVersion = 1;
  const stale = { sub: candidate.id, sessionVersion: 0 };
  // Public session update data cannot grant the caller a newer session version or identity.
  expect(await jwt({ token: stale, user: undefined!, trigger: "update",
    session: { user: { id: candidate.id, sessionVersion: 1 } } })).toBeNull();
  await withSessionRenewal({ id: candidate.id, previousVersion: 0, nextVersion: 1 }, async () => {
    await expect(jwt({ token: { sub: other.id, sessionVersion: 0 }, user: undefined!, trigger: "update" }))
      .resolves.toMatchObject({ sub: other.id, sessionVersion: 0 });
    await expect(jwt({ token: stale, user: undefined! })).resolves.toBeNull();
    await expect(jwt({ token: stale, user: undefined!, trigger: "update" })).resolves.toMatchObject({ sub: candidate.id, sessionVersion: 1 });
    candidate.sessionVersion = 2;
    await expect(jwt({ token: stale, user: undefined!, trigger: "update" })).resolves.toBeNull();
  });
});
