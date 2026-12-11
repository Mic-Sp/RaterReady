// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Competency, LearningLevel } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { curriculumLessons } from "../../../prisma/curriculum-lessons";
import { generalistCompetencyOrder } from "../../lib/generalist-competencies";
import type { LevelContinuation } from "../../lib/learning-progression";
import { LearningDashboard } from "./learning-dashboard";
import { SegmentBar } from "../components/segment-bar";

vi.mock("server-only", () => ({}));
vi.mock("../learning/actions", () => ({ advanceLearningLevel: vi.fn(), beginSkillsCheck: vi.fn(), chooseLevel: vi.fn() }));
vi.mock("../credentials/actions", () => ({ updateCredentialSharingAction: vi.fn() }));
afterEach(cleanup);

const candidateId = "demo-marcus";
const savedAt = new Date("2026-11-20T12:00:00Z");
const latestAt = new Date("2026-11-21T12:00:00Z");
const selectedLevel = "FOUNDATIONS";
const curriculum = curriculumLessons.filter((lesson) => lesson.level === selectedLevel)
  .map(({ level, competency, content }) => ({ level, competency, ...content }));

function lessonProgress(competency: Competency, level: LearningLevel = selectedLevel, completedAt = savedAt) {
  return { id: `${level}-${competency}`, candidateId, competency, level, completedAt };
}

function practiceProgress(competency: Competency, level: LearningLevel = selectedLevel, lastCompletedAt = savedAt) {
  return { candidateId, competency, level, firstCompletedAt: savedAt, lastCompletedAt, submissionCount: 1 };
}

function renderFocus(
  moduleProgress: ReturnType<typeof lessonProgress>[],
  practice: ReturnType<typeof practiceProgress>[],
  continuation: LevelContinuation = { kind: "unavailable", level: selectedLevel },
) {
  render(<LearningDashboard
    user={{ id: candidateId, name: "Demo Learner", accountCode: candidateId, role: "CANDIDATE",
      sessionVersion: 0, isSyntheticFixture: true, emailVerifiedAt: savedAt.toISOString(), demoLabel: "DEMO - SYNTHETIC" }}
    profile={{
      userId: candidateId, selectedLevel, track: "GENERALIST", diagnosticStatus: "NOT_STARTED",
      onboardingCompletedAt: savedAt, startedIntermediateFromDiagnostic: false,
      workflowLabRecommended: false, workflowLabProgress: "IN_PROGRESS",
      firstLessonOpenedAt: null, lastActiveAt: null, timeMultiplier: 1, createdAt: savedAt, updatedAt: savedAt,
      moduleProgress, practiceProgress: practice, diagnostic: null, curriculum,
    }}
    continuation={continuation}
    activeDraft={{ scenarioId: "saved-scenario", scenario: { title: "Saved Example" } }}
  />);
  const lessons = within(screen.getByRole("region", { name: "Learning Curriculum" }));
  const skills = within(screen.getByRole("region", { name: "Generalist Practice Progress" }));
  expect(lessons.getByRole("link", { name: /^Browse All Lessons/ }).getAttribute("href")).toBe("/learn?level=FOUNDATIONS");
  expect(skills.getByRole("link", { name: "Browse All Generalist Practice Scenarios" }).getAttribute("href")).toBe("/practice?level=ALL");
  expect(skills.getByRole("link", { name: /^Open Saved Draft/ }).getAttribute("href")).toBe("/practice/saved-scenario");
  expect(screen.queryByRole("region", { name: "Your Learning Progress" })).toBeNull();
  return { lessons, skills };
}

describe("dashboard focus cards", () => {
  it("shows only the first activity in each focus row when the selected level has no progress", () => {
    const { lessons, skills } = renderFocus([lessonProgress("G1", "ADVANCED")], [practiceProgress("G1", "ADVANCED")]);
    expect(lessons.getAllByRole("article")).toHaveLength(1);
    expect(skills.getAllByRole("article")).toHaveLength(1);
    expect(lessons.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
    expect(skills.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
    expect(lessons.getByText("Up Next")).toBeDefined();
    expect(skills.getByText("Up Next")).toBeDefined();
    expect(lessons.getByRole("link", { name: "Read Lesson 1" }).getAttribute("href")).toBe("/learn/G1?level=FOUNDATIONS");
    expect(skills.getByRole("link", { name: "Practice Skill 1" }).getAttribute("href")).toBe("/practice?competency=G1&level=FOUNDATIONS");
    expect(screen.getByText("In Progress", { exact: true })).toBeDefined();
    expect(screen.getByText("Opportunities Unlock After You Pass the Exam", { exact: true })).toBeDefined();
    const opportunities = within(screen.getByRole("region", { name: "Remote Opportunity Access" }));
    expect(opportunities.getByText("Locked", { exact: true })).toBeDefined();
    expect(opportunities.queryByRole("progressbar")).toBeNull();
    expect(screen.getByText("Welcome back, Demo Learner. Your next step is Read the Prompt and Find the Rubric.")).toBeDefined();
    expect(screen.queryByText("Path to a RaterReady Credential")).toBeNull();
    const next = screen.getByRole("region", { name: "What’s Next" });
    expect(within(next).getByText("Credentials are issued after owner review confirms a passing score.")).toBeDefined();
    expect(within(next).getByText("Qualify · 85%+ Score")).toBeDefined();
    expect(next.querySelector('[aria-current="step"]')?.textContent).toContain("Learn");
    expect(next.querySelectorAll('[data-state="locked"]')).toHaveLength(3);
    expect(document.querySelectorAll(".learning-dashboard .primary-button")).toHaveLength(1);
  });

  it("shows the latest practice, highest completed lesson, and first unfinished activities", () => {
    const { lessons, skills } = renderFocus(
      [lessonProgress("G1", selectedLevel, latestAt), lessonProgress("G5")],
      [practiceProgress("G2", selectedLevel, latestAt), practiceProgress("G5"), practiceProgress("G1", selectedLevel, latestAt)],
    );
    expect(lessons.getAllByRole("article")).toHaveLength(2);
    expect(skills.getAllByRole("article")).toHaveLength(2);
    expect(lessons.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("2");
    expect(skills.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("3");
    expect(lessons.getByText("Last Completed")).toBeDefined();
    expect(skills.getByText("Last Practiced")).toBeDefined();
    expect(lessons.getByText("Up Next")).toBeDefined();
    expect(skills.getByText("Up Next")).toBeDefined();
    const review = lessons.getByRole("link", { name: "Review Lesson 5" });
    const read = lessons.getByRole("link", { name: "Read Lesson 2" });
    const revisit = skills.getByRole("link", { name: "Revisit Skill 2" });
    const practice = skills.getByRole("link", { name: "Practice Skill 3" });
    expect(review.getAttribute("href")).toBe("/learn/G5?level=FOUNDATIONS");
    expect(read.getAttribute("href")).toBe("/learn/G2?level=FOUNDATIONS");
    expect(revisit.getAttribute("href")).toBe("/practice?competency=G2&level=FOUNDATIONS");
    expect(practice.getAttribute("href")).toBe("/practice?competency=G3&level=FOUNDATIONS");
    expect(review.classList.contains("secondary-button")).toBe(true);
    expect(revisit.classList.contains("secondary-button")).toBe(true);
    expect(read.classList.contains("secondary-button")).toBe(true);
    expect(practice.classList.contains("secondary-button")).toBe(true);
    expect(read.closest(".dashboard-up-next")).not.toBeNull();
    expect(practice.closest(".dashboard-up-next")).not.toBeNull();
  });

  it("collapses completed lessons and marks completed stages while preserving the catalog link", () => {
    const { lessons, skills } = renderFocus(generalistCompetencyOrder.map((code) => lessonProgress(code)),
      generalistCompetencyOrder.map((code) => practiceProgress(code)), { kind: "exam" });
    const practiceComplete = within(skills.getByRole("article", { name: "All 6 Skills Practiced" }));
    expect(lessons.queryByRole("article")).toBeNull();
    expect(skills.getAllByRole("article")).toHaveLength(2);
    expect(lessons.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("6");
    expect(skills.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("6");
    expect(lessons.queryByText("Up Next")).toBeNull();
    expect(skills.queryByText("Up Next")).toBeNull();
    expect(skills.getByRole("link", { name: "Revisit Skill 6" })).toBeDefined();
    expect(lessons.getByText("Foundations Complete").parentElement?.textContent).toContain("Foundations Complete · 6 of 6 lessons marked complete");
    const browseLessons = lessons.getByRole("link", { name: "Browse All Lessons" });
    expect(browseLessons.getAttribute("href")).toBe("/learn?level=FOUNDATIONS");
    expect(browseLessons.classList.contains("dashboard-section-link")).toBe(true);
    expect(practiceComplete.getByText(/choose Intermediate Practice/)).toBeDefined();
    expect(practiceComplete.getByRole("link", { name: "Browse Practice in This Level" }).getAttribute("href")).toBe("/practice?level=FOUNDATIONS");
    const next = screen.getByRole("region", { name: "What’s Next" });
    expect(Array.from(next.querySelectorAll('[data-state="done"]'), (step) => step.textContent)).toEqual([
      "1. Learn ✓ Complete", "2. Practice ✓ Complete",
    ]);
    expect(next.querySelector('[aria-current="step"]')?.textContent).toContain("Qualify");
  });

  it.each([
    ["saved-scenario", "Resumes saved draft: Saved Example"],
    ["next-scenario", "Next up: Skill 3 · Factual Verification"],
  ])("describes the actual practice destination %s without switching routes", (scenarioId, hint) => {
    renderFocus(generalistCompetencyOrder.map((code) => lessonProgress(code)),
      [practiceProgress("G1"), practiceProgress("G2")], { kind: "practice", scenarioId, level: selectedLevel });
    const next = screen.getByRole("region", { name: "What’s Next" });
    const action = within(next).getByRole("link", { name: "Continue Practice" });
    expect(action.getAttribute("href")).toBe(`/practice/${scenarioId}`);
    expect(action.nextElementSibling?.textContent).toBe(hint);
    expect(next.querySelector('[aria-current="step"]')?.textContent).toContain("Practice");
  });
});

it("shows partial segments while exposing the exact required practice total to assistive technology", () => {
  render(<SegmentBar label="Required Practice Completions" max={12} value={3} />);
  const bar = screen.getByRole("progressbar", { name: "Required Practice Completions" });
  expect(bar.getAttribute("aria-valuemin")).toBe("0");
  expect(bar.getAttribute("aria-valuemax")).toBe("12");
  expect(bar.getAttribute("aria-valuenow")).toBe("3");
  expect(Array.from(bar.querySelectorAll<HTMLSpanElement>(":scope > span > span"), (segment) => segment.style.width))
    .toEqual(["100%", "50%", "0%", "0%", "0%", "0%"]);
});
