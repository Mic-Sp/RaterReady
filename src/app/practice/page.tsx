import { IconHeading } from "../components/icon-badge";
import { trackSubtitles } from "../components/track-subtitles";
import { SyntheticDisclosure } from "../components/demo-badge";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getPracticeShowcase, listPracticeCatalogActivity, listPracticeScenarios } from "../../server/practice/workspace";
import { competencySchema, learningLevelSchema } from "../../server/learning/service";
import { getLevelContinuation } from "../../server/learning/progression";
import { EvaluationReference } from "../components/evaluation-reference";
import { buildPracticeCatalog } from "./catalog-guidance";
import { PracticeCatalog } from "./practice-catalog";

export const metadata: Metadata = { title: "Generalist Practice Scenarios | RaterReady" };

/** Candidate-only catalog. Send only published synthetic Generalist card metadata and owned participation labels to the browser. */
export default async function PracticeBrowserPage({ searchParams }: { searchParams: Promise<{ competency?: string; level?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const { competency, level } = await searchParams;
  if ((competency && !competencySchema.safeParse(competency).success) || (level && level !== "ALL" && !learningLevelSchema.safeParse(level).success)) notFound();
  const [scenarios, profile, showcase] = await Promise.all([
    listPracticeScenarios(prisma, { includeOptional: true }),
    prisma.candidateProfile.findUniqueOrThrow({ where: { userId: user.id }, select: { selectedLevel: true } }),
    getPracticeShowcase(prisma),
  ]);
  const activity = await listPracticeCatalogActivity(prisma, user.id, scenarios);
  const cards = buildPracticeCatalog(scenarios, activity);
  const levelCards = cards.filter((card) => !card.optional && card.difficulty === profile.selectedLevel);
  const continuation = levelCards.length && levelCards.every((card) => card.status !== "New")
    ? await getLevelContinuation(prisma, user.id, profile.selectedLevel)
    : undefined;

  return <section className="learner-page learning-page generalist-catalog" aria-labelledby="practice-list-heading">
    <header className="learner-page-header" data-tour="practice-overview">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SyntheticDisclosure />
        {showcase && <Link href={`/practice/${showcase.id}`} className="account-action max-w-full text-center">
          Launch Showcase Demo
        </Link>}
      </div>
      <IconHeading id="practice-list-heading" icon="practice">Generalist Practice Scenarios</IconHeading>
      <p className="track-subtitle">{trackSubtitles.calibration}</p>
      <p className="page-intro">Choose a scenario and try it as often as you like. Exam scenarios are separate and open only when you start the Generalist Qualification Exam.</p>
    </header>
    <PracticeCatalog cards={cards} activeLevel={profile.selectedLevel} continuation={continuation} />
    <p className="learning-independence-note">Practice is untimed.</p>
    <EvaluationReference tourAnchor="practice-method" />
    <Link prefetch={false} href="/dashboard" className="inline-link">Return to Dashboard</Link>
  </section>;
}
