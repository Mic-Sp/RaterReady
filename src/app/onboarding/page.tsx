import Link from "next/link";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getLearningSnapshot } from "../../server/learning/service";
import { EvaluationReference } from "../components/evaluation-reference";
import { LevelChoices } from "../components/level-choices";
import { beginSkillsCheck, skipSkillsCheck } from "../learning/actions";
import { CompletedSkillsCheck } from "../diagnostic/completed-skills-check";
import { diagnosticSuggestedLevelSchema } from "../../server/domain/diagnostic";

export const metadata: Metadata = { title: "Choose a Learning Path | RaterReady" };

/** Candidate-only welcome: a diagnostic, beginner path or previous completion can never gate level choice. */
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const profile = await getLearningSnapshot(prisma, user.id);
  const completed = profile.diagnostic?.status === "COMPLETED" ? profile.diagnostic : null;
  const { notice } = await searchParams;
  return <section className="page-card learning-page" aria-labelledby="welcome-heading">
    <p className="eyebrow">Generalist learning · your starting point</p>
    <h1 id="welcome-heading">Welcome to RaterReady!</h1>
    <p className="page-intro">New to AI? You belong here. Choose any learning level below. You can switch anytime and keep your completed lessons.</p>
    {notice === "diagnostic-skipped" && <p role="status" className="success-note">Skills check skipped. Choose any learning level below.</p>}
    {notice === "invalid-level" && <p role="status" className="form-error">Choose one of the three learning levels below.</p>}
    {!profile.onboardingCompletedAt && <section className="learning-section welcome-entry" aria-labelledby="welcome-check-in-heading">
      <h2 id="welcome-check-in-heading">Welcome &amp; Starting-Level Check-In</h2>
      <p>Three optional questions about what feels familiar: AI tools, comparing answers and everyday computer tasks. There are no wrong answers, no time limit and no required starting level.</p>
      <Link href="/welcome" className="primary-button button-link">Try the welcome check-in</Link>
      <p className="field-hint">Untimed and non-certifying. You can skip it and choose any starting level.</p>
    </section>}
    <section className="learning-section" aria-labelledby="optional-check-heading">
      <h2 id="optional-check-heading">Optional Skills Check</h2>
      {completed ? <CompletedSkillsCheck suggestedLevel={completed.suggestedLevel} /> : <>
        <p>Untimed, non-certifying and skippable at any point. Selected-response tasks provide advisory feedback across all six Generalist skills.</p>
        <form action={beginSkillsCheck}><button type="submit" className="secondary-button">{profile.diagnostic?.status === "IN_PROGRESS" ? "Resume Optional Skills Check" : "Start Optional Skills Check"}</button></form>
        <form action={skipSkillsCheck}><button type="submit" className="text-button">Skip the diagnostic</button></form>
      </>}
    </section>
    <section className="learning-section" aria-labelledby="direct-path-heading"><h2 id="direct-path-heading" tabIndex={-1}>Or Choose a Learning Level</h2>
      <p>All levels are open. No diagnostic or introductory lesson is required.</p>
      <LevelChoices selected={profile.onboardingCompletedAt ? profile.selectedLevel : undefined}
        suggested={completed && diagnosticSuggestedLevelSchema.parse(completed.suggestedLevel)} />
    </section>
    <EvaluationReference />
    {profile.onboardingCompletedAt && <Link prefetch={false} href="/dashboard" className="inline-link">Return to Dashboard</Link>}
  </section>;
}
