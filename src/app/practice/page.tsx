import { headingTitle } from "../../lib/heading-title";
import { skillLabel } from "../../lib/skill-labels";
import { catalogHeading } from "../../lib/catalog-presentation";
import { CompetencyTag, IconHeading } from "../components/icon-badge";
import { trackSubtitles } from "../components/track-subtitles";
import { DemoBadge } from "../components/demo-badge";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getPracticeShowcase, listPracticeCatalogActivity, listPracticeScenarios } from "../../server/practice/workspace";
import { competencySchema, learningLevelSchema } from "../../server/learning/service";
import { getLevelContinuation } from "../../server/learning/progression";
import { EvaluationReference } from "../components/evaluation-reference";
import { buildPracticeCatalog, practiceDifficulties } from "./catalog-guidance";
import { PracticeCatalog } from "./practice-catalog";

export const metadata: Metadata = { title: "Generalist Practice Scenarios | RaterReady" };

/** Candidate-only catalog. Send only published synthetic Generalist card metadata and owned participation labels to the browser. */
export default async function PracticeBrowserPage({ searchParams }: { searchParams: Promise<{ competency?: string; level?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const { competency, level } = await searchParams;
  if ((competency && !competencySchema.safeParse(competency).success) || (level && level !== "ALL" && !learningLevelSchema.safeParse(level).success)) notFound();
  const [scenarios, profile, showcase] = await Promise.all([
    listPracticeScenarios(prisma),
    prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, select: { selectedLevel: true } }),
    getPracticeShowcase(prisma),
  ]);
  const activity = await listPracticeCatalogActivity(prisma, user.id, scenarios);
  const cards = buildPracticeCatalog(scenarios, activity);
  const levelCards = cards.filter((card) => card.difficulty === profile.selectedLevel);
  const continuation = levelCards.length && levelCards.every((card) => card.status !== "New")
    ? await getLevelContinuation(prisma, user.id, profile.selectedLevel)
    : undefined;

  return <section className="learner-page learning-page generalist-catalog" aria-labelledby="practice-list-heading">
    <header className="learner-page-header" data-tour="practice-overview">
      <p className="eyebrow"><DemoBadge /></p>
      <IconHeading id="practice-list-heading" icon="practice">Generalist Practice Scenarios</IconHeading>
      <p className="track-subtitle">{trackSubtitles.calibration}</p>
      <p className="page-intro">Choose a scenario and try it as often as you like. Exam scenarios are separate and open only when you start the Generalist Qualification Exam.</p>
    </header>
    {showcase && <section className="learner-section-card practice-showcase" aria-labelledby="practice-showcase-heading">
      <p className="practice-showcase-badge">Showcase Demo</p>
      <IconHeading as="h2" id="practice-showcase-heading" icon="evidence" corner>{headingTitle(catalogHeading(showcase.title))}</IconHeading>
      <CompetencyTag codes={showcase.competencies}>{showcase.competencies.map(skillLabel).join(" · ")} · {practiceDifficulties[showcase.difficulty]}</CompetencyTag>
      <p>Compare two answers against White House records, then see your rubric scores and rationale coaching. This optional demo sits outside the 18 core scenarios.</p>
      <Link href={`/practice/${showcase.id}`} className="primary-button button-link">Launch Showcase</Link>
    </section>}
    <PracticeCatalog cards={cards} activeLevel={profile.selectedLevel} continuation={continuation} />
    <p className="learning-independence-note">Practice is untimed.</p>
    <EvaluationReference tourAnchor="practice-method" />
    <Link prefetch={false} href="/dashboard" className="inline-link">Return to Dashboard</Link>
  </section>;
}
