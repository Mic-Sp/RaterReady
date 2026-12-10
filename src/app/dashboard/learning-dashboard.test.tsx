// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { Competency, LearningLevel } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { curriculumLessons } from "../../../prisma/curriculum-lessons";
import { generalistCompetencyOrder } from "../../lib/generalist-competencies";
import { LearningDashboard } from "./learning-dashboard";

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

function renderFocus(moduleProgress: ReturnType<typeof lessonProgress>[], practice: ReturnType<typeof practiceProgress>[]) {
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
    continuation={{ kind: "unavailable", level: selectedLevel }}
    activeDraft={{ scenarioId: "saved-scenario", scenario: { title: "Saved Example" } }}
  />);
  const lessons = within(screen.getByRole("region", { name: "Learning Curriculum" }));
  const skills = within(screen.getByRole("region", { name: "Generalist Practice Progress" }));
  expect(lessons.getByRole("link", { name: "Browse All Lessons in Foundations" }).getAttribute("href")).toBe("/learn?level=FOUNDATIONS");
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
    expect(lessons.getByRole("progressbar").getAttribute("value")).toBe("0");
    expect(skills.getByRole("progressbar").getAttribute("value")).toBe("0");
    expect(lessons.getByText("Up Next")).toBeDefined();
    expect(skills.getByText("Up Next")).toBeDefined();
    expect(lessons.getByRole("link", { name: "Read Lesson 1" }).getAttribute("href")).toBe("/learn/G1?level=FOUNDATIONS");
    expect(skills.getByRole("link", { name: "Practice Skill 1" }).getAttribute("href")).toBe("/practice?competency=G1&level=FOUNDATIONS");
    expect(screen.getByText("In Progress", { exact: true })).toBeDefined();
    expect(screen.getByText("Opportunities Unlock After You Pass the Exam", { exact: true })).toBeDefined();
  });

  it("shows the latest practice, highest completed lesson, and first unfinished activities", () => {
    const { lessons, skills } = renderFocus(
      [lessonProgress("G1", selectedLevel, latestAt), lessonProgress("G5")],
      [practiceProgress("G2", selectedLevel, latestAt), practiceProgress("G5"), practiceProgress("G1", selectedLevel, latestAt)],
    );
    expect(lessons.getAllByRole("article")).toHaveLength(2);
    expect(skills.getAllByRole("article")).toHaveLength(2);
    expect(lessons.getByRole("progressbar").getAttribute("value")).toBe("2");
    expect(skills.getByRole("progressbar").getAttribute("value")).toBe("3");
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
    expect(read.classList.contains("primary-button")).toBe(true);
    expect(practice.classList.contains("primary-button")).toBe(true);
  });

  it("replaces each Up Next card with completion guidance when the selected level is complete", () => {
    const { lessons, skills } = renderFocus(generalistCompetencyOrder.map((code) => lessonProgress(code)),
      generalistCompetencyOrder.map((code) => practiceProgress(code)));
    const lessonComplete = within(lessons.getByRole("article", { name: "Level Curriculum Complete" }));
    const practiceComplete = within(skills.getByRole("article", { name: "All 6 Skills Practiced" }));
    expect(lessons.getAllByRole("article")).toHaveLength(2);
    expect(skills.getAllByRole("article")).toHaveLength(2);
    expect(lessons.getByRole("progressbar").getAttribute("value")).toBe("6");
    expect(skills.getByRole("progressbar").getAttribute("value")).toBe("6");
    expect(lessons.queryByText("Up Next")).toBeNull();
    expect(skills.queryByText("Up Next")).toBeNull();
    expect(lessons.getByRole("link", { name: "Review Lesson 6" })).toBeDefined();
    expect(skills.getByRole("link", { name: "Revisit Skill 6" })).toBeDefined();
    expect(lessonComplete.getByText("All 6 lessons in Foundations are complete.")).toBeDefined();
    const browseLessons = lessonComplete.getByRole("link", { name: "Browse All Lessons" });
    expect(browseLessons.getAttribute("href")).toBe("/learn?level=FOUNDATIONS");
    expect(browseLessons.classList.contains("primary-button")).toBe(true);
    expect(practiceComplete.getByText(/choose Intermediate Practice/)).toBeDefined();
    expect(practiceComplete.getByRole("link", { name: "Browse Practice in This Level" }).getAttribute("href")).toBe("/practice?level=FOUNDATIONS");
  });
});
