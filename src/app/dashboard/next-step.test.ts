import { describe, expect, it } from "vitest";
import { getDashboardNextStep } from "./next-step";

const beginner = {
  level: "FOUNDATIONS",
  nextLesson: { competency: "G1", number: 1, title: "Understand the task" },
  continuation: { kind: "practice", scenarioId: "scenario-2", level: "FOUNDATIONS" },
  hasReadLesson: false,
  examPassed: false,
  opportunitiesUnlocked: false,
} as const;

describe("dashboard next action", () => {
  it("points to the first unread lesson, using the number in the selected level", () => {
    expect(getDashboardNextStep(beginner)).toMatchObject({ stage: "Learn", label: "Start Lesson 1", href: "/learn/G1?level=FOUNDATIONS" });
    expect(getDashboardNextStep({
      ...beginner, level: "ADVANCED", hasReadLesson: true,
      nextLesson: { competency: "G3", number: 3, title: "Check the evidence" },
    })).toMatchObject({ stage: "Learn", label: "Resume Lesson 3", href: "/learn/G3?level=ADVANCED" });
  });

  it("routes directly to practice or the next level even when early exam access is available", () => {
    expect(getDashboardNextStep({ ...beginner, exam: "READY", nextLesson: undefined })).toMatchObject({
      stage: "Practice", label: "Continue Practice", href: "/practice/scenario-2",
    });
    const continuation = { kind: "advance", level: "FOUNDATIONS", nextLevel: "INTERMEDIATE" } as const;
    expect(getDashboardNextStep({ ...beginner, exam: "READY", nextLesson: undefined, continuation })).toMatchObject({ stage: "Learn", continuation });
    expect(getDashboardNextStep({ ...beginner, level: "ADVANCED", nextLesson: undefined, continuation: { kind: "exam" } })).toMatchObject({
      stage: "Qualify", href: "/capstone",
    });
  });

  it("prioritizes post-review practice and the unlocked retake over unfinished lessons", () => {
    expect(getDashboardNextStep({ ...beginner, exam: "REMEDIATION", retake: true })).toMatchObject({
      stage: "Practice", label: "Practice for Your Retake", href: "/practice",
    });
    expect(getDashboardNextStep({ ...beginner, exam: "READY", retake: true })).toMatchObject({
      stage: "Qualify", label: "View Retake Readiness", href: "/capstone",
    });
  });

  it("uses actual exam and credential access states before suggesting earlier activities", () => {
    expect(getDashboardNextStep({ ...beginner, exam: "ACTIVE" })).toMatchObject({ label: "Resume Exam" });
    expect(getDashboardNextStep({ ...beginner, exam: "AWAITING_REVIEW" })).toMatchObject({ label: "Check Exam Status" });
    expect(getDashboardNextStep({ ...beginner, examPassed: true })).toMatchObject({ href: "/capstone" });
    expect(getDashboardNextStep({ ...beginner, examPassed: true, opportunitiesUnlocked: true })).toMatchObject({
      stage: "Opportunities", href: "/opportunities",
    });
  });
});
