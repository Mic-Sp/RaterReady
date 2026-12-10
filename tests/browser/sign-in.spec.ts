import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectSyntheticBadges } from "./presentation";
import { REGISTRATION_SIGN_IN_NOTICE } from "../../src/app/login/form-state";

/** Real form entry and keyboard submission; credentials are local synthetic fixtures only. */
async function signIn(page: Page, accountCode: keyof typeof testPasswords) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[accountCode]);
  await page.getByLabel("Password", { exact: true }).press("Enter");
}

/** Automated WCAG checks include contrast; keyboard/zoom checks supplement the rules engine. */
async function checkAccessibility(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(result.violations).toEqual([]);
  if (await page.locator('[data-synthetic-badge="true"]').count()) await expectSyntheticBadges(page);
}

test("public auth pages send baseline browser security headers", async ({ request }) => {
  const response = await request.get("/login");
  expect(response.headers()).toMatchObject({
    "content-security-policy": "frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
});

test("public sign-in semantics, keyboard controls, mobile reflow and WCAG checks", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: "Welcome Back." })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("sign-in.png"), fullPage: true });
  await expect(page.getByRole("banner")).toContainText("Closed Alpha");
  await expect(page.getByRole("link", { name: "New Here? Create a Free Learner Account", exact: true })).toHaveAttribute("href", "/register");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email address or account identifier", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.locator("#account-error")).toBeVisible();
  await expect(page.getByLabel("Email address or account identifier", { exact: true })).toBeFocused();
  await checkAccessibility(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await expect(page.getByRole("button", { name: "Sign In", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await checkAccessibility(page);
});

test("the secondary registration link follows sign-in and reflows at 320px and 200% text", async ({ page }) => {
  await page.goto("/login?notice=registration-sign-in");
  await expect(page.getByRole("status", { name: "Registration sign-in notice" })).toHaveText(REGISTRATION_SIGN_IN_NOTICE);
  const cta = page.getByRole("link", { name: "New Here? Create a Free Learner Account", exact: true });
  const submit = page.getByRole("button", { name: "Sign In", exact: true });
  await expect(submit).toHaveClass(/primary-button/);
  await expect(cta).toHaveClass("inline-link");
  expect((await cta.boundingBox())!.y).toBeGreaterThan((await submit.boundingBox())!.y);
  await submit.focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Forgot Your Password?" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(cta).toBeFocused();
  await expect(cta).toHaveCSS("outline-width", "3px");
  await checkAccessibility(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await checkAccessibility(page);
  await cta.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/register");
});

for (const [accountCode, destination, name, heading] of [
  ["demo-marcus", "/dashboard", "Marcus Vance", "Your Candidate Dashboard"],
  ["demo-elena", "/dashboard", "Elena Rostova", "Your Candidate Dashboard"],
  ["admin-michael", "/admin", "Michael Anthony Sprague", "Admin Reviewer Console"],
] as const) {
  test(`${accountCode} signs in, routes by role, and signs out`, async ({ page }) => {
    await signIn(page, accountCode);
    if (destination === "/dashboard") {
      const chooseLevel = page.getByRole("button", { name: accountCode === "demo-marcus" ? "Choose Foundations" : "Choose Advanced Calibration", exact: true });
      await expect(chooseLevel.or(page.getByRole("heading", { name: heading, exact: true }))).toBeVisible();
      if (await chooseLevel.isVisible()) await chooseLevel.click();
    }
    await expect(page).toHaveURL(new RegExp(`${destination}(?:\\?.*)?$`));
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    await expect(page.getByRole("banner").getByText("DEMO - SYNTHETIC", { exact: true })).toHaveCount(1);
    await expect(page.locator(".site-header > .demo-notice")).toHaveCount(0);
    await checkAccessibility(page);
    await page.goto("/login");
    await expect(page).toHaveURL(destination);
    const wrongRolePath = destination === "/admin" ? "/dashboard" : "/admin";
    const denial = await page.goto(wrongRolePath);
    expect(denial?.status()).toBe(403);
    await page.goto(destination);
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page).toHaveURL("/login");
    await page.goto(destination);
    await expect(page).toHaveURL("/login");
  });
}

test("unknown, incorrect and disabled credentials produce the same generic live-region error", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const attempt = async (accountCode: string, password: string) => {
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("We couldn’t sign you in.");
    await expect(page.getByRole("status")).toBeFocused();
    return page.getByRole("status").innerText();
  };
  try {
    const incorrect = await attempt("demo-marcus", "incorrect demo password");
    expect(await attempt("unknown-account", "incorrect demo password")).toBe(incorrect);
    await db.user.update({ where: { accountCode: "demo-marcus" }, data: { accountStatus: "DISABLED" } });
    expect(await attempt("demo-marcus", testPasswords["demo-marcus"])).toBe(incorrect);
    await checkAccessibility(page);
  } finally {
    await db.user.update({ where: { accountCode: "demo-marcus" }, data: { accountStatus: "ACTIVE" } });
    await db.$disconnect();
  }
});

test("optional Google sign-in respects configuration, keyboard order, themes and text reflow", async ({ page, baseURL }) => {
  test.setTimeout(60000);
  await page.goto("/login");
  const button = page.getByRole("button", { name: "Continue with Google" });
  if (process.env.BROWSER_TEST_GOOGLE !== "true") {
    await expect(button).toHaveCount(0);
    expect(await (await page.request.get("/api/auth/providers")).json()).not.toHaveProperty("google");
    return;
  }
  const googlePanel = page.locator(".auth-card .google-sign-in");
  await expect(page.getByText("Or", { exact: true })).toBeVisible();
  await expect(googlePanel.getByRole("checkbox", { name: /I accept the Closed Alpha terms/ })).toBeVisible();
  await expect(googlePanel.getByText("Read the Closed Alpha Terms", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "New Here? Create a Free Learner Account" }).focus();
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-width", "3px");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    await expect(button).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await checkAccessibility(page);
  }
  await page.context().route("https://accounts.google.com/**", route => route.fulfill({ body: "Synthetic provider destination" }));
  await page.getByRole("checkbox", { name: /I accept the Closed Alpha terms/ }).check();
  await button.press("Enter");
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const request = new URL(page.url()).searchParams;
  expect(request.get("redirect_uri")).toBe(`${baseURL}/api/auth/callback/google`);
  expect(request.get("code_challenge_method")).toBe("S256");
  expect(request.get("state")).toBeTruthy();
  const sub = crypto.randomUUID();
  const callback = new URL(request.get("redirect_uri")!);
  callback.searchParams.set("state", request.get("state")!);
  callback.searchParams.set("code", sub + "." + request.get("nonce"));
  const response = await page.request.get(callback.href, { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  expect(response.headers().location).toBe(`${baseURL}/dashboard`);
  expect(response.headersArray().filter(header => header.name.toLowerCase() === "set-cookie")
    .map(header => header.value.split("=", 1)[0])).toContain("authjs.session-token");
  const session = await (await page.request.get("/api/auth/session")).json();
  expect(session.user).toMatchObject({ role: "CANDIDATE", isSyntheticFixture: false });
  expect(session.user).not.toHaveProperty("email");
  await page.goto(response.headers().location);
  await expect(page).toHaveURL("/onboarding");
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const account = await db.user.findUniqueOrThrow({ where: { googleSubject: sub } });
    expect(account.id).toBe(session.user.id);
  } finally { await db.$disconnect(); }
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL("/login");

  const assessment = "/diagnostic?resume=yes#diagnostic-heading";
  await page.goto(`/login?redirectTo=${encodeURIComponent(assessment)}`);
  await button.click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const retry = new URL(page.url()).searchParams;
  callback.searchParams.set("state", retry.get("state")!);
  callback.searchParams.set("code", sub + "." + retry.get("nonce"));
  const resumed = await page.request.get(callback.href, { maxRedirects: 0 });
  expect(resumed.status()).toBe(302);
  expect(resumed.headers().location).toBe(`${baseURL}${assessment}`);
  expect((await (await page.request.get("/api/auth/session")).json()).user.id).toBe(session.user.id);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await expect(page).toHaveURL("/login");

  await button.click();
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const cancellation = new URLSearchParams({ error: "access_denied", state: new URL(page.url()).searchParams.get("state")! });
  await page.goto("/api/auth/callback/google?" + cancellation);
  await expect(page).toHaveURL(/\/login\?error=/);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Sign-in didn’t finish");
});
