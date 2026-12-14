import { expect, test, type Page } from "./test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@prisma/client";
import { testPasswords } from "../../prisma/test-helpers";
import { expectSyntheticBadges, learnerFrame } from "./presentation";

/** Authenticate through the real form; only the config-validated disposable local database is touched. */
async function signIn(page: Page, accountCode: "demo-marcus" | "admin-michael") {
  await page.goto("/login");
  await page.getByLabel("Email address or account identifier", { exact: true }).fill(accountCode);
  await page.getByLabel("Password", { exact: true }).fill(testPasswords[accountCode]);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(accountCode === "admin-michael" ? "/admin" : "/dashboard", { timeout: 20000 });
}

/** Inspect real layout geometry rather than class names; zoom/reflow must never introduce horizontal scrolling. */
async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** WCAG contrast and landmark checks supplement native keyboard navigation. */
async function accessible(page: Page) {
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await expectSyntheticBadges(page);
}

test("learner routes share one header and card frame at desktop and mobile text zoom in both themes", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.diagnosticSession.deleteMany({ where: { candidateId: candidate.id } });
    await db.candidateProfile.update({ where: { userId: candidate.id }, data: { onboardingCompletedAt: new Date(), diagnosticStatus: "NOT_STARTED" } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE", track: "GENERALIST", status: "PUBLISHED" } });
    await page.setViewportSize({ width: 1440, height: 900 });
    const headerEdges = () => page.locator(".navigation-chrome").evaluate((chrome) => {
      const { left, right } = chrome.getBoundingClientRect();
      return { left, right, markLeft: chrome.querySelector(".brand svg")!.getBoundingClientRect().left };
    });
    await page.goto("/");
    const publicEdges = await headerEdges();
    await page.goto("/login");
    expect(await headerEdges()).toEqual(publicEdges);
    await signIn(page, "demo-marcus");
    expect(await headerEdges()).toEqual(publicEdges);
    const routes = [
      ["/dashboard", []],
      ["/learn", [".curriculum-list"]],
      ["/learn/G1", [".lesson-mini-header", ".lesson-example"]],
      ["/practice", [".practice-filters", ".practice-catalog"]],
      [`/practice/${scenario.id}`, [".workspace-status-bar", ".workspace-task", ".evaluation-materials", ".practice-evaluation-form"]],
      ["/capstone", [".learner-page-header", ".exam-readiness", ".exam-after-submit", ".exam-details"]],
      ["/opportunities", []],
      ["/account", []],
      ["/technical-preview", [".practice-catalog"]],
    ] as const;
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      for (const [width, fontSize] of [[1440, "100%"], [320, "200%"]] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/dashboard");
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
        await expect(page.getByRole("banner").getByText("RLHF Training Simulator")).toBeVisible();
        const next = page.getByRole("region", { name: "What’s Next" });
        const journey = next.getByRole("list", { name: "Your Generalist journey" });
        await expect(journey.getByRole("listitem")).toHaveCount(4);
        await expect(journey.locator('[aria-current="step"]')).toHaveCount(1);
        await expect(journey.getByText("Qualify · 85%+ Score")).toBeVisible();
        await expect(next.getByText("Credentials are issued after owner review confirms a passing score.")).toBeVisible();
        await expect(page.getByText("Path to a RaterReady Credential", { exact: true })).toHaveCount(0);
        await accessible(page);
        const header = page.getByRole("banner");
        const viewportWidth = await page.evaluate(() => document.documentElement.getBoundingClientRect().width);
        const headerBounds = (await header.boundingBox())!;
        expect(headerBounds.x).toBe(0);
        expect(headerBounds.width).toBe(viewportWidth);
        if (width === 1440) {
          const brand = await header.locator(".brand-identity").boundingBox();
          const toggle = await header.getByRole("button", { name: /^Switch to (Light|Dark) Mode$/ }).boundingBox();
          expect(Math.abs(brand!.y + brand!.height / 2 - toggle!.y - toggle!.height / 2)).toBeLessThan(2);
          await expect(header).toHaveCSS("position", "sticky");
          await page.evaluate(() => window.scrollTo(0, 650));
          await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.getByRole("link", { name: "Skip to main content" }).press("Enter");
          await expect(page.getByRole("main")).toBeFocused();
          expect((await page.getByRole("main").boundingBox())!.y).toBeGreaterThanOrEqual((await header.boundingBox())!.height);
        }
        const { content: dashboardContent, ...baseline } = await learnerFrame(page);
        expect(baseline.header).toEqual(baseline.nav);
        expect(baseline.card).toEqual(baseline.shell);
        expect(dashboardContent).toEqual(baseline.shell);
        let paddedContent: typeof dashboardContent | undefined;
        if (width === 1440) expect(baseline.shell.right - baseline.shell.left).toBe(1152);
        for (const [path, sections] of routes) {
          await test.step(`${theme} · ${width}px · ${path}`, async () => {
            await page.goto(path);
            await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
            await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
            const { content, ...frame } = await learnerFrame(page);
            expect(frame).toEqual(baseline);
            // Separate section cards use the full shell. Single-card pages share an inset.
            if (path === "/dashboard" || await page.locator("main .learner-page").count()) expect(content).toEqual(dashboardContent);
            else {
              paddedContent ??= content;
              expect(content).toEqual(paddedContent);
            }
            if (path !== "/account") {
              await expect(page.getByRole("heading", { level: 1 }).locator("svg.icon-badge[aria-hidden=true][focusable=false]")).toBeVisible();
            }
            if (path === "/dashboard") {
              await expect(page.locator(".track-subtitle")).toHaveCount(2);
              const diagnostic = page.getByRole("region", { name: "Optional Skills Check" });
              const explorations = page.getByRole("region", { name: "Optional Explorations" });
              for (const card of [diagnostic, explorations]) {
                await expect(card.getByRole("heading", { level: 2 }).locator(".icon-badge[aria-hidden=true][focusable=false]")).toBeVisible();
              }
              const diagnosticAction = diagnostic.getByRole("button", { name: "Start Optional Skills Check", exact: true });
              const lab = explorations.getByRole("link", { name: "Workflow Skills Lab", exact: true });
              const preview = explorations.getByRole("link", { name: "Technical Preview", exact: true });
              await expect(lab).toHaveAttribute("href", "/workflow-lab");
              await expect(preview).toHaveAttribute("href", "/technical-preview");
              await expect(lab).toHaveAccessibleDescription("Set up your workspace for independent evaluation.");
              await expect(preview).toHaveAccessibleDescription("Review code and explain what the evidence supports.");
              const exam = page.getByRole("region", { name: "Generalist Qualification Exam Readiness" });
              const opportunity = page.getByRole("region", { name: "Remote Opportunity Access" });
              const examAction = exam.getByRole("link", { name: "View Exam Readiness", exact: true });
              const opportunityAction = opportunity.getByRole("link", { name: "Check Curated Opportunity Queue", exact: true });
              await expect(opportunityAction).toHaveAttribute("href", "/opportunities");
              for (const action of [diagnosticAction, examAction, opportunityAction]) {
                await expect(action).toHaveClass(/secondary-button/);
                expect(await action.evaluate(button => {
                  const footer = button.parentElement!;
                  const card = footer.parentElement!;
                  const cardStyle = getComputedStyle(card);
                  const cardBottom = card.getBoundingClientRect().bottom - parseFloat(cardStyle.paddingBottom) - parseFloat(cardStyle.borderBottomWidth);
                  return Math.abs(footer.getBoundingClientRect().width - button.getBoundingClientRect().width) < 1
                    && Math.abs(cardBottom - button.getBoundingClientRect().bottom) < 1;
                })).toBe(true);
              }
              if (width === 1440) {
                const examBox = (await examAction.boundingBox())!;
                const opportunityBox = (await opportunityAction.boundingBox())!;
                expect(examBox.y + examBox.height).toBeCloseTo(opportunityBox.y + opportunityBox.height, 0);
              }
              await examAction.focus();
              await page.keyboard.press("Tab");
              await expect(page.getByRole("combobox", { name: "Learning Level" })).toBeFocused();
              await page.keyboard.press("Tab");
              await expect(page.getByRole("button", { name: "Save Learning Level", exact: true })).toBeFocused();
              await page.keyboard.press("Tab");
              await expect(opportunityAction).toBeFocused();
              await expect(opportunityAction).toHaveCSS("outline-width", "3px");
              await diagnosticAction.focus();
              await page.keyboard.press("Tab");
              await expect(lab).toBeFocused();
              expect(await lab.evaluate(link => getComputedStyle(link, "::after").outlineWidth)).toBe("3px");
              await page.keyboard.press("Tab");
              await expect(explorations.getByRole("link", { name: "Basic Prompting Lab", exact: true })).toBeFocused();
              await page.keyboard.press("Tab");
              await expect(preview).toBeFocused();
              const practice = page.getByRole("region", { name: "Generalist Practice Progress" });
              await expect(practice.getByRole("article")).toHaveCount(Number(await practice.getByRole("progressbar").getAttribute("aria-valuenow")) > 0 ? 2 : 1);
            }
            if (path === "/technical-preview") await expect(page.locator(".practice-catalog .competency-tag .icon-badge")).toHaveCount(6);
            if (path.startsWith("/practice/")) {
              const policyCards = await page.locator('[data-workspace-section="policy"]').count();
              await expect(page.locator("[data-workspace-section] .workspace-card-header .icon-badge[aria-hidden=true]")).toHaveCount(4 + policyCards);
            }
            if (path === "/practice" || path === "/capstone" || path === "/technical-preview") {
              await expect(page.locator("h1 + .track-subtitle")).toBeVisible();
            }
            if (path === "/capstone") {
              for (const selector of [".exam-overview", ".capstone-start-form", ".exam-start-warning"]) {
                const alignment = await page.locator(selector).evaluate(node => {
                  const parent = node.closest(".learner-page-header, .exam-readiness")!;
                  const style = getComputedStyle(parent);
                  const outer = parent.getBoundingClientRect();
                  const inner = node.getBoundingClientRect();
                  return [inner.left - outer.left - parseFloat(style.paddingLeft) - parseFloat(style.borderLeftWidth),
                    outer.right - inner.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth)];
                });
                for (const offset of alignment) expect(offset).toBeCloseTo(0, 1);
              }
            }
            for (const selector of sections) {
              const bounds = await page.locator(selector).evaluate((element) => {
                const { left, right } = element.getBoundingClientRect();
                return { left, right };
              });
              expect(bounds.left).toBeCloseTo(content.left, 1);
              expect(bounds.right).toBeCloseTo(content.right, 1);
            }
            await noOverflow(page);
          });
        }
      }
    }
  } finally { await db.$disconnect(); }
});

test("candidate navigation persists across all learning views with a keyboard rubric reference", async ({ page }) => {
  test.setTimeout(120000);
  const db = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  try {
    const candidate = await db.user.findUniqueOrThrow({ where: { accountCode: "demo-marcus" } });
    await db.candidateProfile.update({ where: { userId: candidate.id }, data: { onboardingCompletedAt: new Date() } });
    const scenario = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE", track: "GENERALIST", status: "PUBLISHED" } });
    const technical = await db.scenario.findFirstOrThrow({ where: { bank: "PRACTICE", track: "TECHNICAL_PREVIEW", status: "PUBLISHED" } });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page, "demo-marcus");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const destinations = [
      ["Dashboard", "/dashboard"], ["Learn", "/learn"], ["Practice", "/practice"], ["Exam", "/capstone"], ["Opportunities", "/opportunities"],
    ];
    const labs = nav.locator("summary", { hasText: "Interactive Labs" });
    await expect(nav.getByRole("link", { name: "Workflow Skills Lab", exact: true })).toBeHidden();
    const header = page.getByRole("banner");
    const optional = nav.getByRole("list", { name: "Interactive Labs" });
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      for (const [width, zoom] of [[1440, "100%"], [320, "200%"]] as const) {
        await page.setViewportSize({ width, height: 1000 });
        await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, zoom);
        const height = (await header.boundingBox())!.height;
        await labs.press("Enter");
        await expect(optional.getByRole("link")).toHaveCount(3);
        await expect(optional).toHaveCSS("position", "absolute");
        expect((await header.boundingBox())!.height).toBe(height);
        const bounds = (await optional.boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        await page.keyboard.press("Tab");
        await expect(optional.getByRole("link", { name: "Basic Prompting Lab" })).toBeFocused();
        await accessible(page);
        await page.keyboard.press("Escape");
        await expect(labs).toBeFocused();
        await expect(optional).toBeHidden();
        expect((await header.boundingBox())!.height).toBe(height);
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    await page.emulateMedia({ colorScheme: "light" });
    await labs.press("Enter");
    await optional.getByRole("link", { name: "Workflow Skills Lab" }).click();
    await expect(page).toHaveURL("/workflow-lab");
    await expect(optional).toBeHidden();
    await labs.press("Enter");
    await expect(optional.getByRole("link", { name: "Workflow Skills Lab" })).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    for (const [label, path] of destinations) {
      await nav.getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(path, { timeout: 20000 });
      if (path === "/capstone") {
        await expect(page.getByRole("heading", { name: "Generalist Qualification Exam", exact: true })).toBeVisible();
        await expect(page).toHaveTitle("Generalist Qualification Exam Readiness | RaterReady");
      }
      await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("button", { name: "Sign Out", exact: true })).toHaveCount(1);
      await expect(page.getByRole("banner")).toContainText("Marcus Vance");
      await expect(page.getByRole("banner")).toContainText("Candidate");
      await expect(page.getByRole("banner")).toContainText("DEMO - SYNTHETIC");
      expect((await page.locator(".app-shell").boundingBox())!.width).toBe(1152);
      await noOverflow(page);
    }
    await nav.getByRole("link", { name: "Dashboard", exact: true }).click();
    const rubric = page.getByRole("region", { name: "Understanding Rubrics & Evaluation Criteria" });
    await expect(rubric).toBeHidden();
    const referenceBar = page.getByRole("main").locator("summary").filter({ hasText: /^Reference$/ });
    const chevron = referenceBar.locator(":scope > svg");
    await expect(chevron).toHaveCSS("rotate", "none");
    await referenceBar.press("Enter");
    await expect(chevron).toHaveCSS("rotate", "180deg");
    await expect(rubric).toContainText("Safety & stated policy");
    const actionCards = await page.locator(".dashboard-action-grid > section").evaluateAll((cards) => cards.map((card) => {
      const { x, y, width, bottom } = card.getBoundingClientRect();
      return { x, y, width, bottom };
    }));
    expect(actionCards).toHaveLength(3);
    const [exam, level, opportunity] = actionCards;
    expect(exam.y).toBe(level.y);
    expect(exam.bottom).toBe(opportunity.bottom);
    expect(exam.width).toBeGreaterThan(2 * level.width);
    expect(level.x).toBe(opportunity.x);
    expect(level.y).toBeLessThan(opportunity.y);
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("dashboard-desktop.png"), fullPage: true });

    for (const path of ["/onboarding", "/diagnostic", "/learn/G1", `/technical-preview/${technical.id}`, "/opportunities/referral-demo", `/practice/${scenario.id}`]) {
      await page.goto(path);
      await expect(nav).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign Out", exact: true })).toHaveCount(1);
      if (path === "/learn/G1") await expect(nav.getByRole("link", { name: "Learn", exact: true })).toHaveAttribute("aria-current", "location");
    }
    expect((await page.locator(".app-shell").boundingBox())!.width).toBe(1152);
    await expect(nav.getByRole("link", { name: "Practice", exact: true })).toHaveAttribute("aria-current", "location");
    await page.getByText("Quick Reference", { exact: true }).press("Enter");
    const reference = page.locator("summary", { hasText: "Seven-Step Independent Evaluation Method" });
    await reference.focus(); await page.keyboard.press("Enter");
    const guide = page.getByRole("region", { name: "Understanding Rubrics & Evaluation Criteria" });
    for (const criterion of ["Factual accuracy", "Instruction following", "Safety & stated policy"]) await expect(guide.getByText(criterion, { exact: true })).toBeVisible();
    await accessible(page);
    await page.screenshot({ path: test.info().outputPath("practice-desktop.png"), fullPage: true });
    for (const path of ["/dashboard", "/practice", `/practice/${scenario.id}`, "/opportunities"]) {
      await page.goto(path);
      await page.setViewportSize({ width: 320, height: 740 });
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await noOverflow(page); await accessible(page);
      await expect(nav.getByRole("link", { name: "Opportunities", exact: true })).toBeVisible();
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    }
    // The skip link bypasses the entire shared banner; sign-out remains reachable with a native button.
    await page.goto(`/practice/${scenario.id}`);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Enter"); await expect(page.getByRole("main")).toBeFocused();
    await page.getByRole("button", { name: "Sign Out", exact: true }).focus(); await page.keyboard.press("Enter");
    await expect(page).toHaveURL("/login");
    await expect(nav).toHaveCount(0);
    const practicePath = `/practice/${scenario.id}`;
    await page.goto(practicePath);
    await expect(page).toHaveURL(`/login?redirectTo=${encodeURIComponent(practicePath)}`);
  } finally { await db.$disconnect(); }
});

test("reviewer header offers only the console, wide metrics, mobile reflow and sign-out", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page, "admin-michael");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link")).toHaveCount(1);
  await expect(nav.getByRole("link", { name: "Reviewer Console" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Reviewer Console" })).toHaveAttribute("href", "/admin");
  await expect(page.getByRole("banner")).toContainText("Michael Anthony Sprague");
  await expect(page.getByRole("banner").getByText("Operator Console", { exact: true })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toHaveText("RaterReady · Reviewer operations");
  expect((await page.locator(".app-shell").boundingBox())!.width).toBe(1152);
  const attention = page.getByRole("region", { name: "Needs Attention", exact: true });
  await expect(attention.getByRole("link", { name: /^\d+ reviews? waiting$/ })).toBeVisible();
  await expect(attention.getByRole("link", { name: /^\d+ open appeals?$/ })).toBeVisible();
  await expect(attention.getByText("Using backup", { exact: true })).toBeVisible();
  const metrics = page.getByRole("region", { name: "Grading Status", exact: true }).locator(":scope > .operator-metrics > div");
  await expect(metrics).toHaveCount(4);
  expect((await metrics.nth(0).boundingBox())!.y).toBe((await metrics.nth(3).boundingBox())!.y);
  const jump = page.getByRole("navigation", { name: "Console sections" });
  await expect(jump.getByRole("link")).toHaveText(["Pending queue", "Grading status", "Credentials", "Opportunity curation"]);
  await accessible(page);
  await page.screenshot({ path: test.info().outputPath("admin-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await noOverflow(page); await accessible(page);
  expect((await metrics.nth(1).boundingBox())!.y).toBeGreaterThan((await metrics.nth(0).boundingBox())!.y);
  await jump.getByRole("link", { name: "Opportunity curation" }).press("Enter");
  await expect(page).toHaveURL(/#opportunity-curation$/);
  const curation = page.getByRole("region", { name: "Opportunity Curation", exact: true });
  await expect(curation).toBeFocused();
  await expect(curation.getByRole("region", { name: "External Listings" }).locator("summary")).toHaveCount(3);
  const example = curation.getByRole("region", { name: "Synthetic Examples" });
  await expect(example.locator("summary").getByText("Synthetic example", { exact: true })).toBeVisible();
  await expect(example.getByText("Link pending verification")).toBeHidden();
  await example.locator("summary").press("Enter");
  await expect(example.getByText("Link pending verification")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("NO_FORMAL_PARTNERSHIP");
  await expect(page.getByRole("main")).not.toContainText("example.org");
  await noOverflow(page); await accessible(page);
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page).toHaveURL("/login");
  await page.goto("/admin"); await expect(page).toHaveURL("/login");
});

test("reviewer pills remain compact and admin tabs share the header rhythm", async ({ page }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page, "admin-michael");
  const header = page.getByRole("banner");
  const pills = header.locator(".account-controls").locator(".role-badge, .demo-badge, .account-action");
  await expect(pills).toHaveText(["Admin reviewer", "DEMO - SYNTHETIC", "Your Account", "Sign Out"]);
  const consoleLink = header.getByRole("link", { name: "Reviewer Console", exact: true });
  const adminNav = page.getByRole("navigation", { name: "Admin control panel" });
  const tabs = adminNav.getByRole("link");
  await expect(tabs).toHaveText(["Review & Grading", "Users & Access", "Site Telemetry", "Tester Feedback", "Audit Log"]);
  await expect(adminNav).toHaveCSS("border-top-width", "0px");
  await expect(consoleLink).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(tabs.first()).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
  await expect(tabs.first()).toHaveCSS("padding", await consoleLink.evaluate(link => getComputedStyle(link).padding));

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    for (const width of [1440, 1024, 768, 640]) {
      await page.setViewportSize({ width, height: 900 });
      const geometry = await pills.evaluateAll(items => items.map(item => {
        const bounds = item.getBoundingClientRect();
        return { y: bounds.y, height: bounds.height, whiteSpace: getComputedStyle(item).whiteSpace };
      }));
      expect(geometry).toHaveLength(4);
      expect(geometry.every(item => item.whiteSpace === "nowrap" && item.height === 44 && item.y === geometry[0].y)).toBe(true);
      await noOverflow(page);
      if (width === 1440) {
        const badge = header.getByText("Operator Console", { exact: true });
        expect(await badge.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      }
    }
    const name = header.getByText("Michael Anthony Sprague", { exact: true });
    await expect(name).toHaveAttribute("title", "Michael Anthony Sprague");
    await expect(name).toHaveCSS("text-overflow", "ellipsis");
    await page.setViewportSize({ width: 320, height: 740 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await noOverflow(page);
    await accessible(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
  }

  await header.getByRole("link", { name: "Your Account", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(header.getByRole("button", { name: "Sign Out", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(consoleLink).toBeFocused();
  await expect(consoleLink).toHaveCSS("outline-width", "3px");
  await page.keyboard.press("Tab");
  await expect(tabs.first()).toBeFocused();
  await page.keyboard.press("Tab");
  const users = adminNav.getByRole("link", { name: "Users & Access", exact: true });
  await expect(users).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/admin/users");
  await expect(users).toHaveAttribute("aria-current", "page");
});

test("admin judge posture and the quota-limited fixture health check reflow with keyboard focus", async ({ page }) => {
  test.setTimeout(60_000);
  await signIn(page, "admin-michael");
  const details = page.locator("summary", { hasText: /^Technical details$/ });
  const posture = page.getByRole("region", { name: "Current Judge Posture" });
  await expect(posture).toBeHidden();
  await details.press("Enter");
  for (const label of ["Judge A", "Judge B"]) {
    const slot = posture.getByRole("region", { name: label, exact: true });
    await expect(slot).toContainText("Deterministic Fallback");
    await expect(slot).toContainText("Local fixture");
    await expect(slot).toContainText("Circuit breaker");
    await expect(slot).toContainText("Inactive");
  }
  const telemetry = page.getByRole("region", { name: "Recent Receipt Telemetry" });
  await expect(telemetry.getByText("Agreed pairs", { exact: true })).toBeVisible();
  await expect(telemetry.getByText("Backup votes", { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  const health = page.getByRole("region", { name: /^Judge Health Check/ });
  const run = health.getByRole("button", { name: "Run judge health check" });
  const submit = async () => {
    const response = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/admin");
    await run.press("Enter");
    await response;
    await expect(run).not.toHaveAttribute("aria-disabled", "true");
  };
  await run.focus();
  await expect(run).toHaveCSS("outline-width", "3px");
  await submit();
  await expect(run).toBeFocused();
  await expect(health.getByRole("status")).toContainText("Health check complete");
  await expect(health.getByText("Valid", { exact: true })).toHaveCount(2);
  const modelDetails = telemetry.locator("summary");
  if (await modelDetails.count()) {
    await modelDetails.press("Enter");
    await expect(telemetry.getByText("Mean latency", { exact: true }).first()).toBeVisible();
  }
  await noOverflow(page);
  await accessible(page);
  await submit();
  await submit();
  await submit();
  await expect(health.getByRole("status")).toContainText("Health check limit reached");
});
