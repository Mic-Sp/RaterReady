import { test as base } from "@playwright/test";
import { PrismaClient } from "@prisma/client";

export { expect, type Page } from "@playwright/test";

/** Each serial browser scenario exercises the real limits with a fresh budget in the config-validated test DB. */
export const test = base.extend<{ isolatedBudgets: void }>({
  isolatedBudgets: [async ({}, use) => {
    const url = process.env.TEST_DATABASE_URL;
    if (!url) throw new Error("Browser scenarios require TEST_DATABASE_URL.");
    const db = new PrismaClient({ datasourceUrl: url });
    try { await db.registrationRateLimit.deleteMany(); }
    finally { await db.$disconnect(); }
    await use();
  }, { auto: true }],
});
