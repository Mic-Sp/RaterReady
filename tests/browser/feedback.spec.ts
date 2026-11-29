import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { clearCapstones, setCoverage, signInCapstone } from "./capstone-fixture";
import { testPasswords } from "../../prisma/test-helpers";

test("learner feedback survives mail failure, stays off the active exam and reaches operator triage", async ({ page, browser }) => {
  test.setTimeout(150000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const message = `DEMO - SYNTHETIC feedback ${randomUUID()}`;
  const operator = await browser.newContext();
  let candidateId: string | undefined;
  try {
    const learner = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    candidateId = learner.id;
    await clearCapstones(db, learner.id);
    await setCoverage(db, learner.id, true);
    await db.candidateProfile.update({ where: { userId: learner.id }, data: { onboardingCompletedAt: new Date() } });
    await page.goto("/login");
    const trigger = page.getByRole("button", { name: "Feedback", exact: true });
    await expect(trigger).toHaveCount(0);
    await signInCapstone(page, "demo-marcus");
    expect((await page.request.get("/admin/feedback")).status()).toBe(403);
    await page.goto("/learn?source=private");
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Send feedback" });
    await expect(dialog.getByLabel("Category")).toBeFocused();
    for (const control of await dialog.locator("select,textarea,button").all()) {
      const bounds = await control.boundingBox();
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.getByLabel("Category").selectOption("UX");
    await dialog.getByLabel("Your note").fill(message);
    await dialog.getByRole("button", { name: "Send feedback" }).click();
    await expect(page.getByText("Feedback sent. Thank you.")).toBeVisible();
    const item = await db.testerFeedback.findFirstOrThrow({ where: { message } });
    expect(item).toMatchObject({ userId: learner.id, status: "OPEN", path: "/learn", category: "UX", browser: "Chrome" });

    await page.goto("/capstone");
    await page.getByRole("checkbox", { name: /I have read and will follow the Independent-Work Policy/ }).check();
    await page.getByRole("button", { name: "Start Qualification Exam", exact: true }).click();
    await page.getByRole("button", { name: "Resume active attempt" }).click();
    await expect(page.getByRole("timer")).toBeVisible();
    await expect(trigger).toHaveCount(0);

    const admin = await operator.newPage();
    await admin.goto("/login");
    await admin.getByLabel("Email address or account identifier").fill("admin-michael");
    await admin.getByLabel("Password", { exact: true }).fill(testPasswords["admin-michael"]);
    await admin.getByRole("button", { name: "Sign in", exact: true }).click();
    await admin.getByRole("link", { name: "Tester Feedback" }).click();
    await admin.getByLabel("Category", { exact: true }).selectOption("UX");
    await admin.getByLabel("Status", { exact: true }).selectOption("OPEN");
    await admin.getByRole("button", { name: "Filter feedback" }).click();
    const entry = admin.getByRole("region").filter({ hasText: message });
    await entry.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(admin.getByText(message)).toHaveCount(0);
    await admin.goto(`/admin/feedback?item=${item.id}`);
    await expect(entry.getByRole("heading")).toHaveText("UX / confusing · Reviewed");
    await entry.getByRole("button", { name: "Mark resolved" }).click();
    await expect(entry.getByRole("heading")).toHaveText("UX / confusing · Resolved");
  } finally {
    await operator.close();
    if (candidateId) await clearCapstones(db, candidateId);
    await db.testerFeedback.deleteMany({ where: { message } });
    await db.$disconnect();
  }
});
