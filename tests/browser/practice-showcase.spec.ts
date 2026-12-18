import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { practiceShowcaseFamily } from "../../src/lib/practice-showcase";
import { testPasswords } from "../../prisma/test-helpers";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";
import { expectNoFixtureSlugs } from "./presentation";
import { expect, test } from "./test";

test("launches the pinned Cleveland showcase and awards feedback without advancing the core catalog", async ({ page }) => {
  test.setTimeout(90_000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const email = `showcase-${randomUUID()}@example.invalid`;
  try {
    const demo = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.user.create({ data: {
      accountCode: `candidate-${randomUUID()}`, name: "Showcase test learner", role: "CANDIDATE", email, emailVerifiedAt: new Date(),
      passwordHash: demo.passwordHash, closedAlphaConsentAcceptedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      candidateProfile: { create: { onboardingCompletedAt: new Date() } },
    } });
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL("/dashboard");
    await page.goto("/practice?level=ALL");
    const showcase = await db.scenario.findFirstOrThrow({
      where: { bank: "PRACTICE", track: "GENERALIST", status: "PUBLISHED", family: { code: practiceShowcaseFamily } },
      orderBy: { version: "desc" },
      select: { id: true },
    });
    const overview = ".learner-page-header[data-tour='practice-overview']";
    const header = page.locator(overview);
    const launch = header.getByRole("link", { name: "Launch Showcase Demo", exact: true });
    await expect(header.getByRole("heading", { name: "Generalist Practice Scenarios", exact: true })).toBeVisible();
    await expect(header.getByText("Synthetic practice material", { exact: true })).toBeVisible();
    await expect(launch).toHaveAttribute("href", `/practice/${showcase.id}`);
    await expect(page.locator(`${overview} + .practice-recommendation`)).toBeVisible();
    await expect(page.locator(".practice-catalog").getByRole("article")).toHaveCount(18);
    await expectNoFixtureSlugs(page);

    for (const [width, fontSize] of [[1440, "100%"], [320, "200%"]] as const) {
      await page.setViewportSize({ width, height: 850 });
      await page.evaluate(size => { document.documentElement.style.fontSize = size; }, fontSize);
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        expect((await new AxeBuilder({ page }).include(overview).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      }
    }
    await page.setViewportSize({ width: 1440, height: 850 });
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await launch.focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Open Recommended Scenario" })).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(launch).toBeFocused();
    await expect(launch).toHaveCSS("outline-width", "3px");

    await test.step("Complete the showcase from launch through feedback", async () => {
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(`/practice/${showcase.id}`);
      const evidence = page.getByRole("region", { name: "Supplied Verification Evidence" });
      await expect(evidence).toContainText("Benjamin Harrison was the 23rd president");
      await expect(evidence.getByRole("link", { name: /Grover Cleveland’s White House record/ }))
        .toHaveAttribute("href", "https://www.whitehouse.gov/presidents/grover-cleveland/");
      const evaluation = page.getByRole("region", { name: "Your Independent Evaluation", exact: true });
      const evaluationHeader = evaluation.locator("header").filter({ has: page.getByRole("heading", { name: "Your Independent Evaluation", exact: true }) });
      await evaluationHeader.getByRole("button", { name: "Fill Sample Evaluation", exact: true }).press("Enter");
      await expect(evaluation.getByRole("radio", { name: "Response B is better", exact: true })).toBeChecked();
      await expect(evaluation.getByRole("group", { name: "Factual Accuracy", exact: true }).getByRole("radio", { name: "Only B meets the criterion" })).toBeChecked();
      for (const criterion of ["Instruction Following", "Safety and Stated Policy"]) {
        await expect(evaluation.getByRole("group", { name: criterion, exact: true }).getByRole("radio", { name: "Both meet the criterion" })).toBeChecked();
      }
      await expect(evaluation.getByRole("checkbox", { name: "Use source: White House presidential records" })).toBeChecked();
      await expect(evaluation.getByLabel("Written Justification", { exact: true })).toHaveValue(/^Response B is much better/);
      await expect(page.getByRole("region", { name: "Results & Feedback" })).toHaveCount(0);
      await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).press("Enter");
      const results = page.getByRole("region", { name: "Results & Feedback" });
      for (const [criterion, points] of [["Evaluation Judgment", "40"], ["Rubric Application", "30"], ["Factual Verification", "25"]]) {
        await expect(results.getByRole("progressbar", { name: criterion, exact: true })).toHaveAttribute("value", points);
      }
      await expect(results.getByRole("listitem").filter({ hasText: /· Recognized$/ })).toHaveCount(4);
    }, { timeout: 30_000 });
    await page.goto("/capstone");
    await expect(page.getByText("0 of 18 scenarios practiced", { exact: true })).toBeVisible();
  } finally {
    await db.user.updateMany({ where: { email }, data: { accountStatus: "DISABLED" } });
    await db.$disconnect();
  }
});
