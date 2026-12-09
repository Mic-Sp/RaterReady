import { PrismaClient } from "@prisma/client";
import type { Locator } from "@playwright/test";
import { clearCapstones, setCoverage, signInCapstone } from "./capstone-fixture";
import { expect, test, type Page } from "./test";

/** Position the actual input behind the toolbar while leaving part of its label clickable. */
async function tuckChoiceUnderToolbar(choice: Locator) {
  return choice.evaluate((input) => {
    const bar = document.querySelector<HTMLElement>(".workspace-status-bar")!;
    const label = input.closest("label")!;
    const inset = parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height;
    window.scrollBy(0, input.getBoundingClientRect().bottom - inset + 4);
    const top = bar.getBoundingClientRect().bottom;
    const text = document.createRange();
    const span = label.querySelector("span")!;
    text.selectNodeContents(span);
    const lines = Array.from(text.getClientRects());
    const visibleLine = lines.find((line) => line.bottom > top + 2 && line.top < window.innerHeight - 2);
    const bounds = visibleLine ?? span.getBoundingClientRect();
    const point = { x: bounds.left + bounds.width / 2,
      y: visibleLine ? (Math.max(top + 1, bounds.top) + Math.min(window.innerHeight - 1, bounds.bottom)) / 2 : top + 3 };
    return { y: window.scrollY, point, hidden: input.getBoundingClientRect().bottom < top,
      wrappedTextVisible: lines.length > 1 && Boolean(visibleLine),
      hitsLabel: document.elementFromPoint(point.x, point.y)?.closest("label") === label };
  });
}

/** Read the offset after the event, React update and browser anchoring have had a layout frame. */
async function settledScroll(page: Page) {
  return page.evaluate(() => new Promise<number>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.scrollY)))));
}

/** Native Tab/Shift+Tab must bring the whole focused choice out from under the toolbar. */
async function expectRevealed(choice: Locator) {
  await expect(choice).toBeFocused();
  await expect.poll(() => choice.evaluate((input) => {
    const bar = document.querySelector(".workspace-status-bar")!.getBoundingClientRect();
    const bounds = input.getBoundingClientRect();
    return bounds.top >= bar.bottom && bounds.bottom <= window.innerHeight;
  })).toBe(true);
}

for (const workspace of ["Practice", "Technical Preview", "Exam"] as const) {
  test(`${workspace} preserves pointer scroll, reveals keyboard focus and saves the same form`, async ({ page }) => {
    test.setTimeout(90_000);
    const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
    let candidateId: string | undefined;
    const exam = workspace === "Exam";
    try {
      const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
      candidateId = candidate.id;
      await db.candidateProfile.update({ where: { userId: candidate.id }, data: { onboardingCompletedAt: new Date() } });
      if (exam) {
        await clearCapstones(db, candidate.id);
        await setCoverage(db, candidate.id, true);
        await signInCapstone(page, "demo-marcus");
        await page.goto("/capstone");
        await page.getByRole("checkbox", { name: /I have read and will follow the Independent-Work Policy/ }).check();
        await page.getByRole("button", { name: "Start Qualification Exam", exact: true }).click();
        await page.getByRole("button", { name: "Resume Active Attempt", exact: true }).click();
      } else {
        const technical = workspace === "Technical Preview";
        const scenario = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE", status: "PUBLISHED",
          family: { code: technical ? "demo-technical-comprehension" : "demo-generalist-g6" } }, orderBy: { version: "desc" } });
        await db.practiceDraft.deleteMany({ where: { candidateId: candidate.id, scenarioId: scenario.id } });
        await signInCapstone(page, "demo-marcus");
        await page.goto(`/${technical ? "technical-preview" : "practice"}/${scenario.id}`);
      }

      const form = page.locator(".practice-evaluation-form");
      const judgment = form.getByRole("radio", { name: "Response A is better", exact: true });
      const source = form.getByRole("checkbox").first();
      const save = form.getByRole("button", { name: exam ? "Save Slot Draft" : "Save Draft", exact: true });
      const status = page.locator(exam ? '.capstone-exam [role="status"][aria-label="Qualification Exam save status"]' : ".practice-status");
      const original = await form.elementHandle();
      await page.setViewportSize({ width: 320, height: 900 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });

      for (const choice of [judgment, source]) {
        const before = await tuckChoiceUnderToolbar(choice);
        expect(before.hidden).toBe(true);
        if (choice === judgment) expect(before.wrappedTextVisible).toBe(true);
        expect(before.hitsLabel).toBe(true);
        await page.mouse.click(before.point.x, before.point.y);
        await expect(choice).toBeChecked();
        expect(Math.abs(await settledScroll(page) - before.y)).toBeLessThanOrEqual(1);
      }

      const firstRating = form.getByRole("group", { name: "Rubric ratings", exact: true }).getByRole("radio").first();
      await firstRating.evaluate((input) => input.focus({ preventScroll: true }));
      expect((await tuckChoiceUnderToolbar(judgment)).hidden).toBe(true);
      await page.keyboard.press("Shift+Tab");
      await expectRevealed(judgment);
      await page.getByRole("button", { name: "Verify Claims (Live Web Check)", exact: true }).evaluate((button) => button.focus({ preventScroll: true }));
      expect((await tuckChoiceUnderToolbar(judgment)).hidden).toBe(true);
      await page.keyboard.press("Tab");
      await expectRevealed(judgment);

      const explanation = form.getByRole("textbox", { name: /Written Justification/ });
      const draft = "DEMO - SYNTHETIC: The supplied record supports this comparison.";
      await explanation.fill(draft);
      if (exam) {
        const beforeAutosave = await settledScroll(page);
        await expect(status).toContainText("All six slots saved on the server.");
        await expect(explanation).toBeFocused();
        expect(await settledScroll(page)).toBeGreaterThanOrEqual(beforeAutosave - 1);
        await explanation.fill(`${draft} I saved this edit manually.`);
      }
      await save.scrollIntoViewIfNeeded();
      await save.focus();
      const beforeSave = await settledScroll(page);
      await page.keyboard.press("Enter");
      await expect(status).toContainText(exam ? "All six slots saved on the server." : "Draft saved on the server.");
      if (exam) await expect(status).toHaveAttribute("data-save-state", "saved");
      await expect(status).toHaveAttribute("aria-live", "polite");
      await expect(save).toBeFocused();
      expect(await settledScroll(page)).toBeGreaterThanOrEqual(beforeSave - 1);
      expect(await original!.evaluate((element) => element === document.querySelector(".practice-evaluation-form"))).toBe(true);
      await expect(judgment).toBeChecked();
      await expect(source).toBeChecked();
      await expect(explanation).toHaveValue(exam ? `${draft} I saved this edit manually.` : draft);
      if (!exam) {
        await form.getByRole("button", { name: "Submit Practice Evaluation", exact: true }).click();
        await expect(status).toContainText("Complete the highlighted evaluation fields");
        await expect(status).toBeFocused();
        await expect(judgment).toBeChecked();
      }
    } finally {
      if (exam && candidateId) await clearCapstones(db, candidateId);
      await db.$disconnect();
    }
  });
}
