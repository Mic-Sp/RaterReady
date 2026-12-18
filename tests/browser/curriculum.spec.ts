import { headingTitle } from "../../src/lib/heading-title";
import { expect, test, type Page } from "./test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { curriculumLessons } from "../../prisma/curriculum-lessons";
import { learningLevels } from "../../src/lib/learning-content";
import { expectNoFixtureSlugs, expectPageSyntheticDisclosure, expectSyntheticBadges, expectSyntheticLayoutInThemes } from "./presentation";
import { CLOSED_ALPHA_TERMS_VERSION } from "../../src/lib/registration";

/** Sign in via the real form with the disposable database’s synthetic fixture password. */
async function signInCurriculum(page: Page, accountCode: string) {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords["demo-marcus"]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL("/dashboard", { timeout: 20000 });
}

/** Existing browser config rejects non-local/non-test URLs before any fixture writes. */
async function enterCurriculum(page: Page, db: PrismaClient) {
  const user = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
  await db.moduleProgress.deleteMany({ where: { candidateId: user.id } });
  await db.candidateProfile.update({ where: { userId: user.id }, data: { selectedLevel: "FOUNDATIONS", onboardingCompletedAt: new Date() } });
  await signInCurriculum(page, "demo-marcus");
  return user.id;
}

/** Include contrast and WCAG 2.2 rules as well as page/control horizontal reflow. */
async function checkReader(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expectSyntheticBadges(page);
  const clipped = await page.locator(".lesson-reader a, .lesson-reader summary, .lesson-reader button").evaluateAll((elements) => elements.filter((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width && (rect.left < -1 || rect.right > innerWidth + 1);
  }).map((element) => element.textContent));
  expect(clipped).toEqual([]);
  if (await page.locator(".lesson-reader").count()) {
    // Overflow checks alone can pass when nested padding squeezes words into narrow columns.
    expect((await page.locator(".lesson-reader > .learning-section > p").first().boundingBox())!.width).toBeGreaterThan(200);
    expect((await page.locator(".lesson-response-grid p").first().boundingBox())!.width).toBeGreaterThan(160);
  }
}

test("all 18 lessons have distinct instruction, worked comparisons and bounded previous/next navigation", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const id = await enterCurriculum(page, db);
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: id } });
    for (const level of learningLevels) {
      await page.goto(`/learn?level=${level.code}`);
      await expect(page.getByRole("heading", { name: `${level.title} Lessons`, exact: true })).toBeVisible();
      await expectNoFixtureSlugs(page);
      await expect(page.getByRole("navigation", { name: "Curriculum levels" }).getByRole("link", { name: level.title })).toHaveAttribute("aria-current", "page");
      await expect(page.getByText("Start Here", { exact: true })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Read Lesson/ })).toHaveCount(6);
      await page.getByRole("link", { name: "Read Lesson 1", exact: true }).click();
      const lessons = curriculumLessons.filter((item) => item.level === level.code);
      for (let index = 0; index < lessons.length; index++) {
        const { content } = lessons[index];
        await expect(page.getByRole("heading", { name: headingTitle(content.title), exact: true })).toBeVisible();
        await expectNoFixtureSlugs(page);
        await expect(page.getByRole("region", { name: "Learning Objectives" })).toContainText(content.objectives[0]);
        const example = page.getByRole("region", { name: "Worked Comparison" });
        await expect(example).toContainText("A fictional task with simulated responses");
        if (index === 0 && level.code === "FOUNDATIONS") await expectSyntheticLayoutInThemes(page, example.getByText(/A fictional task with simulated responses/));
        await expect(example).toContainText(content.example.responseA);
        await expect(example).toContainText(content.example.responseB);
        await expect(example.getByRole("heading", { name: "Reason Through the Comparison" })).toBeHidden();
        await expect(example.locator('button[aria-pressed="false"]')).toHaveCount(3);
        const verdict = content.example.judgment;
        await example.getByRole("button", { name: verdict === "TIE" ? "Valid Tie" : `Prefer Response ${verdict}`, exact: true }).click();
        await expect(example.getByText("Aligned with rubric", { exact: true })).toBeVisible();
        for (const paragraph of content.example.reasoning) await expect(example.getByText(paragraph)).toBeVisible();
        await expect(page.getByRole("link", { name: `Practice Skill ${content.relatedPractice[0].slice(1)}` })).toHaveAttribute("href", `/practice?competency=${content.relatedPractice[0]}&level=${level.code}`);
        await expect(page.getByRole("link", { name: /^Open practice:/ }).first()).toHaveAttribute("href", /^\/practice\/[^?]+$/);
        const previous = page.getByRole("link", { name: /^Previous lesson:/ });
        if (index === 0) await expect(previous).toHaveCount(0);
        else await expect(previous).toHaveAttribute("href", `/learn/${lessons[index - 1].competency}?level=${level.code}`);
        const skip = page.getByRole("link", { name: "Skip to next lesson", exact: true });
        if (index < 5) {
          await expect(skip).toHaveAttribute("href", `/learn/${lessons[index + 1].competency}?level=${level.code}`);
          if (index === 0 && level.code === "FOUNDATIONS") {
            await page.locator("summary", { hasText: "Reveal self-check explanation" }).focus();
            await page.keyboard.press("Tab");
            await expect(page.getByRole("button", { name: "Complete & continue", exact: true })).toBeFocused();
            await page.keyboard.press("Tab");
            await expect(skip).toBeFocused();
            await expect(skip).toHaveCSS("outline-width", "3px");
            await page.keyboard.press("Enter");
          } else {
            await skip.click();
          }
        } else {
          await expect(skip).toHaveCount(0);
          await expect(page.getByRole("button", { name: "Complete & continue", exact: true })).toBeVisible();
        }
      }
    }
    expect((await db.candidateProfile.findUniqueOrThrow({ where: { userId: id } })).selectedLevel).toBe("FOUNDATIONS");
    expect(await db.moduleProgress.count({ where: { candidateId: id } })).toBe(0);
    expect(await db.assessmentAttempt.count({ where: { candidateId: id } })).toBe(attempts);
    await page.getByRole("link", { name: /^Open practice:/ }).first().click();
    await expect(page).toHaveURL(/\/practice\/[^/?]+$/);
    await expect(page.getByRole("region", { name: "Task Prompt", exact: true })).toBeVisible();
  } finally { await db.$disconnect(); }
});

test("completes each level in sequence, then preserves reading across reloads and level switches", async ({ page }) => {
  test.setTimeout(150000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  let learnerId: string | undefined;
  try {
    // A fresh learner must start at Learn even when the shared demo account has already qualified.
    const fixture = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    const code = `curriculum-${randomUUID()}`;
    const { id } = await db.user.create({ data: {
      accountCode: code, name: "Local curriculum learner", role: "CANDIDATE", email: `${code}@example.invalid`,
      passwordHash: fixture.passwordHash, emailVerifiedAt: new Date(), closedAlphaConsentVersion: CLOSED_ALPHA_TERMS_VERSION,
      closedAlphaConsentAcceptedAt: new Date(), candidateProfile: { create: { onboardingCompletedAt: new Date() } },
    } });
    learnerId = id;
    await signInCurriculum(page, code);
    const attempts = await db.assessmentAttempt.count({ where: { candidateId: id } });
    const credentials = await db.credential.count({ where: { attempt: { candidateId: id } } });
    const practice = await db.practiceProgress.findMany({ where: { candidateId: id }, orderBy: [{ competency: "asc" }, { level: "asc" }] });
    const progress = page.getByRole("progressbar", { name: "Lessons completed at this level" });
    const next = page.getByRole("region", { name: "What’s Next" });
    for (const level of learningLevels) {
      if (level.code === "ADVANCED") {
        // Finish a browsed level while keeping Intermediate Practice selected.
        await page.goto("/learn/G1?level=ADVANCED");
      } else {
        await page.getByLabel("Learning Level", { exact: true }).selectOption(level.code);
        await page.getByRole("button", { name: "Save Learning Level", exact: true }).click();
        const start = next.getByRole("link", { name: "Start Lesson 1", exact: true });
        await expect(start).toBeVisible();
        await expect(next.locator('[aria-current="step"]')).toContainText("Learn");
        await expect(page.locator(".learning-dashboard .primary-button")).toHaveCount(1);
        await expectPageSyntheticDisclosure(page);
        const curriculum = page.getByRole("region", { name: "Learning Curriculum" });
        expect((await curriculum.boundingBox())!.y).toBeLessThan((await page.getByRole("region", { name: "Generalist Practice Progress" }).boundingBox())!.y);
        await start.click();
      }
      const summary = page.locator("summary", { hasText: "Reveal self-check explanation" });
      await expect(summary.locator("..")).not.toHaveAttribute("open");
      if (level.code === "INTERMEDIATE") {
        await summary.focus(); await page.keyboard.press("Enter");
        await expect(summary.locator("..")).toHaveAttribute("open", "");
      }
      const complete = page.getByRole("button", { name: "Complete & continue", exact: true });
      const lessons = curriculumLessons.filter((item) => item.level === level.code);
      for (const [index, lesson] of lessons.slice(1).entries()) {
        if (index === 1) {
          await page.getByRole("button", { name: "Prefer Response A" }).click();
          await expect(page.getByRole("heading", { name: "Reason Through the Comparison" })).toBeVisible();
        }
        await complete.focus();
        await page.keyboard.press("Enter");
        await expect(page).toHaveURL(`/learn/${lesson.competency}?level=${level.code}`);
        await expect(progress).toHaveAttribute("value", String(index + 1));
      }
      const final = page.getByRole("button", { name: "Complete & continue", exact: true });
      await expect(final).toBeVisible();
      if (level.code === "FOUNDATIONS") {
        await page.setViewportSize({ width: 320, height: 900 });
        await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
          await checkReader(page);
        }
      }
      await final.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/practice\/[^/?]+$/);
      const lastLessonDestination = page.url();
      const scenario = await db.scenario.findUniqueOrThrow({ where: { id: new URL(page.url()).pathname.split("/").pop()! } });
      expect(scenario.difficulty).toBe(level.code);
      await page.getByRole("link", { name: "Return to Dashboard", exact: true }).click();
      if (level.code === "ADVANCED") {
        expect(await db.moduleProgress.count({ where: { candidateId: id, level: "ADVANCED" } })).toBe(6);
        await expect(page.getByLabel("Learning Level", { exact: true })).toHaveValue("INTERMEDIATE");
      } else {
        const curriculum = page.getByRole("region", { name: "Learning Curriculum" });
        await expect(curriculum).toContainText(`${level.title} Complete · 6 of 6 lessons marked complete`);
        await expect(next.getByRole("link", { name: "Continue Practice" })).toHaveAttribute("href", new URL(lastLessonDestination).pathname);
      }
      await expect(next.locator('[aria-current="step"]')).toContainText("Practice");
      await expect(page.getByRole("progressbar", { name: "Competency areas with submitted practice" })).toHaveAttribute("aria-valuenow", "0");
      await expect(page.getByText("Practice Needed Before the Exam", { exact: true })).toBeVisible();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    }
    const saved = await db.moduleProgress.findMany({ where: { candidateId: id }, orderBy: { id: "asc" } });
    expect(saved).toHaveLength(18);
    for (const level of learningLevels) {
      await page.getByLabel("Learning Level", { exact: true }).selectOption(level.code);
      await page.getByRole("button", { name: "Save Learning Level", exact: true }).click();
      const curriculum = page.getByRole("region", { name: "Learning Curriculum" });
      await expect(curriculum).toContainText(`${level.title} Complete · 6 of 6 lessons marked complete`);
      await expect(curriculum.getByRole("link", { name: "Browse All Lessons", exact: true }))
        .toHaveAttribute("href", `/learn?level=${level.code}`);
      await page.reload();
      await expect(curriculum.getByRole("article")).toHaveCount(0);
      await curriculum.getByRole("link", { name: "Browse All Lessons", exact: true }).click();
      await page.getByRole("link", { name: "Read Lesson 1", exact: true }).click();
      await expect(page.locator(".lesson-marked")).toHaveText("✓ Completed");
      await expect(progress).toHaveAttribute("value", "6");
      await expect(page.getByRole("button", { name: /^Complete &/ })).toHaveCount(0);
      await page.getByRole("link", { name: "Next lesson", exact: true }).press("Enter");
      await expect(page).toHaveURL(`/learn/G2?level=${level.code}`);
      await page.goto(`/learn/G6?level=${level.code}`);
      await expect(page.locator(".lesson-marked")).toHaveText("✓ Completed");
      const dashboard = page.getByRole("region", { name: "Your Reading Progress" }).getByRole("link", { name: "Return to Dashboard", exact: true });
      await dashboard.press("Enter");
      await expect(page).toHaveURL("/dashboard");
    }
    expect(await db.moduleProgress.findMany({ where: { candidateId: id }, orderBy: { id: "asc" } })).toEqual(saved);
    expect(await db.assessmentAttempt.count({ where: { candidateId: id } })).toBe(attempts);
    expect(await db.credential.count({ where: { attempt: { candidateId: id } } })).toBe(credentials);
    expect(await db.practiceProgress.findMany({ where: { candidateId: id }, orderBy: [{ competency: "asc" }, { level: "asc" }] })).toEqual(practice);
  } finally {
    if (learnerId) {
      await db.moduleProgress.deleteMany({ where: { candidateId: learnerId } });
      await db.scenarioExposure.deleteMany({ where: { candidateId: learnerId } });
      await db.candidateProfile.delete({ where: { userId: learnerId } });
      await db.user.delete({ where: { id: learnerId } });
    }
    await db.$disconnect();
  }
});

test("Learn cards and their interiors align, with responsive comparisons and inset Feedback in both themes", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await enterCurriculum(page, db);
    const sizes = [[1440, 100, 24], [640, 100, 24], [639, 100, 16], [320, 100, 16], [320, 200, 32]] as const;
    const horizontalBounds = (selector: string) => page.locator(selector).evaluate((element) => {
      const { left, right } = element.getBoundingClientRect();
      return { left, right };
    });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const cardBounds = [];
      for (const [path, card] of [["/learn", ".learn-catalog"], ["/learn/G3", ".lesson-reader"]]) {
        await page.goto(path);
        await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
        for (const [index, [width, textSize, gutter]] of sizes.entries()) {
          await page.setViewportSize({ width, height: 740 });
          await page.evaluate((size) => { document.documentElement.style.fontSize = `${size}%`; }, textSize);
          const bounds = await horizontalBounds(card);
          // The catalog has a separate padded header. The reader pads its whole article.
          const header = path === "/learn" ? ".learn-catalog > .learner-page-header" : card;
          const inner = await horizontalBounds(`${header} > h1`);
          const inset = await page.locator(header).evaluate(element => {
            const style = getComputedStyle(element);
            return parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
          });
          expect(inner.left).toBeCloseTo(bounds.left + inset, 1);
          expect(inner.right).toBeCloseTo(bounds.right - inset, 1);
          expect(bounds).toEqual(await horizontalBounds(".app-shell"));
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          if (path === "/learn") cardBounds[index] = bounds;
          else {
            expect(bounds).toEqual(cardBounds[index]);
            for (const section of [".lesson-mini-header", "[aria-labelledby='objectives-heading']", ".lesson-example", ".lesson-action-bar", ".lesson-footer > details"]) {
              expect(await horizontalBounds(`${card} ${section}`)).toEqual(inner);
            }
            const grid = await horizontalBounds(".lesson-response-grid");
            expect(grid).toEqual(await horizontalBounds(".lesson-example > .learning-section-title"));
            const responses = page.locator(".lesson-response-grid > section");
            const a = (await responses.nth(0).boundingBox())!;
            const b = (await responses.nth(1).boundingBox())!;
            if (width === 1440) {
              expect(a.y).toBe(b.y);
              expect(a.width).toBeCloseTo(b.width, 0);
              expect(a.x).toBe(grid.left);
              expect(b.x + b.width).toBe(grid.right);
              for (const selector of [".lesson-reader .page-intro", ".lesson-example > p"]) {
                const prose = await horizontalBounds(`${selector}:first-of-type`);
                expect(prose.right - prose.left).toBeLessThanOrEqual(600);
              }
            } else {
              expect(b.y).toBeGreaterThan(a.y + a.height);
              for (const response of [a, b]) {
                expect({ left: response.x, right: response.x + response.width }).toEqual(grid);
              }
            }
          }
          const feedback = page.getByRole("button", { name: "Feedback", exact: true });
          await expect(feedback).toBeVisible();
          const box = (await feedback.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.y).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width - gutter);
          expect(box.y + box.height).toBeLessThanOrEqual(740 - gutter);
        }
      }
    }
  } finally { await db.$disconnect(); }
});

test("reader and catalog pass accessibility, keyboard disclosures and 320px/200% text and layout reflow", async ({ page }) => {
  test.setTimeout(150000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await enterCurriculum(page, db);
    for (const level of learningLevels) {
      await page.goto(`/learn/G3?level=${level.code}`);
      const check = page.locator("summary", { hasText: "Reveal self-check explanation" });
      await check.focus(); await page.keyboard.press("Enter");
      await expect(check.locator("..")).toHaveAttribute("open", "");
      await expect(check).toBeFocused();
      expect(await check.evaluate((element) => getComputedStyle(element).outlineWidth)).toBe("3px");
      await page.keyboard.press("Space");
      await expect(check.locator("..")).not.toHaveAttribute("open");
      const background = page.locator("summary", { hasText: /^Background$/ });
      await expect(background.locator("..")).not.toHaveAttribute("open");
      await background.press("Enter");
      await expect(background.locator("..")).toHaveAttribute("open", "");
      await background.press("Space");
      await page.locator("summary", { hasText: /^Lesson navigation and reference$/ }).press("Enter");
      const reference = page.locator("summary", { hasText: "Seven-Step Independent Evaluation Method" });
      await reference.focus(); await page.keyboard.press("Enter");
      await expect(page.getByText("Read the task and identify the requested outcome.", { exact: true })).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Return to Dashboard", exact: true })).toBeFocused();
      for (const [width, fontSize] of [[1440, "100%"], [720, "100%"], [320, "100%"], [320, "200%"]] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
        if (width === 1440) {
          const miniHeader = page.locator(".lesson-mini-header");
          await expect(miniHeader).toHaveCSS("position", "sticky");
          await page.locator("#worked-example-heading").scrollIntoViewIfNeeded();
          await expect(miniHeader).toBeInViewport();
        }
        await checkReader(page);
      }
      await page.screenshot({ path: test.info().outputPath(`${level.code}-320px-200pct.png`), fullPage: true });
      await page.goto(`/learn?level=${level.code}`);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await checkReader(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
    }
  } finally { await db.$disconnect(); }
});

test("worked comparison supports keyboard revisions and readable feedback in both themes", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await enterCurriculum(page, db);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      for (const [width, textSize] of [[1440, "100%"], [320, "200%"]] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/learn/G3?level=FOUNDATIONS");
        await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, textSize);
        const card = page.getByRole("region", { name: "Worked Comparison" });
        const button = (name: string) => card.getByRole("button", { name, exact: true });
        const feedback = card.locator('[aria-live="polite"]');
        const heading = card.getByRole("heading", { name: "Reason Through the Comparison" });
        await expect(heading).toBeHidden();
        await button("Prefer Response A").focus();
        for (const [name, key] of [["Prefer Response A", "Space"], ["Prefer Response B", "Enter"], ["Valid Tie", "Space"], ["Reveal walkthrough", "Enter"]]) {
          const control = button(name);
          await expect(control).toBeFocused();
          await expect(control).toHaveCSS("outline-width", "3px");
          await page.keyboard.press(key);
          await expect(heading).toBeVisible();
          if (name === "Reveal walkthrough") {
            await expect(card.getByRole("button", { pressed: true })).toHaveCount(0);
            await expect(feedback).toHaveText("Walkthrough revealed.");
          } else {
            await expect(control).toHaveAttribute("aria-pressed", "true");
            await expect(feedback).toContainText(name === "Valid Tie" ? "Aligned with rubric" : "Not quite — check the rubric");
            if (name !== "Valid Tie") await expect(feedback).toContainText("Valid Tie");
            if (name !== "Prefer Response B") {
              const audit = await new AxeBuilder({ page }).include(".lesson-example")
                .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
              expect(audit.violations).toEqual([]);
              expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
            }
          }
          await page.keyboard.press("Tab");
        }
      }
    }
  } finally { await db.$disconnect(); }
});

test("provides the full worked comparison when JavaScript is disabled", async ({ page, browser }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await enterCurriculum(page, db);
    const context = await browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() });
    try {
      const reader = await context.newPage();
      await reader.goto(new URL("/learn/G1?level=FOUNDATIONS", page.url()).href);
      const example = reader.getByRole("region", { name: "Worked Comparison" });
      await expect(example.getByRole("heading", { name: "Reason Through the Comparison" })).toBeVisible();
      await expect(example.getByRole("button", { name: "Reveal walkthrough" })).toBeHidden();
      // Playwright's text selector skips noscript subtrees, even when their contents render.
      const paragraphs = example.locator("noscript > p");
      await expect(paragraphs).toHaveText(curriculumLessons[0].content.example.reasoning);
      for (const paragraph of await paragraphs.all()) await expect(paragraph).toBeVisible();
    } finally { await context.close(); }
  } finally { await db.$disconnect(); }
});

test("curriculum pages inherit candidate authorization and reject invalid lesson/level routes", async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    await page.goto("/learn?level=ADVANCED");
    await expect(page).toHaveURL(/\/login/);
    await enterCurriculum(page, db);
    for (const path of ["/learn?level=EXPERT", "/learn/G7?level=FOUNDATIONS", "/learn/G1?level=EXPERT"]) {
      expect((await page.goto(path))?.status()).toBe(404);
    }
    await page.getByRole("button", { name: "Sign Out", exact: true }).click();
    await page.getByLabel("Email address or account identifier", { exact: true }).fill("admin-michael");
    await page.getByLabel("Password", { exact: true }).fill(testPasswords["admin-michael"]);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL("/admin");
    expect((await page.goto("/learn/G1?level=ADVANCED"))?.status()).toBe(403);
  } finally { await db.$disconnect(); }
});
