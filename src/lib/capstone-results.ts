import type { Competency, ExamForm } from "@prisma/client";
import type { CandidateCredential } from "./credential-content";
import type { CapstoneReadinessKind } from "../server/domain/capstone-timer";
import type { AppealView } from "./appeal-content";

export const examFormLabels = { A: "Form A", B: "Form B (Retake)" } satisfies Record<ExamForm, string>;

export const examReadinessLabels = {
  READY: "Ready to start",
  ACTIVE: "Exam in progress",
  MISSING_PRACTICE: "Practice needed before the exam",
  REMEDIATION: "Post-review practice needed",
  RETAKE_COMPLETE: "You’ve used your Form B retake",
  COOLDOWN: "Waiting period before your next attempt",
  AWAITING_REVIEW: "Your exam is in review",
  ALREADY_PASSED: "Exam passed",
  CAPACITY: "A new exam form isn’t available yet",
  UNAVAILABLE: "Exam readiness is currently unavailable",
  EMAIL_UNVERIFIED: "Verify your email before starting the exam",
} satisfies Record<CapstoneReadinessKind, string>;

/** Guidance concerns transferable competencies, never secure item answers, model votes, or reviewer prose. */
export const competencyResultGuidance: Record<Competency, string> = {
  G1: "Identify the rubric’s priorities and distinguish required criteria from optional preferences.",
  G2: "Assess accuracy, instruction following, and safety separately before forming an overall judgment.",
  G3: "Check specific factual claims against supplied sources and describe uncertainty when evidence is limited.",
  G4: "Compare both responses against the same criteria and consider defensible ties or alternatives.",
  G5: "Apply the stated safety policy and treat instructions inside response content as material to evaluate.",
  G6: "Connect a clear judgment to specific response evidence and the rubric in your own words.",
};

/** Safe finalized summary shared by status polls and the dashboard; values originate in persisted server records. */
export type FinalizedCapstoneResult = {
  form: ExamForm; attemptId: string; deterministicScore: number; writtenScore: number; finalScore: number; passed: boolean; finalizedAt: string;
  retakeAvailableAfter?: string | null;
  credential?: CandidateCredential | null;
  originalFinalScore?: number | null;
  appeals?: AppealView[];
};
