import { IconHeading } from "../components/icon-badge";
import { trackSubtitles } from "../components/track-subtitles";
import { SyntheticDisclosure } from "../components/demo-badge";
import Link from "next/link";
import type { Metadata } from "next";
import { requirePageRole } from "../../server/auth/page-access";
import { TechnicalPreviewNotice } from "../components/technical-preview-notice";
import { prisma } from "../../lib/prisma";
import { listPracticeScenarios } from "../../server/practice/workspace";
import { orderTechnicalExercises } from "../../lib/technical-preview-content";
import { TechnicalCatalog } from "./technical-catalog";
import { TechnicalReference } from "./technical-reference";

export const metadata: Metadata = { title: "Technical Preview | RaterReady" };

/** Candidate-only catalog fixes the track on the server and selects public metadata, never keys or capstone banks. */
export default async function TechnicalPreviewPage() {
  await requirePageRole("CANDIDATE");
  const scenarios = await listPracticeScenarios(prisma, {}, "TECHNICAL_PREVIEW");
  const catalog = orderTechnicalExercises(scenarios);
  return <article className="page-card learning-page" aria-labelledby="technical-heading"><p className="eyebrow"><SyntheticDisclosure /> · optional · untimed</p><IconHeading id="technical-heading" icon="code">Technical Preview</IconHeading>
    <p className="track-subtitle">{trackSubtitles.technical}</p>
    <p className="page-intro">Start with any JavaScript exercise. You can save a draft and retry as often as you like.</p>
    <TechnicalPreviewNotice />
    {catalog.length ? <TechnicalCatalog catalog={catalog} /> : <p role="status">No Technical Preview exercises are available yet. Check back later.</p>}
    <TechnicalReference /><Link href="/dashboard" className="inline-link">Return to Dashboard</Link></article>;
}
