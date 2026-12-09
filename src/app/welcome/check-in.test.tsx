// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BasicPromptingLab } from "@/components/labs/BasicPromptingLab";
import { LearningDashboard } from "../dashboard/learning-dashboard";
import { WelcomeCheckIn } from "./check-in";
import WelcomePage from "./page";
import OnboardingPage from "../onboarding/page";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), snapshot: vi.fn(), redirect: vi.fn(), chooseLevel: vi.fn(), completeWelcomeCheckIn: vi.fn(), beginSkillsCheck: vi.fn(), skipSkillsCheck: vi.fn() }));
const checkIn = <WelcomeCheckIn userId="guarded-learner" savedProgress="NOT_STARTED" />;
vi.mock("server-only", () => ({}));
vi.mock("../../server/auth/page-access", () => ({ requirePageRole: mocks.guard }));
vi.mock("../../lib/prisma", () => ({ prisma: "TEST_DB" }));
vi.mock("../../server/learning/service", () => ({ getLearningSnapshot: mocks.snapshot }));
vi.mock("../learning/actions", () => mocks);
vi.mock("../credentials/actions", () => ({ updateCredentialSharingAction: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
beforeEach(() => {
  vi.resetAllMocks(); mocks.guard.mockResolvedValue({ id: "guarded-learner" });
  mocks.snapshot.mockResolvedValue({ onboardingCompletedAt: null, selectedLevel: "FOUNDATIONS", diagnosticStatus: "NOT_STARTED" });
  mocks.redirect.mockImplementation((path: string) => { throw new Error(`REDIRECT:${path}`); });
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("welcome check-in boundaries and semantics", () => {
  it("welcomes beginners, defines terms and exposes three optional native radio groups", async () => {
    render(await WelcomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Welcome to RaterReady!" })).toBeDefined();
    expect(screen.getByText("There are no wrong answers here", { exact: false })).toBeDefined();
    expect(screen.getByText("large language model (LLM)", { exact: false })).toBeDefined();
    expect(screen.getByText("Reinforcement learning from human feedback (RLHF)", { exact: false })).toBeDefined();
    expect(screen.getByText("Ctrl+F (Cmd+F on a Mac)", { exact: false })).toBeDefined();
    expect(screen.getAllByRole("group", { name: /^[123]\./ })).toHaveLength(3);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(9);
    expect(radios.every((radio) => !radio.checked && !radio.required && radio.labels?.length)).toBe(true);
    expect(document.querySelector(".welcome-check-in form")).toBeNull();
    expect(screen.getAllByRole("button", { name: /^Choose (Foundations|Intermediate Practice|Advanced Calibration)$/ })).toHaveLength(3);
    const disclosures = within(screen.getByRole("complementary", { name: "Non-certifying welcome check-in" }));
    expect(disclosures.getByText("85% passing standard for a finalized Generalist Qualification Exam after owner review", { exact: false })).toBeDefined();
    expect(disclosures.getByText("never grants a credential", { exact: false })).toBeDefined();
    expect(disclosures.getByText("Your check-in answers stay on this page", { exact: false })).toBeDefined();
    expect(mocks.snapshot).toHaveBeenCalledWith("TEST_DB", "guarded-learner");
  });

  it.each([[0, "Foundations"], [1, "Intermediate Practice"], [2, "Advanced Calibration"]] as const)("recommends %s with a focused heading, one-click explicit choice and unrestricted alternatives", (index, title) => {
    render(checkIn);
    for (const group of screen.getAllByRole("group")) fireEvent.click(within(group).getAllByRole("radio")[index]);
    fireEvent.click(screen.getByRole("button", { name: "Show my starting suggestion" }));
    const result = within(screen.getByRole("region", { name: "A Starting Point for You" }));
    expect(result.getByRole("heading", { name: title })).toBeDefined();
    if (index === 0) {
      for (const [lab, href] of [["Basic Prompting Lab", "/learn/prompting-lab"], ["Workflow Skills Lab", "/workflow-lab"]]) {
        const card = result.getByRole("complementary", { name: lab });
        const link = within(card).getByRole("link", { name: lab });
        const badge = within(card).getByText("Recommended", { exact: true });
        expect(card.className).toBe("welcome-workflow-note");
        expect(link.getAttribute("href")).toBe(href);
        expect(badge.className).toBe("status-badge status-neutral");
        expect(link.nextElementSibling).toBe(badge);
      }
    } else {
      expect(result.queryByRole("link", { name: "Basic Prompting Lab" })).toBeNull();
    }
    if (index === 2) expect(result.queryByRole("link", { name: "Workflow Skills Lab" })).toBeNull();
    expect(document.activeElement).toBe(result.getByRole("heading", { name: "A Starting Point for You" }));
    const form = result.getByRole("button", { name: `Start with ${title}` }).closest("form")!;
    expect(new FormData(form).get("level")).toBe(["FOUNDATIONS", "INTERMEDIATE", "ADVANCED"][index]);
    const expectedFields = index === 2 ? ["level"] : ["level", "workflowLabRecommended"];
    expect([...new FormData(form).keys()]).toEqual(expectedFields);
    const override = screen.getByRole("button", { name: "Choose Advanced Calibration" }).closest("form")!;
    expect([...new FormData(override).keys()]).toEqual(expectedFields);
    expect(screen.getAllByRole("button", { name: /^Choose (Foundations|Intermediate Practice|Advanced Calibration)$/ })).toHaveLength(3);
    expect(mocks.completeWelcomeCheckIn).not.toHaveBeenCalled();
    expect(mocks.beginSkillsCheck).not.toHaveBeenCalled();
  });

  it("allows blank or partial check-ins and clears stale advice on editing", () => {
    render(checkIn);
    fireEvent.click(screen.getByRole("button", { name: "Show my starting suggestion" }));
    expect(screen.getByText("Choose Any Starting Level")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Basic Prompting Lab" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Start with/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Skip the check-in and choose any level" }).getAttribute("href")).toBe("/onboarding#direct-path-heading");
    fireEvent.click(screen.getAllByRole("radio")[0]);
    expect(screen.queryByRole("region", { name: "A Starting Point for You" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show my starting suggestion" }));
    expect(screen.getByText("You left some questions open.", { exact: false })).toBeDefined();
    expect(screen.getByRole("link", { name: "Workflow Skills Lab" }).getAttribute("href")).toBe("/workflow-lab");
    expect(mocks.completeWelcomeCheckIn).not.toHaveBeenCalled();
  });

  it("keeps the Foundations prompting callout after Workflow Skills Lab is complete", () => {
    render(<WelcomeCheckIn userId="guarded-learner" savedProgress="COMPLETED" />);
    fireEvent.click(screen.getByRole("radio", { name: "I'd like help getting started with these tasks." }));
    fireEvent.click(screen.getByRole("button", { name: "Show my starting suggestion" }));

    const result = within(screen.getByRole("region", { name: "A Starting Point for You" }));
    expect(result.getByRole("heading", { name: "Foundations" })).toBeDefined();
    expect(result.queryByRole("complementary", { name: "Workflow Skills Lab" })).toBeNull();
    const prompting = within(result.getByRole("complementary", { name: "Basic Prompting Lab" }));
    expect(prompting.getByText("Recommended")).toBeDefined();
  });

  it("carries the welcome recommendation into Optional Explorations and clears only the prompting pill on completion", () => {
    const progressKey = "raterready_prompt_lab_v1";
    window.localStorage.setItem(progressKey, '["clarity","constraints","format","format"]');
    const welcome = render(checkIn);
    fireEvent.click(screen.getByRole("radio", { name: "I haven't used AI tools yet." }));
    fireEvent.click(screen.getByRole("button", { name: "Show my starting suggestion" }));
    welcome.unmount();

    const userId = "guarded-learner";
    const now = new Date();
    render(<>
      <LearningDashboard
        user={{
          id: userId, name: "Demo Learner", accountCode: "demo-marcus", role: "CANDIDATE",
          sessionVersion: 0, isSyntheticFixture: true, emailVerifiedAt: now.toISOString(),
          demoLabel: "DEMO - SYNTHETIC",
        }}
        profile={{
          userId, selectedLevel: "FOUNDATIONS", track: "GENERALIST", diagnosticStatus: "NOT_STARTED",
          onboardingCompletedAt: now, startedIntermediateFromDiagnostic: false,
          workflowLabRecommended: true, workflowLabProgress: "NOT_STARTED",
          firstLessonOpenedAt: null, lastActiveAt: null, timeMultiplier: 1, createdAt: now, updatedAt: now,
          moduleProgress: [], practiceProgress: [], diagnostic: null, curriculum: [],
        }}
        continuation={{ kind: "unavailable", level: "FOUNDATIONS" }}
        activeDraft={null}
      />
      <BasicPromptingLab />
    </>);
    const explorations = within(screen.getByRole("region", { name: "Optional Explorations" }));
    const workflow = within(explorations.getByRole("link", { name: "Workflow Skills Lab" }).closest("li")!);
    const prompting = within(explorations.getByRole("link", { name: "Basic Prompting Lab" }).closest("li")!);
    expect(prompting.getByText("Recommended").className).toBe(workflow.getByText("Recommended").className);
    expect(screen.getByText("3 of 4 Modules Completed")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Grounding and Fact Safety" }));
    fireEvent.click(screen.getByRole("radio", { name: "Say the Notice Gives No Price" }));

    expect(window.localStorage.getItem(progressKey)).toBe('["clarity","constraints","format","grounding"]');
    expect(prompting.queryByText("Recommended")).toBeNull();
    expect(workflow.getByText("Recommended")).toBeDefined();
  });

  it("redirects an onboarded learner to the dashboard and hides the welcome entry on onboarding", async () => {
    mocks.snapshot.mockResolvedValue({ onboardingCompletedAt: new Date(), selectedLevel: "INTERMEDIATE" });
    await expect(WelcomePage()).rejects.toThrow("REDIRECT:/dashboard");
    render(await OnboardingPage({ searchParams: Promise.resolve({}) }));
    expect(screen.queryByRole("link", { name: "Try the welcome check-in" })).toBeNull();
    expect(screen.getByRole("button", { name: "Start Optional Skills Check" })).toBeDefined();
  });

  it("keeps welcome entry, direct choices and the separate skills diagnostic available on onboarding", async () => {
    render(await OnboardingPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "Try the welcome check-in" }).getAttribute("href")).toBe("/welcome");
    expect(screen.getByRole("button", { name: "Start Optional Skills Check" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Choose Advanced Calibration" })).toBeDefined();
  });

  it("withholds welcome content and profile lookups if the candidate guard fails", async () => {
    mocks.guard.mockRejectedValue(new Error("Forbidden"));
    await expect(WelcomePage()).rejects.toThrow("Forbidden");
    expect(mocks.guard).toHaveBeenCalledWith("CANDIDATE");
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });
});
