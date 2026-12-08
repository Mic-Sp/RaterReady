import { ResearchDrawer } from "../components/research-drawer";
import Link from "next/link";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { EvaluationReference } from "../components/evaluation-reference";
import { WorkspaceSetup } from "./workspace-setup";
import { verifyClaimsLabel } from "../../lib/assessment-presentation";

export const metadata: Metadata = { title: "Optional Workflow Skills Lab | RaterReady" };

/** Candidate-only workspace guide with no scoring or readiness writes. */
export default async function WorkflowLabPage() {
  const user = await requirePageRole("CANDIDATE");
  const profile = await prisma.candidateProfile.findUniqueOrThrow({
    where: { userId: user.id }, select: { workflowLabProgress: true },
  });
  return (
    <article className="page-card learning-page workflow-lab" aria-labelledby="workflow-heading">
      <header>
        <h1 id="workflow-heading">Workflow Skills Lab</h1>
        <p className="page-intro">
          Optional five-minute setup guide to get your windows, tabs, and notes ready for practice. It’s never graded.
        </p>
      </header>
      <aside className="demo-notice workflow-rules" aria-labelledby="workflow-rules-heading">
        <h2 id="workflow-rules-heading">Follow the assessment’s own rules</h2>
        <p>A third-party assessment or employer may restrict browsing, notes, windows or tools. RaterReady does not authorize tools on someone else’s assessment.</p>
      </aside>
      <aside className="exam-tools-note" aria-labelledby="workflow-exam-tools-heading">
        <h2 id="workflow-exam-tools-heading">Production setup and the timed exam</h2>
        <p>In production evaluation, multiple tabs, split-screen windows and an external notes app can help you keep your place when the platform permits them. RaterReady’s timed Qualification Exam keeps research and notes in one tab. Search for primary sources in <strong>{verifyClaimsLabel}</strong>, read available excerpts with <strong>Preview source</strong>, and take notes in the built-in <strong>Research scratchpad</strong>. Scratchpad notes stay in page memory and clear on reload.</p>
      </aside>
      <ResearchDrawer />
      <WorkspaceSetup userId={user.id} savedProgress={profile.workflowLabProgress} />
      <EvaluationReference
        summary="Reference: The Seven-Step Evaluation Method (taught in the lessons)"
        intro={<Link href="/learn" className="inline-link">Open the Generalist lessons</Link>}
      />
    </article>
  );
}
