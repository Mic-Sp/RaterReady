import type { Competency, LearningLevel } from "@prisma/client";
import type { LevelContinuation } from "../../lib/learning-progression";
import type { CapstoneReadinessKind } from "../../server/domain/capstone-timer";

export const journey = ["Learn", "Practice", "Qualify", "Opportunities"] as const;
type NextStep =
  | { stage: (typeof journey)[number]; label: string; href: string; description: string }
  | { stage: "Learn"; description: string; continuation: Extract<LevelContinuation, { kind: "advance" }> };

/** Recommend a next action from saved progress. Suggestions do not grant exam or opportunity access. */
export function getDashboardNextStep({ level, nextLesson, continuation, hasReadLesson, exam, retake, examPassed, opportunitiesUnlocked }: {
  level: LearningLevel;
  nextLesson?: { competency: Competency; number: number; title: string };
  continuation: LevelContinuation;
  hasReadLesson: boolean;
  exam?: CapstoneReadinessKind;
  retake?: boolean;
  examPassed: boolean;
  opportunitiesUnlocked: boolean;
}): NextStep {
  if (opportunitiesUnlocked) {
    return { stage: "Opportunities", label: "Explore Opportunities", href: "/opportunities", description: "Your exam result and active credential unlock the curated opportunity queue." };
  }
  const passedAction = { label: "Review Your Exam Result", description: "You passed. An active credential opens the opportunity queue." };
  const examActions: Partial<Record<CapstoneReadinessKind, { label: string; description: string }>> = {
    ACTIVE: { label: "Resume Exam", description: "Your timed exam is in progress." },
    AWAITING_REVIEW: { label: "Check Exam Status", description: "Your exam is submitted and waiting for review." },
    ALREADY_PASSED: passedAction,
  };
  const examAction = exam ? examActions[exam] : undefined;
  if (examAction || examPassed) {
    return { stage: "Qualify", href: "/capstone", ...(examAction ?? passedAction) };
  }
  if (retake) {
    if (exam === "REMEDIATION") return { stage: "Practice", label: "Practice for Your Retake", href: "/practice",
      description: "Complete a Generalist practice scenario after your first attempt is reviewed." };
    return { stage: "Qualify", label: "View Retake Readiness", href: "/capstone",
      description: "Check your retake status and finalized exam feedback." };
  }
  if (nextLesson) {
    return {
      stage: "Learn", label: `${hasReadLesson ? "Resume" : "Start"} Lesson ${nextLesson.number}`,
      href: `/learn/${nextLesson.competency}?level=${level}`, description: nextLesson.title,
    };
  }
  switch (continuation.kind) {
    case "practice":
      return { stage: "Practice", label: "Continue Practice", href: `/practice/${continuation.scenarioId}`,
        description: "Try your next unpracticed scenario at your current level." };
    case "advance":
      return { stage: "Learn", continuation, description: "You completed this level’s lessons and practice. Your next level is ready." };
    case "exam":
      return { stage: "Qualify", label: "Check Exam Readiness", href: "/capstone",
        description: "You completed Advanced lessons and practice. Review the requirements for the timed exam." };
    case "lesson":
      return { stage: "Learn", label: "Continue Lessons", href: `/learn/${continuation.competency}?level=${continuation.level}`,
        description: "Continue the unfinished lessons at your current level." };
    case "unavailable":
      return { stage: "Practice", label: "Browse Practice", href: `/practice?level=${level}`,
        description: "Check the practice catalog for available scenarios at your current level." };
  }
}
