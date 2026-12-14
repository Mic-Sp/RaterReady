import { expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** Check learner text, including disclosures, while allowing opaque IDs in form values and payloads. */
export async function expectNoFixtureSlugs(page: Page) {
  await expect(page.getByRole("main")).not.toContainText(/\bdemo-[a-z0-9][a-z0-9-]*/);
}

/** Measure the shared learner frame and card content edges without depending on page height. */
export async function learnerFrame(page: Page) {
  await expect(page.locator("main :is(.page-card, .learning-dashboard, .learner-page)")).toBeVisible();
  return page.evaluate(() => {
    const bounds = (element: Element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    };
    const card = document.querySelector("main :is(.page-card, .learning-dashboard, .learner-page)")!;
    const style = getComputedStyle(card);
    const edges = bounds(card);
    return {
      shell: bounds(document.querySelector(".app-shell")!),
      header: bounds(document.querySelector(".navigation-chrome")!),
      nav: bounds(document.querySelector(".candidate-nav")!),
      card: edges,
      content: {
        left: edges.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
        right: edges.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth),
      },
    };
  });
}

/** Inspect visible labels across candidate/admin/public views; editable values and serialized framework data are deliberately excluded. */
export async function expectSyntheticBadges(page: Page) {
  const missing = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode; const parent = node.parentElement;
      if (!parent || !node.textContent?.includes("DEMO - SYNTHETIC") || parent.closest("script,style,noscript,textarea,input,option,title,[data-synthetic-badge]")) continue;
      if (parent.getClientRects().length) found.push(`${parent.tagName}: ${node.textContent.slice(0, 120)}`);
    }
    return found;
  });
  expect(missing).toEqual([]);
  const badges = page.locator('[data-synthetic-badge="true"]');
  expect(await badges.count()).toBeGreaterThan(0);
  expect(await badges.evaluateAll((elements) => elements.flatMap((element) => {
    const style = getComputedStyle(element);
    // A badge that is itself a navigation flex item is blockified to computed display:flex by the browser.
    const dark = document.documentElement.dataset.theme === "dark";
    const valid = ["inline-flex", "flex"].includes(style.display) && style.borderTopStyle === "solid" && style.borderTopWidth === "2px"
      && style.backgroundColor === (dark ? "rgb(58, 46, 29)" : "rgb(255, 240, 194)")
      && style.color === (dark ? "rgb(246, 210, 138)" : "rgb(99, 55, 4)");
    return valid ? [] : [{ label: element.textContent, display: style.display, border: style.borderTopWidth, background: style.backgroundColor, color: style.color }];
  }))).toEqual([]);
  const blocks = page.locator(".synthetic-block:visible");
  expect(await blocks.evaluateAll((elements) => elements.flatMap((element) => {
    const row = element.querySelector(":scope > .synthetic-label-row");
    const pill = row?.querySelector("[data-synthetic-badge]");
    const body = element.querySelector(":scope > .synthetic-body");
    const labelBounds = pill?.getBoundingClientRect();
    const bodyBounds = body?.getBoundingClientRect();
    const bodyText = body?.textContent?.trimStart() ?? "";
    const valid = row && pill && row.nextElementSibling === body && labelBounds && bodyBounds
      && getComputedStyle(row).display === "block" && bodyBounds.top >= labelBounds.bottom
      && bodyText.length > 0 && !/^[:/·-]\s/.test(bodyText);
    return valid ? [] : [element.textContent?.slice(0, 120)];
  }))).toEqual([]);
}

/** Check named block disclosures at desktop and 200% mobile text in both actual themes. */
export async function expectSyntheticLayoutInThemes(page: Page, blocks: Locator, checkLayout?: (mobile: boolean) => Promise<void>) {
  const viewport = page.viewportSize()!;
  const fontSize = await page.evaluate(() => document.documentElement.style.fontSize);
  const oldDark = await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    for (const mobile of [false, true]) {
      await page.setViewportSize(mobile ? { width: 320, height: 740 } : { width: 1440, height: 1000 });
      await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, mobile ? "200%" : "");
      await expect(blocks.first()).toBeVisible();
      await checkLayout?.(mobile);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expectSyntheticBadges(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
    }
  }
  await page.setViewportSize(viewport);
  await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
  await page.emulateMedia({ colorScheme: oldDark ? "dark" : "light" });
}

/** Page content has one synthetic badge above its title, independent of shared account navigation. */
export async function expectPageDemoBadge(page: Page) {
  const main = page.getByRole("main");
  const badge = main.locator("[data-synthetic-badge]");
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveText("DEMO - SYNTHETIC");
  await expect(badge).toBeVisible();
  expect((await badge.boundingBox())!.y).toBeLessThan((await main.getByRole("heading", { level: 1 }).boundingBox())!.y);
}

/** Compare the response headers in learner workspaces and independently disclosed reviewer cards. */
export async function expectResponseDisclosures(page: Page, count: number, badgesPerResponse: number) {
  const responses = page.locator('.workspace-card[data-workspace-section^="response-"]');
  await expect(responses).toHaveCount(count);
  for (const response of await responses.all()) {
    await expect(response.locator('[data-synthetic-badge]')).toHaveCount(badgesPerResponse);
    await expect(response.locator("header .simulation-label")).toContainText("Simulated AI output");
    await expect(response.locator(".response-copy")).not.toContainText("DEMO - SYNTHETIC");
  }
}

/** Each workspace card has a visible header, body and border in source-first order. */
export async function expectWorkspaceCards(page: Page) {
  const cards = page.locator("[data-workspace-section]");
  const order = await cards.evaluateAll((elements) => elements.map((element) => element.getAttribute("data-workspace-section")));
  expect(order).toEqual(order.includes("policy")
    ? ["task", "evidence", "policy", "response-a", "response-b"]
    : ["task", "evidence", "response-a", "response-b"]);
  expect(await cards.evaluateAll((elements) => elements.every((element) => {
    const header = element.querySelector(":scope > .workspace-card-header");
    const style = getComputedStyle(element);
    return style.borderTopWidth === "1px" && style.boxShadow !== "none" && header !== null
      && getComputedStyle(header).borderBottomStyle === "solid" && element.querySelector(":scope > .workspace-card-content") !== null;
  }))).toBe(true);

}
