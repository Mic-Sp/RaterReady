// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { generalistCompetencyOrder } from "../../lib/generalist-competencies";
import { LearningDashboard } from "../dashboard/learning-dashboard";
import CandidateDashboardPage from "../dashboard/page";
import CapstoneReadinessPage from "./page";
import type { CapstoneReadiness } from "../../server/capstone/service";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), readiness: vi.fn(), start: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../lib/prisma", () => ({ prisma: "TEST_DB" }));
vi.mock("../../server/auth/page-access", () => ({ requirePageRole: mocks.guard }));
vi.mock("../../server/capstone/service", () => ({ getCapstoneReadiness: mocks.readiness }));
vi.mock("./actions", () => ({ resumeCapstoneAction: vi.fn(), startCapstoneAction: mocks.start }));
vi.mock("./server-status-refresh", () => ({ ServerStatusRefresh: () => null }));
vi.mock("../components/account-link-forms", () => ({ VerificationRequestForm: () => <button>Send / Resend Verification Link</button> }));
vi.mock("../credentials/actions", () => ({ updateCredentialSharingAction: vi.fn() }));
vi.mock("../learning/actions", () => ({ advanceLearningLevel: vi.fn(), beginSkillsCheck: vi.fn(), chooseLevel: vi.fn() }));

const internalExamLabels = /\bForm\s+[AB]\b|unused scenario sets|remainingForms/i;

const base: CapstoneReadiness = {
  form: "A", remediation: null, earlierFormA: null, kind: "MISSING_PRACTICE", serverNow: "2026-11-20T12:00:00.000Z", timeMultiplier: 1.5, grantedSeconds: 5400,
  practice: { placement: null, accelerated: false, total: 18, practiced: 0, required: 12, completed: 0,
    missing: generalistCompetencyOrder.flatMap(competency => (["FOUNDATIONS", "INTERMEDIATE"] as const).map(level => ({ competency, level }))) },
  practiceSubmissionCounts: { G1: 0, G2: 0, G3: 0, G4: 0, G5: 0, G6: 0 },
  remainingForms: 2, cooldownUntil: null, attempt: null, lastExpiredAt: null,
  blueprint: { id: "blueprint", version: 1, baseDurationSeconds: 3600, retakeCooldownHours: 48,
    requireGeneralistPractice: true, questionCount: 6, writtenPromptCount: 3, independentWorkPolicyVersion: "independent-work-v1",
    rules: ["Do not use external generative AI assistants such as ChatGPT, Claude or Gemini.", "Traditional search engines and ordinary notes are permitted."],
    scoringPolicy: { version: 1, passingThreshold: 85, judgment: 40, rubric: 30, verification: 25, written: 5 } },
};
const ready: CapstoneReadiness = {
  ...base, kind: "READY", practice: { ...base.practice, practiced: 12, completed: 12, missing: [] },
  practiceSubmissionCounts: { G1: 2, G2: 1, G3: 2, G4: 2, G5: 1, G6: 2 },
};
const firstResult = {
  form: "A", passed: false, finalScore: 84, deterministicScore: 79, writtenScore: 5, attemptId: "reviewed",
  finalizedAt: base.serverNow, retakeAvailableAfter: "2026-11-22T12:00:00.000Z",
} as const;

async function renderEntry(notice?: string) {
  return render(await CapstoneReadinessPage({ searchParams: Promise.resolve({ notice }) }));
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue({ id: "guarded-candidate" });
  mocks.readiness.mockResolvedValue(base);
});
afterEach(cleanup);

describe("Generalist Qualification Exam Readiness page", () => {
  it.each([CandidateDashboardPage, CapstoneReadinessPage])("authorizes a synthetic preview without readiness or live controls", async page => {
    const { container } = render(await page({ searchParams: Promise.resolve({ tour: "1" }) }));
    expect(mocks.guard).toHaveBeenCalledWith("CANDIDATE");
    expect(mocks.readiness).not.toHaveBeenCalled();
    expect(container.querySelector("[data-synthetic-disclosure]")).not.toBeNull();
    expect(container.querySelector("[data-synthetic-badge]")).toBeNull();
    expect(container.querySelector("[data-tour]")).toBeTruthy();
    expect(container.querySelector("form,button,a")).toBeNull();
  });

  it("explains email verification while keeping learning available and start disabled", async () => {
    mocks.readiness.mockResolvedValue({ ...ready, kind: "EMAIL_UNVERIFIED" });
    const { container } = await renderEntry();
    expect(screen.getByRole("heading", { name: "Verify Your Email to Start" })).toBeDefined();
    expect(screen.getByText(/you can keep learning and practicing/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Send / Resend Verification Link" })).toBeDefined();
    expect((screen.getByRole("button", { name: "Start Qualification Exam" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("checkbox") as HTMLInputElement).disabled).toBe(true);
    expect(container.querySelector('[name="blueprintId"]')).toBeNull();
  });

  it("checks the exact page role before any readiness lookup", async () => {
    mocks.guard.mockRejectedValue(new Error("Forbidden"));
    await expect(renderEntry()).rejects.toThrow("Forbidden");
    expect(mocks.guard).toHaveBeenCalledWith("CANDIDATE");
    expect(mocks.readiness).not.toHaveBeenCalled();
  });

  it("summarizes the exam, points to a missing area and collapses scoring and timing details", async () => {
    const { container } = await renderEntry("PRIVATE_MESSAGE");
    expect(screen.getByText("60 minutes · 6 scenarios (3 with short written answers) · Pass at 85%.")).toBeDefined();
    expect(screen.getByText(/^Your time limit:/).textContent).toBe("Your time limit: 90 minutes.");
    const readiness = within(screen.getByRole("region", { name: "Before You Start" }));
    expect(container.querySelectorAll(".exam-checklist > li")).toHaveLength(3);
    expect(readiness.getByText("0 of 18 scenarios practiced")).toBeDefined();
    const required = readiness.getByRole("progressbar", { name: "Required Practice Completions" });
    expect(required.getAttribute("aria-valuenow")).toBe("0");
    expect(required.getAttribute("aria-valuemax")).toBe("12");
    expect(required.children).toHaveLength(6);
    expect(required.previousElementSibling?.textContent).toBe("0 of 12 required practice completions");
    expect(readiness.getByText("12 of 18 catalog scenarios required.")).toBeDefined();
    expect(readiness.getByRole("link", { name: "Practice Skill 1" }).getAttribute("href")).toBe("/practice?competency=G1&level=FOUNDATIONS");
    expect(readiness.getByRole("heading", { name: "Complete the Required Practice" })).toBeDefined();
    expect((readiness.getByRole("button", { name: "Start Qualification Exam" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("PRIVATE_MESSAGE")).toBeNull();

    const summary = screen.getByText("Exam Details");
    expect(summary.closest("details")?.open).toBe(false);
    await userEvent.setup().click(summary);
    expect(summary.closest("details")?.open).toBe(true);
    for (const text of ["Passing threshold: 85%", "1.5×", "independent-work-v1", "40 points", "30 points", "25 points", "5 points"]) {
      expect(screen.getByText(text, { exact: true })).toBeDefined();
    }
    expect(screen.getByText(/One retake is available after a reviewed first attempt score below 85%/)).toBeDefined();
    expect(screen.getByText(/Complete one Generalist practice submission after your first attempt is reviewed and allow 48 hours from finalization/)).toBeDefined();
    expect(container.innerHTML).not.toMatch(internalExamLabels);
  });

  it("shows the latest finalized score and a keyboard-accessible practice path before a retake", async () => {
    mocks.readiness.mockResolvedValue({ ...ready, form: "B", kind: "REMEDIATION", remediation: "NEEDED",
      latestFinalized: firstResult });
    const { container } = await renderEntry();
    expect(screen.getByRole("heading", { name: "Practice Once More to Unlock Your Retake" })).toBeDefined();
    expect(screen.queryByRole("progressbar", { name: "Required Practice Completions" })).toBeNull();
    expect(screen.getByText("Latest finalized score · 84.00 / 100.")).toBeDefined();
    expect(container.innerHTML).not.toMatch(internalExamLabels);
    expect(screen.getByRole("link", { name: "View Score and Competency Feedback" }).getAttribute("href")).toBe("/capstone/reviewed");
    expect(screen.getByRole("link", { name: "Open Generalist Practice" }).getAttribute("href")).toBe("/practice");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start Qualification Exam" }).disabled).toBe(true);
  });

  it("keeps start disabled until the learner accepts and offers extra practice without blocking eligibility", async () => {
    mocks.readiness.mockResolvedValue(ready);
    const { container, rerender } = await renderEntry();
    const start = screen.getByRole<HTMLButtonElement>("button", { name: "Start Qualification Exam" });
    const consent = screen.getByRole<HTMLInputElement>("checkbox", { name: /I have read and will follow/ });
    const browserUser = userEvent.setup();
    expect(screen.getByRole("heading", { name: "You're Eligible to Start" })).toBeDefined();
    expect(screen.getByText("12 of 18 scenarios practiced")).toBeDefined();
    expect(screen.getByRole("link", { name: "Browse Generalist Practice" }).getAttribute("href")).toBe("/practice");
    expect(screen.getByText("Skill 5 · Safety & Policy Awareness").parentElement?.textContent).toContain("1 submission");
    expect(start.previousElementSibling).toBe(screen.getByText(/timer starts immediately and cannot be paused/).parentElement);
    expect(start.disabled).toBe(true);
    expect(consent.checked).toBe(false);
    expect(container.querySelector<HTMLInputElement>('[name="independentWorkPolicyVersion"]')?.value).toBe("independent-work-v1");
    const policy = screen.getByText("Read the Independent-Work Policy");
    expect(policy.closest("details")?.open).toBe(false);
    await browserUser.click(policy);
    expect(policy.closest("details")?.querySelectorAll("li")).toHaveLength(2);
    await browserUser.click(consent);
    expect(start.disabled).toBe(false);
    await browserUser.click(consent);
    expect(start.disabled).toBe(true);

    await browserUser.click(consent);
    mocks.readiness.mockResolvedValue({ ...ready, blueprint: { ...ready.blueprint!, independentWorkPolicyVersion: "independent-work-v2" } });
    rerender(await CapstoneReadinessPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole<HTMLInputElement>("checkbox", { name: /I have read and will follow/ }).checked).toBe(false);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Start Qualification Exam" }).disabled).toBe(true);
    expect(mocks.start).not.toHaveBeenCalled();
  });
});

function dashboard(readiness: CapstoneReadiness) {
  const userId = "dashboard-learner";
  const now = new Date(base.serverNow);
  const placement = readiness.practice.placement;
  return <LearningDashboard
    user={{ id: userId, name: "Demo Learner", accountCode: "demo-learner", role: "CANDIDATE",
      sessionVersion: 0, isSyntheticFixture: true, emailVerifiedAt: null, demoLabel: "DEMO - SYNTHETIC" }}
    profile={{
      userId, selectedLevel: "FOUNDATIONS", track: "GENERALIST", diagnosticStatus: placement ? "COMPLETED" : "NOT_STARTED",
      onboardingCompletedAt: now, startedIntermediateFromDiagnostic: false, workflowLabRecommended: false,
      workflowLabProgress: "NOT_STARTED", firstLessonOpenedAt: null, lastActiveAt: null, timeMultiplier: 1,
      createdAt: now, updatedAt: now, moduleProgress: [], practiceProgress: [], curriculum: [],
      diagnostic: placement ? { candidateId: userId, status: "COMPLETED", suggestedLevel: placement,
        revision: 1, version: 1, answersJson: {}, feedbackJson: null, startedAt: now, completedAt: now,
        isSyntheticFixture: true, demoLabel: "DEMO - SYNTHETIC" } : null,
    }}
    readiness={readiness} continuation={{ kind: "unavailable", level: "FOUNDATIONS" }} activeDraft={null}
  />;
}

it.each([
  ["ADVANCED", "Advanced Calibration", true],
  ["INTERMEDIATE", "Intermediate Practice", true],
  ["FOUNDATIONS", "Foundations", false],
] as const)("shows stored %s placement consistently on the dashboard and exam page", async (placement, title, accelerated) => {
  const view = { ...base, practice: { ...base.practice, placement, accelerated, required: accelerated ? 6 : 12 } };
  mocks.readiness.mockResolvedValue(view);
  const guidance = `Diagnostic placement: ${title}. ${accelerated
    ? "Complete one Intermediate or Advanced scenario for each skill."
    : "Complete one Foundations and one Intermediate scenario for each skill."}`;

  const rendered = render(dashboard(view));
  const level = screen.getByRole("region", { name: "Change Your Learning Level" });
  expect(level.textContent).toContain(`Diagnostic Suggestion · ${title}`);
  expect(within(screen.getByRole("region", { name: "Generalist Qualification Exam Readiness" })).getByText(guidance)).toBeDefined();
  rendered.unmount();

  await renderEntry();
  const exam = within(screen.getByRole("region", { name: "Before You Start" }));
  expect(exam.getByText(guidance)).toBeDefined();
  expect(exam.getByRole("progressbar", { name: "Required Practice Completions" }).getAttribute("aria-valuemax"))
    .toBe(String(view.practice.required));
});

it("shows candidate dashboard readiness and both result links without form names or pool counts", () => {
  const { container, rerender } = render(dashboard({ ...base, kind: "EMAIL_UNVERIFIED" }));
  expect(screen.getByText("Verify Your Email Before Starting the Exam")).toBeDefined();
  const required = screen.getByRole("progressbar", { name: "Required Practice Completions" });
  expect(required.getAttribute("aria-valuenow")).toBe("0");
  expect(required.getAttribute("aria-valuemax")).toBe("12");
  expect(screen.getByText("12 of 18 catalog scenarios required.")).toBeDefined();
  expect(container.innerHTML).not.toMatch(internalExamLabels);

  rerender(dashboard({
    ...ready, form: "B", kind: "RETAKE_COMPLETE",
    latestFinalized: { ...firstResult, form: "B", attemptId: "retake", retakeAvailableAfter: null },
    earlierFormA: { attemptId: firstResult.attemptId, finalScore: firstResult.finalScore },
  }));
  expect(screen.getByRole("link", { name: "View Score and Feedback" }).getAttribute("href")).toBe("/capstone/retake");
  expect(screen.getByRole("link", { name: "View First Attempt Feedback" }).getAttribute("href")).toBe("/capstone/reviewed");
  expect(container.innerHTML).not.toMatch(internalExamLabels);
});
