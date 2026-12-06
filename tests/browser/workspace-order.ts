import { expect, type Page } from "@playwright/test";
import { expectWorkspaceCards, expectSyntheticBadges } from "./presentation";

/** Check DOM and visible heading geometry at the current viewport; source-first order must not be a desktop-only CSS illusion. */
export async function expectSourceFirst(page: Page, evidence: string, rubric: string) {
  await expectWorkspaceCards(page);
  await expectSyntheticBadges(page);
  const titles = ["Task prompt", "Reference material", evidence, rubric, "AI responses to evaluate", "Response A", "Response B"];
  const headings = await page.locator("main h2").allTextContents();
  const indexes = titles.map((title) => headings.indexOf(title));
  expect(indexes.every((position, index) => position >= 0 && (index === 0 || position > indexes[index - 1]))).toBe(true);
  const region = (name: string) => page.getByRole("region", { name, exact: true });
  const reference = (await region("Reference material").boundingBox())!;
  const responses = (await region("AI responses to evaluate").boundingBox())!;
  const task = (await region("Task prompt").boundingBox())!;
  expect(reference.y - task.y - task.height).toBeGreaterThan(0);
  expect(responses.y - reference.y - reference.height).toBeGreaterThan(0);
  for (const section of [reference, responses]) {
    expect(section.x).toBeCloseTo(task.x, 0);
    expect(section.width).toBeCloseTo(task.width, 0);
  }

  await expect(region(evidence).getByRole("button", { name: "Verify Claims (Live Web Check)", exact: true })).toBeVisible();
  const wide = await page.evaluate(() => matchMedia("(min-width: 48rem)").matches);
  for (const [left, right] of [[evidence, rubric], ["Response A", "Response B"]]) {
    const first = (await region(left).boundingBox())!;
    const second = (await region(right).boundingBox())!;
    expect(first.width).toBeCloseTo(second.width, 0);
    if (wide) {
      expect(first.x + first.width).toBeLessThan(second.x);
      expect(first.y).toBeCloseTo(second.y, 0);
    } else {
      expect(first.x).toBeCloseTo(second.x, 0);
      expect(first.y + first.height).toBeLessThan(second.y);
    }
  }
}

/** The page title and fixture label are visible before the sticky toolbar enters its scroll position. */
export async function expectClearWorkspaceHeader(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const heading = page.getByRole("heading", { level: 1 });
  const demo = page.locator(".workspace-page-meta [data-synthetic-badge]");
  const bar = page.getByRole("region", { name: "Evaluation workspace status", exact: true });
  await expect(heading).toBeVisible();
  await expect(demo).toBeVisible();
  const title = (await heading.boundingBox())!;
  const badge = (await demo.boundingBox())!;
  expect(badge.y + badge.height).toBeLessThan(title.y);
  expect(title.y + title.height).toBeLessThan((await bar.boundingBox())!.y);
}
