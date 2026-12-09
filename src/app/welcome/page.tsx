import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getLearningSnapshot } from "../../server/learning/service";
import { DemoBadge } from "../components/demo-badge";
import { EvaluationReference } from "../components/evaluation-reference";
import { WelcomeCheckIn } from "./check-in";
import { beginSkillsCheck } from "../learning/actions";
import { CompletedSkillsCheck } from "../diagnostic/completed-skills-check";
import { WorkflowLabStatus } from "../components/workflow-lab-promotion";

export const metadata: Metadata = { title: "Welcome & Starting-level Check-in | RaterReady" };

/** Offer the optional check-in until the learner saves their first level. */
export default async function WelcomePage() {
  const user = await requirePageRole("CANDIDATE");
  const profile = await getLearningSnapshot(prisma, user.id);
  if (profile.onboardingCompletedAt) redirect("/dashboard");
  return <section className="page-card learning-page welcome-page" aria-labelledby="welcome-heading">
    <p className="eyebrow">{user.isSyntheticFixture ? <DemoBadge /> : <span className="role-badge">Closed Alpha</span>} · Your starting point</p>
    <h1 id="welcome-heading">Welcome to RaterReady!</h1>
    <p className="page-intro">It’s completely okay if some of these terms are new to you. There are no wrong answers here. We’re getting a quick sense of your starting point so we can suggest a comfortable place to begin.</p>
    <p>This friendly check-in asks what feels familiar. You can skip it at any point and choose any level.</p>
    <WelcomeCheckIn userId={user.id} savedProgress={profile.workflowLabProgress} />
    <section className="learning-section" aria-labelledby="welcome-skills-heading">
      <h2 id="welcome-skills-heading">Optional Skills Check</h2>
      {profile.diagnostic?.status === "COMPLETED" ? <CompletedSkillsCheck suggestedLevel={profile.diagnostic.suggestedLevel} /> : <>
        <p>This separate set of practice questions is untimed, skippable and non-certifying.</p>
        <form action={beginSkillsCheck}><button type="submit" className="secondary-button">{profile.diagnostic?.status === "IN_PROGRESS" ? "Resume Optional Skills Check" : "Start Optional Skills Check"}</button></form>
      </>}
      <div className="workflow-lab-entry-title">
        <Link href="/workflow-lab" className="inline-link">Explore the optional Workflow Skills Lab</Link>
        <WorkflowLabStatus userId={user.id} recommended={profile.workflowLabRecommended} savedProgress={profile.workflowLabProgress} />
      </div>
    </section>
    {/* These visible disclosures apply to both the check-in and its recommendation; neither can confer assessment status. */}
    <aside className="learning-section" aria-label="Non-certifying welcome check-in">
      <h2>A Starting Suggestion, Always Your Choice</h2>
      <p>This optional, untimed check-in never grants a credential or a pass/fail result. It does not establish exam readiness or waive the 85% passing standard for a finalized Generalist Qualification Exam after owner review.</p>
      <p>When you ask for a suggestion, this browser remembers whether we recommended Basic Prompting Lab. When you choose a level, we save your choice and whether we recommended the Workflow Skills Lab. Your check-in answers stay on this page and clear when you reload. Your completed lessons stay saved.</p>
    </aside>
    <EvaluationReference />
  </section>;
}
