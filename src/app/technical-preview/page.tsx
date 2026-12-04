import { IconHeading, CompetencyTag } from "../components/icon-badge";
import { trackSubtitles } from "../components/track-subtitles";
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
  return <article className="page-card learning-page" aria-labelledby="technical-heading"><p className="eyebrow"><DemoBadge /> · optional · untimed</p><IconHeading id="technical-heading" icon="code">Technical Preview</IconHeading>
    <p className="track-subtitle">T1–T5 · {trackSubtitles.technical}</p>
    <p className="page-intro">Start with any JavaScript exercise. You can save a draft and retry as often as you like.</p>
    <TechnicalPreviewNotice />
    {!catalog.length && <p role="status">No Technical Preview exercises are available yet. Check back later.</p>}
    <ul className="practice-catalog learning-card-grid" role="list">{catalog.map(({ scenario, competency }) => <li key={scenario.id}>
      <LearningCard headingId={`technical-scenario-${scenario.id}`} title={catalogHeading(scenario.title)} href={`/technical-preview/${scenario.id}`}
        metadata={<><DemoBadge /><CompetencyTag codes={[competency.code]}>{competency.code} · {learningLevels.find((level) => level.code === scenario.difficulty)!.title}</CompetencyTag></>}
        summary={<p>{competency.summary}</p>} />
    </li>)}</ul>
    <TechnicalReference /><Link href="/dashboard" className="inline-link">Return to dashboard</Link></article>;
}
