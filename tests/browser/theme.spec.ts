import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { testPasswords } from "../../prisma/test-helpers";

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
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(account === "demo-marcus" ? "/dashboard" : "/admin");
}

test("theme follows the OS, persists keyboard choices, and applies before hydration", async ({ page }) => {
  const hydrationErrors: string[] = [];
  page.on("console", message => {
    if (message.type() === "error" && /hydrat|did not match/i.test(message.text())) hydrationErrors.push(message.text());
  });
  page.on("pageerror", error => hydrationErrors.push(error.message));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expectTheme(page, "dark");
  const options = page.getByRole("group", { name: "Color theme" });
  const system = options.getByRole("button", { name: "System", exact: true });
  const light = options.getByRole("button", { name: "Light", exact: true });
  const dark = options.getByRole("button", { name: "Dark", exact: true });
  await expect(system).toHaveAttribute("aria-pressed", "true");
  for (const control of [system, light, dark]) {
    const bounds = (await control.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }
  await light.press("Enter");
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await expect(light).toHaveCSS("outline-width", "3px");
  await expectTheme(page, "light");

  // Block the framework bundles to verify an opposite-OS override without React.
  const scripts = "**/_next/static/**/*.js";
  await page.route(scripts, route => route.abort());
  await page.reload();
  await expectTheme(page, "light");
  await page.unroute(scripts);

  await page.reload();
  await expect(light).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ colorScheme: "light" });
  await dark.press("Space");
  await expect(dark).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await expectTheme(page, "dark");
  await page.reload();
  await expectTheme(page, "dark");
  await expect(dark).toHaveAttribute("aria-pressed", "true");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.emulateMedia({ colorScheme: "light" });
  await expectTheme(page, "dark");
  await system.press("Enter");
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await expectTheme(page, "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expectTheme(page, "dark");
  await page.reload();
  await expect(system).toHaveAttribute("aria-pressed", "true");
  await expectTheme(page, "dark");
  expect(hydrationErrors).toEqual([]);
});

test("dark theme passes axe on learner pages, feedback modal, and operator views", async ({ page, browser }) => {
  test.setTimeout(120000);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/login");
  await expectTheme(page, "dark");
  await checkAccessibility(page, "/login");
  await signIn(page, "demo-marcus");

  const paths = ["/dashboard", "/learn/G1", "/practice", "/technical-preview", "/capstone"];
  for (const path of paths) {
    await page.goto(path);
    await expectTheme(page, "dark");
    await checkAccessibility(page, path);
  }
  await page.goto("/technical-preview");
  await page.getByRole("link", { name: "Open scenario", exact: true }).first().click();
  await expect(page.locator(".code-response").first()).toBeVisible();
  await checkAccessibility(page, "Technical preview workspace");
  await page.goto("/learn");
  await page.setViewportSize({ width: 320, height: 740 });
  const feedback = page.getByRole("button", { name: "Feedback", exact: true });
  await feedback.click();
  await expect(page.getByRole("dialog", { name: "Send feedback" })).toBeVisible();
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
