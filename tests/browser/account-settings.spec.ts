import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";
import { expect, test, type Page } from "./test";

const initialPassword = testPasswords["demo-marcus"];
const newPassword = "SilverBirch7!brook";

async function login(page: Page, identifier: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier").fill(identifier);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
}

async function completeGoogle(page: Page, button: "Connect Google" | "Continue with Google", subject: string) {
  await page.context().route("https://accounts.google.com/**", route => route.fulfill({ body: "Synthetic provider destination" }));
  await page.getByRole("button", { name: button, exact: true }).press("Enter");
  await expect(page).toHaveURL(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const params = new URL(page.url()).searchParams;
  const callback = new URL(params.get("redirect_uri")!);
  callback.searchParams.set("state", params.get("state")!);
  callback.searchParams.set("code", `${subject}.${params.get("nonce")}`);
  const response = await page.request.get(callback.href, { maxRedirects: 0 });
  expect(response.status()).toBe(302);
  await page.goto(response.headers().location);
}

test("account settings update the header and rotate other sessions while preserving this browser", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  const subject = randomUUID();
  const email = `${subject}@example.invalid`;
  try {
    const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const candidate = await db.user.create({ data: {
      accountCode: `candidate-${randomUUID()}`, email, emailVerifiedAt: new Date(), name: "Account settings learner",
      passwordHash: demo.passwordHash, role: "CANDIDATE", closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      candidateProfile: { create: { onboardingCompletedAt: new Date(), diagnosticStatus: "COMPLETED",
        diagnostic: { create: { status: "COMPLETED", feedbackJson: {}, suggestedLevel: "INTERMEDIATE", completedAt: new Date() } } } },
    } });
    await login(other, email, initialPassword);
    await expect(other).toHaveURL("/dashboard");
    await login(page, email, initialPassword);
    await expect(page).toHaveURL("/dashboard");
    await page.getByRole("link", { name: "Your Account", exact: true }).press("Enter");
    await expect(page).toHaveURL("/account");
    const profile = page.getByRole("region", { name: "Profile and Overview" });
    await expect(profile).toContainText(email);
    await expect(profile).toContainText("Candidate");
    await expect(profile).toContainText("Open Beta");
    await expect(profile).toContainText("Member since");
    await expect(profile).toContainText("Intermediate");
    await expect(page.getByRole("region", { name: "Training and Credentials" })).toContainText("0 of 18 scenarios practiced");
    await expect(page.getByRole("region", { name: "Danger Zone" }).getByText("Delete my account", { exact: true })).toBeVisible();

    await page.getByLabel("Display name", { exact: true }).fill("Cedar Learner");
    await page.getByRole("button", { name: "Save display name" }).press("Enter");
    await expect(profile.getByRole("status")).toHaveText("Display name saved.");
    await expect(page.getByRole("banner")).toContainText("Cedar Learner");
    expect((await db.user.findUniqueOrThrow({ where: { id: candidate.id } })).name).toBe("Cedar Learner");

    const security = page.getByRole("region", { name: "Security and Sign-In Methods" });
    await expect(security).toContainText("Password sign-in enabled");
    const password = security.getByRole("form", { name: "Change Password", exact: true });
    const current = password.getByLabel("Current password", { exact: true });
    const next = password.getByLabel("New password", { exact: true });
    const confirmation = password.getByLabel("Confirm new password", { exact: true });
    await expect(current).toHaveAttribute("autocomplete", "current-password");
    await expect(next).toHaveAttribute("autocomplete", "new-password");
    await expect(current).toHaveAttribute("type", "password");
    await expect(next).toHaveAttribute("type", "password");
    await current.fill("Wrong7!password");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(value => navigator.clipboard.writeText(value), newPassword);
    await next.press("Control+V");
    await expect(next).toHaveValue(newPassword);
    await confirmation.fill(newPassword);
    await page.setViewportSize({ width: 320, height: 800 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
      await current.focus();
      await page.keyboard.press("Tab");
      const showCurrent = password.getByRole("button", { name: "Show current password", exact: true });
      await expect(showCurrent).toBeFocused();
      await expect(showCurrent).toHaveCSS("outline-width", "3px");
      await page.keyboard.press("Space");
      await expect(current).toHaveAttribute("type", "text");
      await expect(next).toHaveAttribute("type", "password");
      await expect(password.getByRole("button", { name: "Hide current password", exact: true })).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Tab");
      await expect(next).toBeFocused();
      await page.keyboard.press("Tab");
      const showNext = password.getByRole("button", { name: "Show new password", exact: true });
      await expect(showNext).toBeFocused();
      await page.keyboard.press("Enter");
      const hideNext = password.getByRole("button", { name: "Hide new password", exact: true });
      await expect(hideNext).toHaveAttribute("aria-pressed", "true");
      await expect(next).toHaveAttribute("type", "text");
      await expect(next).toHaveValue(newPassword);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      await hideNext.press("Enter");
      await expect(next).toHaveAttribute("type", "password");
      await expect(showNext).toHaveAttribute("aria-pressed", "false");
      await expect(next).toHaveValue(newPassword);
      await password.getByRole("button", { name: "Hide current password", exact: true }).press("Space");
      await expect(current).toHaveAttribute("type", "password");
      await expect(current).toHaveValue("Wrong7!password");
    }

    await password.getByRole("button", { name: "Change Password" }).press("Enter");
    await expect(password.getByRole("alert")).toHaveText("Your current password is incorrect.");
    await expect(current).toBeFocused();
    expect((await db.user.findUniqueOrThrow({ where: { id: candidate.id } })).sessionVersion).toBe(candidate.sessionVersion);

    await current.fill(initialPassword);
    await next.fill(newPassword);
    await confirmation.fill("Different6!spruce");
    await password.getByRole("button", { name: "Change Password" }).press("Enter");
    await expect(password.getByRole("alert")).toHaveText("The new passwords don’t match.");
    await expect(confirmation).toBeFocused();
    expect((await db.user.findUniqueOrThrow({ where: { id: candidate.id } })).sessionVersion).toBe(candidate.sessionVersion);

    await current.fill(initialPassword);
    await next.fill(newPassword);
    await confirmation.fill(newPassword);
    await password.getByRole("button", { name: "Change Password" }).press("Enter");
    await expect(security.getByText("Password saved. Other sessions were signed out.", { exact: true })).toBeVisible();
    await expect(current).toHaveValue("");
    await expect(next).toHaveValue("");
    await expect(confirmation).toHaveValue("");
    expect(await (await other.request.get("/api/auth/session")).json()).toBeNull();
    expect((await (await page.request.get("/api/auth/session")).json()).user).toMatchObject({ id: candidate.id, sessionVersion: candidate.sessionVersion + 1 });

    await login(other, email, initialPassword);
    await expect(other.getByRole("status")).toContainText("We couldn’t sign you in");
    await login(other, email, newPassword);
    await expect(other).toHaveURL("/dashboard");
    const sessions = security.getByRole("form", { name: "Session Security" });
    await sessions.getByRole("button", { name: "Sign Out of Other Sessions" }).press("Enter");
    await expect(security.getByText("Other sessions were signed out.", { exact: true })).toBeVisible();
    expect(await (await other.request.get("/api/auth/session")).json()).toBeNull();
    await page.reload();
    await expect(page).toHaveURL("/account?notice=sessions-revoked");

    if (process.env.BROWSER_TEST_GOOGLE === "true") {
      await completeGoogle(page, "Connect Google", subject);
      await expect(page).toHaveURL("/account?notice=google-linked");
      await expect(security.getByText("Connected", { exact: true })).toBeVisible();
      await expect(security.getByRole("button", { name: "Connect Google" })).toHaveCount(0);
    }
  } finally {
    await otherContext.close();
    await db.user.updateMany({ where: { email }, data: { accountStatus: "DISABLED" } });
    await db.$disconnect();
  }
});

test("Google-only learners can set a password without losing their current session", async ({ page }) => {
  test.setTimeout(60_000);
  test.skip(process.env.BROWSER_TEST_GOOGLE !== "true", "Requires the local Google OAuth fixture");
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const subject = randomUUID();
  const email = `${subject}@example.invalid`;
  try {
    await page.goto("/login");
    await page.getByRole("checkbox", { name: /I accept the Open Beta terms/ }).check();
    await completeGoogle(page, "Continue with Google", subject);
    await page.goto("/account");
    const security = page.getByRole("region", { name: "Security and Sign-In Methods" });
    await expect(security.getByText("Connected", { exact: true })).toBeVisible();
    await expect(security).toContainText("No password set");
    await expect(security).toContainText("You currently sign in with Google.");
    await expect(security.getByRole("form", { name: "Change Password", exact: true })).toHaveCount(0);
    const password = security.getByRole("form", { name: "Set Password", exact: true });
    await expect(password.getByLabel("Current password", { exact: true })).toHaveCount(0);
    const next = password.getByLabel("New password", { exact: true });
    await expect(next).toHaveAttribute("type", "password");
    await next.fill(newPassword);
    await password.getByRole("button", { name: "Show new password", exact: true }).press("Enter");
    await expect(next).toHaveAttribute("type", "text");
    await expect(next).toHaveValue(newPassword);
    await password.getByRole("button", { name: "Hide new password", exact: true }).press("Enter");
    await expect(next).toHaveAttribute("type", "password");
    await password.getByRole("button", { name: "Set Password" }).press("Enter");
    await expect(security).toContainText("Password saved. Other sessions were signed out.");
    await expect(security.getByRole("form", { name: "Change Password", exact: true })).toBeVisible();
    await expect(page).toHaveURL("/account?notice=password-saved");
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await expect(page).toHaveURL("/login");
    await login(page, email, newPassword);
    await expect(page).toHaveURL("/onboarding");
  } finally {
    await db.user.updateMany({ where: { email }, data: { accountStatus: "DISABLED" } });
    await db.$disconnect();
  }
});

test("shared demo and owner settings are read-only", async ({ page }) => {
  await login(page, "admin-michael", testPasswords["admin-michael"]);
  await expect(page).toHaveURL("/admin");
  await page.getByRole("link", { name: "Your Account", exact: true }).press("Enter");
  const profile = page.getByRole("region", { name: "Profile and Overview" });
  await expect(profile.getByText("Owner", { exact: true })).toBeVisible();
  await expect(profile.getByText("Reviewer", { exact: true })).toBeVisible();
  await expect(profile.getByText("Open Beta", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Training and Credentials" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL("/login");

  await login(page, "demo-marcus", initialPassword);
  await expect(page).toHaveURL(/\/(dashboard|onboarding)$/);
  await page.goto("/account");
  await expect(profile.getByText("Candidate", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Training and Credentials" })).toBeVisible();
  for (const label of ["Save display name", "Change Password", "Connect Google", "Sign Out of Other Sessions"]) {
    await expect(page.getByRole("button", { name: label, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText("Delete my account", { exact: true })).toHaveCount(0);
});
