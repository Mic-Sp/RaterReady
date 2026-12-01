import { DemoBadge } from "../components/demo-badge";
import Link from "next/link";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { TechnicalPreviewNotice } from "../components/technical-preview-notice";
import { prisma } from "../../lib/prisma";
import { listPracticeScenarios } from "../../server/practice/workspace";
import { learningLevels } from "../../lib/learning-content";
import { LearningCard } from "../components/learning-card";
import { catalogHeading } from "../../lib/catalog-presentation";
import { technicalPreviewCompetencies } from "../../lib/technical-preview-content";
import { TechnicalReference } from "./technical-reference";

export const metadata: Metadata = { title: "Technical Preview | RaterReady" };

/** Candidate-only catalog fixes the track on the server and selects public metadata, never keys or capstone banks. */
export default async function TechnicalPreviewPage() {
  await requirePageRole("CANDIDATE");
  const scenarios = await listPracticeScenarios(prisma, {}, "TECHNICAL_PREVIEW");
  const catalog = technicalPreviewCompetencies.flatMap((competency) => {
    const scenario = scenarios.find((item) => item.family.code === competency.familyCode);
    return scenario ? [{ scenario, competency }] : [];
  });
  return <article className="page-card learning-page" aria-labelledby="technical-heading"><p className="eyebrow"><DemoBadge /> · optional · untimed</p><h1 id="technical-heading">Technical Preview</h1>
    <p className="page-intro">Build technical evaluation skills across T1–T5 with original JavaScript exercises. Work through the sequence or start with any exercise. You can save a draft and retry as often as you like.</p>
    <TechnicalPreviewNotice />
    {!catalog.length && <p role="status">No Technical Preview exercises are published yet. Return after the synthetic seed has been installed.</p>}
    <ul className="practice-catalog learning-card-grid" role="list">{catalog.map(({ scenario, competency }) => <li key={scenario.id}>
      <LearningCard headingId={`technical-scenario-${scenario.id}`} title={catalogHeading(scenario.title)} href={`/technical-preview/${scenario.id}`}
        metadata={<><DemoBadge /><span className="competency-tag">{competency.code} · {learningLevels.find((level) => level.code === scenario.difficulty)!.title}</span></>}
        summary={<p>{competency.summary}</p>}
        detail={`Scenario version ${scenario.version} · Non-credentialing`} />
    </li>)}</ul>
    <TechnicalReference /><Link href="/dashboard" className="inline-link">Return to dashboard</Link></article>;
}
