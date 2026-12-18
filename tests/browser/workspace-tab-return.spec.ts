import { PrismaClient } from "@prisma/client";
import { signInCapstone } from "./capstone-fixture";
import { expect, test } from "./test";

// The full Chromium browser delivers native focus changes when switching tabs.
test.use({ channel: "chromium" });

test("returning to selected workspace feedback preserves the exact scroll position", async ({ page, context }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { family: { code: "demo-generalist-g6" }, bank: "PRACTICE", version: 2 } });
    await db.candidateProfile.update({ where: { userId: candidate.id }, data: { onboardingCompletedAt: new Date() } });
    await db.practiceDraft.deleteMany({ where: { candidateId: candidate.id, scenarioId: scenario.id } });

    await signInCapstone(page, "demo-marcus");
    await page.goto(`/practice/${scenario.id}`);
    const otherTab = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    await page.bringToFront();
    await page.waitForFunction(() => document.hasFocus());

    await page.getByRole("radio", { name: "A and B are tied", exact: true }).check();
    for (const rating of await page.getByRole("radio", { name: "Both meet the criterion", exact: true }).all()) await rating.check();
    await page.getByLabel("Written Justification", { exact: true }).fill("DEMO - SYNTHETIC: Both responses are supported by the reference record. Each gives 24 notebooks. Both exclude reserves.");
    await page.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).press("Enter");

    const heading = page.getByRole("heading", { name: "Results & Feedback", exact: true });
    await expect(heading).toBeFocused();
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 320, height: 900 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });

    const selected = await page.locator(".candidate-justification").evaluate(async (text) => {
      text.scrollIntoView({ block: "center" });
      const range = document.createRange();
      range.selectNodeContents(text);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      await new Promise(requestAnimationFrame);
      return { text: selection.toString(), x: window.scrollX, y: window.scrollY };
    });
    expect(selected.text).toContain("Both responses are supported by the reference record.");
    expect(selected.y).toBeGreaterThan(0);
    await expect(heading).toBeFocused();
    expect(await heading.evaluate((element) => element.getBoundingClientRect().top < 0)).toBe(true);

    await otherTab.bringToFront();
    await page.waitForFunction(() => !document.hasFocus());
    await page.bringToFront();
    await page.waitForFunction(() => document.hasFocus() && document.visibilityState === "visible");
    const restored = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return { text: window.getSelection()!.toString(), x: window.scrollX, y: window.scrollY };
    });
    expect(restored).toEqual(selected);
  } finally {
    await db.$disconnect();
  }
});
