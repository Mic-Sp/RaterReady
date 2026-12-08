import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expect, test, type Page } from "./test";

const stages = ["Learn the Evaluation Method", "Practice with Feedback", "85%+ Qualification Exam", "Owner-Reviewed Credential and Opportunities"];

/** Compare the trigger against the existing header layout at the current width and text size. */
async function checkHeaderHeight(page: Page) {
  const trigger = page.getByRole("button", { name: "How it works", exact: true });
  const dimensions = await trigger.evaluate((button: HTMLButtonElement) => {
    const header = button.closest("header")!;
    const height = header.getBoundingClientRect().height;
    const theme = header.querySelector(".theme-switcher")!.getBoundingClientRect();
    const bounds = button.getBoundingClientRect();
    button.style.display = "none";
    const baseline = header.getBoundingClientRect().height;
    button.style.removeProperty("display");
    return { height, baseline, offset: Math.abs((theme.top + theme.height / 2) - (bounds.top + bounds.height / 2)) };
  });
  expect(dimensions.height).toBe(dimensions.baseline);
  expect(dimensions.offset).toBeLessThan(2);
  return dimensions.height;
}

test("public visitors can open, skip through and replay the workflow without navigating", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  const trigger = page.getByRole("button", { name: "How it works", exact: true });
  const dialog = page.getByRole("dialog", { name: "How RaterReady Works" });
  await expect(trigger.getByText("How it works")).toBeVisible();
  const height = await checkHeaderHeight(page);
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Switch to dark theme" }).focus();
  await page.keyboard.press("Tab");
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("heading", { level: 2 })).toBeFocused();
  expect((await page.locator(".site-header").boundingBox())!.height).toBe(height);
  await dialog.getByRole("button", { name: "Step 3: Exam" }).press("Enter");
  await expect(dialog.getByRole("heading", { name: stages[2] })).toBeFocused();
  await dialog.getByRole("button", { name: "Back" }).press("Enter");
  await expect(dialog.getByRole("heading", { name: stages[1] })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.press("Space");
  await expect(dialog.getByRole("heading", { name: stages[0] })).toBeVisible();
  await dialog.getByRole("button", { name: "Close walkthrough" }).press("Enter");
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL("/login");
});

test("walkthrough contains keyboard focus and preserves the learner’s workspace in both themes and at 200% text size", async ({ page }) => {
  test.setTimeout(90_000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const scenario = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE", track: "GENERALIST", status: "PUBLISHED" } });
    const path = `/practice/${scenario.id}`;
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill("demo-marcus");
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/(dashboard|onboarding|welcome)$/);
    await page.goto(path);
    const notes = page.getByLabel("Written justification", { exact: true });
    const draft = "DEMO - SYNTHETIC: My evaluation is still in progress.";
    await notes.fill(draft);
    const trigger = page.getByRole("button", { name: "How it works", exact: true });
    const dialog = page.getByRole("dialog", { name: "How RaterReady Works" });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      for (const [width, zoom] of [[1440, "100%"], [320, "200%"]] as const) {
        await page.setViewportSize({ width, height: 740 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, zoom);
        const height = await checkHeaderHeight(page);
        await trigger.press("Enter");
        await expect(dialog).toBeVisible();
        expect((await page.locator(".site-header").boundingBox())!.height).toBe(height);
        await page.keyboard.press("Shift+Tab");
        await expect(dialog.getByRole("button", { name: "Next", exact: true })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(dialog.getByRole("button", { name: "Close walkthrough" })).toBeFocused();
        for (const [index, name] of stages.entries()) {
          await expect(dialog.getByRole("heading", { name, exact: true })).toBeVisible();
          await expect(dialog.locator('[aria-current="step"]')).toHaveAccessibleName(new RegExp(`Step ${index + 1}:`));
          expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
          if (index < stages.length - 1) await dialog.getByRole("button", { name: "Next", exact: true }).press("Enter");
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect((await new AxeBuilder({ page }).include(".product-walkthrough").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
        await dialog.getByRole("button", { name: "Done" }).press("Enter");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
        await expect(page).toHaveURL(path);
        await expect(notes).toHaveValue(draft);
      }
    }
  } finally { await db.$disconnect(); }
});
