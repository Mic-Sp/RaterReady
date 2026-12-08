import { DemoBadge } from "../components/demo-badge";
import Link from "next/link";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getLearningSnapshot } from "../../server/learning/service";
import { diagnosticAnswersSchema, diagnosticFeedbackSchema, diagnosticVersion } from "../../server/domain/diagnostic";
import { beginSkillsCheck, skipSkillsCheck } from "../learning/actions";
import { DiagnosticForm } from "./diagnostic-form";
import { LevelChoices } from "../components/level-choices";
import { EvaluationReference } from "../components/evaluation-reference";
import { AdvisoryScorecard } from "./advisory-scorecard";

export const metadata: Metadata = { title: "Optional skills check | RaterReady" };

/** Candidate-only diagnostic: untimed selections, no prose grading, credentials or assessment attempts. */
export default async function DiagnosticPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const profile = await getLearningSnapshot(prisma, user.id);
  const session = profile.diagnostic;
  const { notice } = await searchParams;
  const completed = session?.status === "COMPLETED";
  const hasOlderDraft = !!session && !completed && session.version !== diagnosticVersion;
  const answers = diagnosticAnswersSchema.parse(hasOlderDraft ? {} : session?.answersJson ?? {});
  const feedback = completed ? diagnosticFeedbackSchema.parse(session.feedbackJson) : null;
  return <section className="page-card learning-page" aria-labelledby="diagnostic-heading">
    <p className="eyebrow"><DemoBadge /> · Generalist learning</p><h1 id="diagnostic-heading">Optional skills check</h1>
    <p className="page-intro">Untimed and non-certifying. This is a small learning sample, not a pass/fail test. It never grants a credential or changes the 85% finalized Generalist Qualification Exam standard.</p>
    <p>Use only the fictional task information; no personal disclosures are requested.</p>
    {!completed && <form action={skipSkillsCheck}><button type="submit" className="secondary-button">Skip the diagnostic</button><p className="field-hint">You can skip before answering anything, without explanation or penalty.</p></form>}
    {notice === "saved" && <p role="status" className="success-note">Your selections are saved. You can leave and resume later.</p>}
    {notice === "not-saved" && <p role="status" className="form-error">Selections were not saved. Reload to get the latest check and choose at least one response for feedback, or skip at any time.</p>}
    {notice === "updated" && <p role="status" className="success-note">The questions have changed. This check starts with a fresh set of selections.</p>}
    {hasOlderDraft && <p>The questions have changed. Start the updated check to answer the new questions.</p>}
    {!session || session.status === "SKIPPED" || hasOlderDraft ? <form action={beginSkillsCheck}><button className="primary-button" type="submit">Start optional skills check</button></form>
      : <DiagnosticForm key={`${user.id}:${session.version}`} userId={user.id} version={session.version} initialRevision={session.revision} initialAnswers={answers} completed={completed} />}
    {feedback && <><AdvisoryScorecard feedback={feedback} />
      <section className="learning-section" aria-labelledby="choose-level-heading">
        <h2 id="choose-level-heading" tabIndex={-1}>Choose your learning level</h2>
        <p>All three levels are open. Choose the suggestion or another starting point that feels right for you.</p>
        <LevelChoices suggested={feedback.suggestedLevel} selected={profile.onboardingCompletedAt ? profile.selectedLevel : undefined} />
      </section>
    </>}
    {!completed && session?.status === "IN_PROGRESS" && <form action={skipSkillsCheck}><button type="submit" className="text-button">Skip the diagnostic without submitting</button></form>}
    <EvaluationReference />
    <Link href="/onboarding" className="inline-link">Choose any level without finishing this check</Link>
    {profile.onboardingCompletedAt && <Link href="/dashboard" className="inline-link">Return to dashboard</Link>}
  </section>;
}
