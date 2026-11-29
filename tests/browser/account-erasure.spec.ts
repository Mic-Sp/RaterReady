import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { testPasswords } from "../../prisma/test-helpers";

const password = "River9!x";

async function register(page: Page, email: string) {
  await page.goto("/register");
  await page.getByLabel("Email address", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create learner account", exact: true }).click();
  await expect(page).toHaveURL("/welcome");
}

test("the operator can erase a learner, revoke its session, and free its email", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const context = await browser.newContext();
  const learner = await context.newPage();
  const email = `erase-${randomUUID()}@example.invalid`;
  try {
    await register(learner, email);
    const oldAccount = await db.user.findUniqueOrThrow({ where: { email } });
    await page.goto("/login");
    await page.getByLabel("Email address or account identifier", { exact: true }).fill("admin-michael");
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["admin-michael"]);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL("/admin");

    await page.goto("/admin/users?q=admin-michael");
    await expect(page.getByText("Operator account protected.")).toBeVisible();
    await expect(page.getByText("Delete / erase account", { exact: true })).toHaveCount(0);

    await page.goto(`/admin/users?q=${encodeURIComponent(email)}`);
    await page.getByText("Manage account", { exact: false }).first().click();
    const erase = page.getByText("Delete / erase account", { exact: true });
    await erase.click();
    const confirmation = page.getByLabel("Type DELETE to confirm");
    await confirmation.fill("DELETE");
    await page.getByRole("button", { name: "Permanently delete account" }).click();
    await expect(page).toHaveURL("/admin/users?notice=account-erased");
    await expect(page.getByRole("status").filter({ hasText: "Account erased." })).toBeVisible();
    await page.goto(`/admin/users?q=${encodeURIComponent(oldAccount.accountCode)}`);
    await expect(page.getByText("No accounts match these filters.")).toBeVisible();
    expect(await (await learner.request.get("/api/auth/session")).json()).toBeNull();
    const audit = await db.auditEvent.findUniqueOrThrow({ where: { eventKey: `account-erased:${oldAccount.id}` } });
    expect(audit).toMatchObject({ action: "ACCOUNT_ERASED", metadataJson: { reason: "OWNER_REQUEST" } });

    await register(learner, email);
    expect((await db.user.findUniqueOrThrow({ where: { email } })).id).not.toBe(oldAccount.id);
  } finally {
    await db.user.updateMany({ where: { email }, data: { accountStatus: "DISABLED" } });
    await db.$disconnect();
    await context.close();
  }
});

test("learners can erase their own account and return home signed out", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  const email = `own-erasure-${randomUUID()}@example.invalid`;
  try {
    await register(page, email);
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    await page.getByRole("link", { name: "Your account", exact: true }).click();
    await expect(page).toHaveURL("/account");
    await page.getByText("Delete my account", { exact: true }).click();
    await page.getByLabel("Type DELETE to confirm").fill("DELETE");
    await page.getByRole("button", { name: "Permanently delete account" }).click();
    await expect(page).toHaveURL("/?notice=account-erased");
    await expect(page.getByRole("status", { name: "" }).filter({ hasText: "Your account was erased." })).toBeVisible();
    expect(await (await page.request.get("/api/auth/session")).json()).toBeNull();
    expect(await db.user.findUnique({ where: { email } })).toBeNull();
    expect(await db.auditEvent.findUnique({ where: { eventKey: `account-erased:${user.id}` } })).toMatchObject({
      action: "ACCOUNT_ERASED", actorUserId: user.id, metadataJson: { reason: "LEARNER_REQUEST" },
    });
  } finally {
    await db.user.updateMany({ where: { email }, data: { accountStatus: "DISABLED" } });
    await db.$disconnect();
  }
});
