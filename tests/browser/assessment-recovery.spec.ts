import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { signInCapstone } from "./capstone-fixture";
import { expect, test } from "./test";

test("an expired practice submission survives reload and same-account sign-in", async ({ page, context }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: candidate.id }, data: { onboardingCompletedAt: new Date() } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
    await db.practiceDraft.deleteMany({ where: { candidateId: candidate.id, scenarioId: scenario.id } });
    const path = `/practice/${scenario.id}?resume=yes#evaluation-heading`;
    await signInCapstone(page, "demo-marcus");
    await page.goto(path);
    const prose = "DEMO - SYNTHETIC: Both responses use the supplied reference record. Both exclude the reserve packs.";
    const written = page.getByLabel("Written Justification", { exact: true });
    await page.getByRole("radio", { name: "A and B are tied", exact: true }).check();
    for (const rating of await page.getByRole("radio", { name: "Both meet the criterion", exact: true }).all()) await rating.check();
    await written.fill(prose);
    await page.reload();
    await expect(written).toHaveValue(prose);
    await expect(page.getByText("Restored saved progress.")).toBeVisible();

    const refreshed = page.waitForResponse(response => response.url().endsWith("/api/auth/session"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    expect((await (await refreshed).json()).user.id).toBe(candidate.id);

    // Expire the cookie after preflight. The real proxy must deny the mutation without redirecting.
    await page.route(url => url.pathname === `/practice/${scenario.id}`, async route => {
      if (route.request().method() !== "POST") return route.continue();
      await context.clearCookies({ name: "authjs.session-token" });
      const denial = await route.fetch({ headers: { ...route.request().headers(), cookie: "" } });
      expect(denial.status()).toBe(401);
      await route.fulfill({ response: denial });
    });
    await written.fill(prose + " This is the final edit.");
    await page.getByRole("button", { name: "Submit Practice Evaluation" }).click();
    const back = page.getByRole("link", { name: /Sign back in with the same account/ });
    await expect(back).toBeVisible();
    await expect(written).toHaveValue(prose + " This is the final edit.");
    await page.unrouteAll();
    await back.click();
    await page.getByLabel("Email address or account identifier").fill("demo-marcus");
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(written).toHaveValue(prose + " This is the final edit.");
    await expect(page.getByRole("radio", { name: "A and B are tied", exact: true })).toBeChecked();
    await page.getByRole("button", { name: "Submit Practice Evaluation" }).click();
    await expect(page.getByRole("heading", { name: "Results & Feedback" })).toBeVisible();
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("raterready:draft:")))).toEqual([]);
  } finally { await db.$disconnect(); }
});

test("diagnostic selections survive explicit sign-out and stay scoped to their learner", async ({ page }) => {
  test.setTimeout(90000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    for (const accountCode of ["demo-marcus", "demo-elena"]) {
      const user = await db.user.findUniqueOrThrow({ where: { accountCode } });
      await db.candidateProfile.update({ where: { userId: user.id }, data: { onboardingCompletedAt: new Date(), diagnosticStatus: "IN_PROGRESS" } });
      await db.diagnosticSession.deleteMany({ where: { candidateId: user.id } });
      await db.diagnosticSession.create({ data: { candidateId: user.id, version: 2 } });
    }
    await signInCapstone(page, "demo-marcus");
    await page.goto("/diagnostic");
    const choice = page.locator('input[name="G1"][value="2"]');
    await choice.check();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL("/login");
    await signInCapstone(page, "demo-elena");
    await page.goto("/diagnostic");
    await expect(choice).not.toBeChecked();
    await page.getByRole("button", { name: "Sign Out" }).click();
    await expect(page).toHaveURL("/login");
    await signInCapstone(page, "demo-marcus");
    await page.goto("/diagnostic");
    await expect(choice).toBeChecked();
    await page.getByRole("button", { name: "Get advisory feedback" }).click();
    await expect(page).toHaveURL("/diagnostic?notice=completed");
    expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("raterready:draft:")))).toEqual([]);
  } finally { await db.$disconnect(); }
});
