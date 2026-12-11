import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { setCoverage } from "./capstone-fixture";

const canvas = { light: "rgb(238, 242, 246)", dark: "rgb(16, 23, 35)" };

async function expectTheme(page: Page, theme: keyof typeof canvas) {
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(page.locator("html")).toHaveCSS("color-scheme", theme);
  await expect(page.locator("body")).toHaveCSS("background-color", canvas[theme]);
}

async function checkAccessibility(page: Page, path: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) })), path).toEqual([]);
}

async function signIn(page: Page, account: "demo-marcus" | "admin-michael") {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(account);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[account]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(account === "demo-marcus" ? "/dashboard" : "/admin");
}

test("theme follows the OS, persists keyboard choices, and applies before hydration", async ({ page, browser }) => {
  const hydrationErrors: string[] = [];
  page.on("console", message => {
    if (message.type() === "error" && /hydrat|did not match/i.test(message.text())) hydrationErrors.push(message.text());
  });
  page.on("pageerror", error => hydrationErrors.push(error.message));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expectTheme(page, "dark");
  const toggle = page.getByRole("button", { name: /^Switch to (Light|Dark) Mode$/ });
  await expect(toggle).toHaveCount(1);
  await expect(toggle).toHaveAccessibleName("Switch to Light Mode");
  await expect(toggle).toHaveAttribute("title", "Switch to Light Mode");
  await expect(toggle.getByText("Light", { exact: true })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "light");
  await expect(toggle).toHaveAccessibleName("Switch to Dark Mode");
  await expect(toggle).toHaveAttribute("title", "Switch to Dark Mode");
  await expect(toggle.getByText("Dark", { exact: true })).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(toggle).toHaveAccessibleName("Switch to Light Mode");
  expect(await page.evaluate(() => localStorage.getItem("raterready-theme"))).toBeNull();
  const bounds = (await toggle.boundingBox())!;
  expect(bounds.width).toBeGreaterThanOrEqual(44);
  expect(bounds.height).toBe(44);
  await toggle.press("Enter");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(toggle).toHaveCSS("outline-width", "3px");
  await expectTheme(page, "light");

  // Block bundles in a separate document so the hydrated page keeps its router and HMR connection.
  const context = await browser.newContext({ storageState: await page.context().storageState(), colorScheme: "dark" });
  try {
    const unhydrated = await context.newPage();
    await unhydrated.route("**/_next/static/**/*.js", route => route.abort());
    await unhydrated.goto(page.url());
    await expectTheme(unhydrated, "light");
  } finally {
    await context.close();
  }

  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await page.emulateMedia({ colorScheme: "light" });
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("banner").getByRole("link", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await expectTheme(page, "dark");
  await page.reload();
  await expectTheme(page, "dark");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "dark");
  expect(await page.evaluate(() => localStorage.getItem("raterready-theme"))).toBe("dark");

  // A stored System choice from the previous UI still follows the OS.
  await page.evaluate(() => localStorage.setItem("raterready-theme", "system"));
  await page.reload();
  await expectTheme(page, "light");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.press("Enter");
  await expectTheme(page, "dark");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "dark");
  expect(await page.evaluate(() => localStorage.getItem("raterready-theme"))).toBe("dark");
  expect(hydrationErrors).toEqual([]);
});

test("light and dark surfaces stay distinct and dark mode passes axe across learner and admin views", async ({ page, browser }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const learner = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await setCoverage(db, learner.id, false);
    await db.candidateProfile.update({ where: { userId: learner.id }, data: { onboardingCompletedAt: new Date() } });
  } finally {
    await db.$disconnect();
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/login");
  await expectTheme(page, "dark");
  await checkAccessibility(page, "/login");
  await signIn(page, "demo-marcus");
  await expect(page.getByRole("banner").getByRole("button", { name: "Switch to Light Mode" })).toHaveCSS("height", "44px");

  const shell = page.locator(".learner-page");
  const card = shell.locator(".learning-card").first();
  const feedback = page.getByRole("button", { name: "Feedback", exact: true });
  for (const [label, theme] of [["Switch to Light Mode", "light"], ["Switch to Dark Mode", "dark"]] as const) {
    await page.goto("/practice");
    await page.getByRole("button", { name: label }).click();
    await expectTheme(page, theme);
    await expect(shell).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(shell).toHaveCSS("border-top-width", "0px");
    const cardFill = await card.evaluate(node => getComputedStyle(node).backgroundColor);
    const header = page.getByRole("banner");
    const headerFill = await header.evaluate(node => getComputedStyle(node).backgroundColor);
    expect(new Set([canvas[theme], cardFill, headerFill]).size).toBe(3);
    await expect(header.getByText("Candidate", { exact: true })).toHaveCSS("border-top-width", "0px");
    await expect(header.getByRole("button", { name: "Sign Out" })).toHaveCSS("border-top-width", "1px");
    await expect(header.getByRole("button", { name: "How It Works" })).toHaveCSS("border-top-width", "1px");
    await expect(header.getByRole("button", { name: theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode" })).toBeVisible();
    await expect(header).toHaveCSS("border-bottom-color", theme === "light" ? "rgb(199, 210, 254)" : "rgb(83, 97, 133)");
    await expect(header).toHaveCSS("box-shadow", /0px 2px 10px/);
    await expect(header).toHaveCSS("backdrop-filter", "blur(12px)");
    await expect(card).toHaveCSS("border-top-width", "1px");
    await expect(card).toHaveCSS("transform", "none");
    const rest = await card.evaluate(node => {
      const style = getComputedStyle(node);
      return { border: style.borderTopColor, shadow: style.boxShadow };
    });
    expect(rest.shadow).not.toBe("none");
    await expect(feedback).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(feedback).toHaveCSS("border-top-width", "1px");
    await expect(feedback).not.toHaveCSS("box-shadow", "none");
    await card.hover();
    await expect(card).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -2)");
    await expect(card).not.toHaveCSS("border-top-color", rest.border);
    await expect(card).not.toHaveCSS("box-shadow", rest.shadow);
    await checkAccessibility(page, `/practice (${theme})`);
    await page.goto("/dashboard");
    await page.mouse.move(0, 0);
    const footer = page.locator(".site-footer");
    await expect(footer).toHaveCSS("text-align", "center");
    await expect(footer.getByText("RaterReady is independent and has no third-party endorsement.")).toHaveCSS("font-size", "14px");
    await expect(page.getByText("Credentials are issued after owner review confirms a passing score.")).toHaveCSS("font-size", "14px");
    const practice = page.getByRole("region", { name: "Generalist Practice Progress" });
    await expect(page.locator(".learning-dashboard")).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const dashboardHeader = page.locator(".dashboard-header");
    await expect(dashboardHeader).toHaveCSS("background-image", /^linear-gradient/);
    await expect(dashboardHeader).toHaveCSS("overflow", "hidden");
    const layers = dashboardHeader.locator(":scope > [aria-hidden='true']");
    await expect(layers).toHaveCount(2);
    await expect(layers.first()).toHaveCSS("filter", /^blur/);
    await expect(layers.last()).toHaveCSS("background-size", "22px 22px");
    await expect(layers.last()).toHaveCSS("mask-image", /^radial-gradient/);
    await expect(layers.last()).toHaveCSS("opacity", theme === "light" ? "0.45" : "0.3");
    const journey = page.getByRole("list", { name: "Your Generalist journey" });
    const currentStep = journey.locator('[aria-current="step"]');
    const inactiveFill = await journey.locator("li:not([aria-current])").first().evaluate(node => getComputedStyle(node).backgroundColor);
    await expect(currentStep).not.toHaveCSS("background-color", inactiveFill);
    await expect(currentStep).not.toHaveCSS("box-shadow", "none");
    await expect(practice).toHaveCSS("border-radius", "16px");
    await expect(practice).not.toHaveCSS("box-shadow", "none");
    await expect(practice).not.toHaveCSS("background-color", canvas[theme]);
    if (theme === "light") await expect(practice).toHaveCSS("background-color", "rgb(255, 255, 255)");
    const focusCard = practice.locator(".dashboard-up-next .learning-card");
    const sectionFill = await practice.evaluate(node => getComputedStyle(node).backgroundColor);
    await expect(focusCard).not.toHaveCSS("background-color", sectionFill);
    await expect(focusCard).toHaveCSS("border-radius", "12px");
    const practiceAction = focusCard.getByRole("link");
    await expect(practiceAction).toHaveClass(/secondary-button/);
    const actionFill = await practiceAction.evaluate(node => getComputedStyle(node).backgroundColor);
    await practiceAction.hover();
    await expect(practiceAction).not.toHaveCSS("background-color", actionFill);
    await expect(page.locator(".learning-dashboard .primary-button")).toHaveCount(1);
    await focusCard.hover();
    await expect(focusCard).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -2)");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(focusCard).toHaveCSS("transform", "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });
  }

  const paths = ["/dashboard", "/learn", "/learn/G1", "/practice", "/technical-preview", "/capstone", "/opportunities"];
  for (const path of paths) {
    await page.goto(path);
    await expectTheme(page, "dark");
    await checkAccessibility(page, path);
  }
  await page.goto("/technical-preview");
  await page.getByRole("link", { name: "Open Scenario", exact: true }).first().click();
  await expect(page.locator(".code-response").first()).toBeVisible();
  await checkAccessibility(page, "Technical preview workspace");
  await page.goto("/learn");
  await page.setViewportSize({ width: 320, height: 740 });
  await feedback.click();
  await expect(page.getByRole("dialog", { name: "Send Feedback" })).toBeVisible();
  await checkAccessibility(page, "Feedback dialog at 320px");
  await page.keyboard.press("Escape");
  await expect(feedback).toBeFocused();

  const context = await browser.newContext({ colorScheme: "dark" });
  try {
    const admin = await context.newPage();
    await signIn(admin, "admin-michael");
    for (const path of ["/admin", "/admin/users", "/admin/telemetry", "/admin/feedback"]) {
      await admin.goto(path);
      await expectTheme(admin, "dark");
      await checkAccessibility(admin, path);
    }
  } finally {
    await context.close();
  }
});
