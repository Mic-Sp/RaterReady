import { testPasswords } from "../../prisma/test-helpers";
import { expect, type Page } from "./test";

const journey = [
  ["/dashboard?tour=1", "dashboard-next"],
  ["/learn/prompting-lab", "prompt-upgrades"],
  ["/learn/prompting-lab", "prompt-preview"],
  ["/learn/G1?level=FOUNDATIONS", "lesson-comparison"],
  ["/practice", "practice-overview"],
  ["/practice", "practice-method"],
  ["/capstone?tour=1", "exam-overview"],
] as const;

/** Exercise the normal credential form, including the proxy redirect for a shared link. */
export async function enterTour(page: Page, account: keyof typeof testPasswords, shared = true) {
  await page.goto(shared ? "/dashboard?tour=1" : "/login");
  await expect(page).toHaveURL(shared ? "/login?tour=1" : "/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(account);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[account]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
}

/** Wait for a settled anchor and check the visible highlight against both sticky surfaces. */
export async function tourStep(page: Page, index: number) {
  const [url, anchor] = journey[index];
  const card = page.locator(".tour-card");
  await expect(card).toContainText(`Step ${index + 1} of 7`, { timeout: 20000 });
  await expect(page).toHaveURL(url, { timeout: 15000 });
  await expect(card.getByRole("button", { name: index === 6 ? "Finish" : "Next" })).toBeEnabled({ timeout: 15000 });
  const target = page.locator(`main [data-tour="${anchor}"]`);
  await expect(target).toBeVisible();
  await expect(page.locator(".tour-spotlight")).toBeVisible();
  expect(await target.evaluate(node => {
    const ring = document.querySelector(".tour-spotlight")!.getBoundingClientRect();
    const sheet = document.querySelector(".tour-card")!;
    const box = sheet.getBoundingClientRect();
    const bounds = node.getBoundingClientRect();
    const headers = Array.from(document.querySelectorAll(".site-header, .lesson-mini-header"))
      .filter(el => getComputedStyle(el).position === "sticky").map(el => el.getBoundingClientRect().bottom);
    return {
      clear: ring.top >= Math.max(0, ...headers) - 1 && ring.bottom < box.top,
      aligned: ring.top >= bounds.top - 1 && ring.bottom <= bounds.bottom + 1 && Math.abs(ring.left - bounds.left) < 1,
      fits: box.left >= 0 && box.right <= innerWidth + 1 && box.bottom <= innerHeight + 1 &&
        sheet.scrollWidth <= sheet.clientWidth && document.documentElement.scrollWidth <= innerWidth,
    };
  })).toEqual({ clear: true, aligned: true, fits: true });
  return card;
}

/** Traverse all seven steps without relying on timers or following application links. */
export async function finishTour(page: Page) {
  for (let i = 0; i < journey.length; i++) {
    const card = await tourStep(page, i);
    await card.getByRole("button", { name: i === 6 ? "Finish" : "Next" }).click();
  }
  await expect(page.locator(".tour-card")).toHaveCount(0);
}
