import { expect, type Page } from "@playwright/test";
import { expectWorkspaceCards, expectPageSyntheticDisclosure, expectSyntheticBadges, expectSyntheticLayoutInThemes } from "./presentation";

/** Check the full-credit results layout and accessible progress values on either practice track. */
export async function expectPracticeResultsLayout(page: Page) {
  const results = page.getByRole("region", { name: "Results & Feedback", exact: true });
  const scores = results.getByRole("region", { name: "Score Breakdown" });
  await expect(scores.getByText("Full credit", { exact: true })).toHaveCount(3);
  for (const [name, maximum] of [["Evaluation Judgment", "40"], ["Rubric Application", "30"], ["Factual Verification", "25"]]) {
    const meter = scores.getByRole("progressbar", { name, exact: true });
    await expect(meter).toHaveAttribute("max", maximum);
    await expect(meter).toHaveAttribute("value", maximum);
  }
  await expect(results.getByRole("region", { name: "Expert Explanation" })).toBeVisible();
  await expectPageSyntheticDisclosure(page);
  await expect(results.getByRole("region", { name: "Criterion Alignment" }).getByRole("listitem")).toHaveCount(3);
  await expectSyntheticLayoutInThemes(page, results, async (mobile) => {
    const groups = [scores.getByRole("listitem"), results.locator(".practice-judgment-grid > div"), results.locator(".practice-review-grid > section")];
    for (const group of groups) {
      const cards = await Promise.all((await group.all()).map((card) => card.boundingBox()));
      for (let index = 1; index < cards.length; index++) {
        const previous = cards[index - 1]!;
        const current = cards[index]!;
        expect(current.width).toBeCloseTo(previous.width, 0);
        if (mobile) {
          expect(current.x).toBeCloseTo(previous.x, 0);
          expect(current.y).toBeGreaterThan(previous.y + previous.height);
        } else {
          expect(current.x).toBeGreaterThan(previous.x + previous.width);
          expect(current.y).toBeCloseTo(previous.y, 0);
        }
      }
    }
  });
}

/** Check DOM and visible heading geometry at the current viewport; source-first order must not be a desktop-only CSS illusion. */
export async function expectSourceFirst(page: Page, evidence: string) {
  await expectWorkspaceCards(page);
  await expectSyntheticBadges(page);
  await expectPageSyntheticDisclosure(page);
  const titles = ["Task Prompt", "Reference Material", evidence, "AI Responses to Evaluate", "Response A", "Response B"];
  const headings = await page.locator("main h2").allTextContents();
  const indexes = titles.map((title) => headings.indexOf(title));
  expect(indexes.every((position, index) => position >= 0 && (index === 0 || position > indexes[index - 1]))).toBe(true);
  const region = (name: string) => page.getByRole("region", { name, exact: true });
  await expect(region("Reference Material").locator(".workspace-rubric-reference")).toHaveCount(0);
  const reference = (await region("Reference Material").boundingBox())!;
  const evidenceCard = (await region(evidence).boundingBox())!;
  const responses = (await region("AI Responses to Evaluate").boundingBox())!;
  const task = (await region("Task Prompt").boundingBox())!;
  expect(reference.y - task.y - task.height).toBeGreaterThan(0);
  expect(responses.y - reference.y - reference.height).toBeGreaterThan(0);
  for (const section of [reference, evidenceCard, responses]) {
    expect(section.x).toBeCloseTo(task.x, 0);
    expect(section.width).toBeCloseTo(task.width, 0);
  }
  const policy = region("Task Policy & Safety Guidelines");
  if (await policy.count()) {
    const policyCard = (await policy.boundingBox())!;
    expect(policyCard.y).toBeGreaterThan(evidenceCard.y + evidenceCard.height);
    expect(policyCard.x).toBeCloseTo(evidenceCard.x, 0);
    expect(policyCard.width).toBeCloseTo(evidenceCard.width, 0);
    expect(policyCard.y + policyCard.height).toBeLessThan(responses.y);
  }

  await expect(region(evidence).getByRole("button", { name: "Verify Claims (Live Web Check)", exact: true })).toBeVisible();
  const wide = await page.evaluate(() => matchMedia("(min-width: 48rem)").matches);
  const first = (await region("Response A").boundingBox())!;
  const second = (await region("Response B").boundingBox())!;
  expect(first.width).toBeCloseTo(second.width, 0);
  if (wide) {
    expect(first.x + first.width).toBeLessThan(second.x);
    expect(first.y).toBeCloseTo(second.y, 0);
  } else {
    expect(first.x).toBeCloseTo(second.x, 0);
    expect(first.y + first.height).toBeLessThan(second.y);
  }
}

/** Open both disclosures by keyboard and check each track's pinned rubric and optional theme/reflow audit. */
export async function expectPinnedRubric(page: Page, title: string, version: string, auditLayout: boolean) {
  const bar = page.getByRole("region", { name: "Evaluation workspace status" });
  const toggle = bar.getByText("Quick Reference", { exact: true });
  const panel = bar.locator(".workspace-rubric-reference");
  const summary = panel.getByText("Evaluation Rubric & Scoring Weights", { exact: true });
  const name = panel.getByText(title, { exact: true });
  await expect(summary).toBeHidden();
  await toggle.press("Enter");
  await expect(summary).toBeVisible();
  await expect(name).toBeHidden();
  await summary.press("Enter");
  await expect(summary).toBeFocused();
  await expect(name).toBeVisible();
  await expect(panel.getByText(version, { exact: true })).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(3);
  for (const [label, points] of [["Evaluation Judgment:", 40], ["Rubric Application:", 30], ["Factual Verification:", 25], ["Written Justification:", 5]] as const) {
    const weight = panel.locator("strong").filter({ hasText: label });
    await expect(weight).toBeVisible();
    await expect(weight.locator("..")).toContainText(`${label} ${points} points`);
  }
  if (auditLayout) await expectSyntheticLayoutInThemes(page, panel, async () => {
    await expect(name).toBeVisible();
    expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  });
  await summary.press("Enter");
  await expect(name).toBeHidden();
  await summary.press("Escape");
  await expect(toggle).toBeFocused();
  await expect(summary).toBeHidden();
}

/** The page title and fixture label are visible before the sticky toolbar enters its scroll position. */
export async function expectClearWorkspaceHeader(page: Page) {
  await page.evaluate(() => window.scrollTo(0, 0));
  const heading = page.getByRole("heading", { level: 1 });
  const demo = page.locator(".workspace-page-meta [data-synthetic-disclosure]");
  const bar = page.getByRole("region", { name: "Evaluation workspace status", exact: true });
  await expect(heading).toBeVisible();
  await expect(demo).toBeVisible();
  const title = (await heading.boundingBox())!;
  const badge = (await demo.boundingBox())!;
  expect(badge.y + badge.height).toBeLessThan(title.y);
  expect(title.y + title.height).toBeLessThan((await bar.boundingBox())!.y);
}
