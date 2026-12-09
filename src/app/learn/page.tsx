import { headingTitle } from "../../lib/heading-title";
import { IconBadge, IconHeading } from "../components/icon-badge";
import { promptingLabEntry } from "../../data/basicPromptingLab";
import { PromptingLabRecommendation } from "@/components/labs/PromptingLabRecommendation";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "../../lib/prisma";
import { learningLevels } from "../../lib/learning-content";
import { requirePageRole } from "../../server/auth/page-access";
import { getCurriculumLessons, getLearningSnapshot, learningLevelSchema } from "../../server/learning/service";
import { LearningCard } from "../components/learning-card";
import { EvaluationReference } from "../components/evaluation-reference";
import { ReadingStatus, learningIndependenceNote } from "../components/reading-status";
import { FoundationsNudge } from "../components/foundations-nudge";
import { WorkflowLabNotice } from "../components/workflow-lab-promotion";
import { getFoundationsRecommendation } from "../../server/learning/foundations-nudge";

export const metadata: Metadata = { title: "Browse Curriculum | RaterReady" };

/** Guarded curriculum catalog; browsing any level leaves selected placement and all completions untouched. */
export default async function CurriculumPage({ searchParams }: { searchParams: Promise<{ level?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  const profile = await getLearningSnapshot(prisma, user.id);
  const { level: requestedLevel } = await searchParams;
  const level = learningLevelSchema.safeParse(requestedLevel ?? profile.selectedLevel);
  if (!level.success) notFound();
  const lessons = level.data === profile.selectedLevel ? profile.curriculum : await getCurriculumLessons(prisma, level.data);
  const title = learningLevels.find((item) => item.code === level.data)!.title;
  const completed = new Set(profile.moduleProgress.filter((entry) => entry.level === level.data).map((entry) => entry.competency));
  const recommendation = !requestedLevel || level.data === "INTERMEDIATE"
    ? await getFoundationsRecommendation(prisma, user.id).catch(() => undefined)
    : undefined;
  return <section className="page-card learning-page learn-catalog" aria-labelledby="curriculum-title">
    <p className="eyebrow">RaterReady curriculum</p><IconHeading id="curriculum-title" icon="book">{title} Lessons</IconHeading>
    <p className="page-intro">Read in order or open any lesson. Browsing another level keeps your selected level unchanged.</p>
    <WorkflowLabNotice userId={user.id} recommended={profile.workflowLabRecommended} savedProgress={profile.workflowLabProgress} placement="learn" />
    <aside className="workflow-lab-notice" aria-labelledby="prompting-lab-link">
      <IconBadge icon="response" />
      <div>
        <p className="workflow-lab-entry-title"><strong><Link id="prompting-lab-link" href={promptingLabEntry.href} className="inline-link" aria-describedby="prompting-lab-description">
          {promptingLabEntry.title}<span aria-hidden="true"> →</span>
        </Link></strong><PromptingLabRecommendation userId={user.id} /></p>
        <p id="prompting-lab-description">{promptingLabEntry.description}</p>
      </div>
    </aside>
    <nav aria-label="Curriculum levels"><ul className="curriculum-levels" role="list">{learningLevels.map((item) => <li key={item.code}><Link href={`/learn?level=${item.code}`} aria-current={level.data === item.code ? "page" : undefined}>{item.title}</Link></li>)}</ul></nav>
    {recommendation && <FoundationsNudge userId={user.id} recommendation={recommendation} />}
    <ol className="curriculum-list learning-card-grid" role="list">{lessons.map((lesson, index) => <li key={lesson.competency}>
      <LearningCard headingId={`lesson-${lesson.competency}`} title={headingTitle(lesson.title)} href={`/learn/${lesson.competency}?level=${level.data}`} action={`Read lesson ${index + 1}`}
        metadata={<><span>Lesson {index + 1}</span><ReadingStatus complete={completed.has(lesson.competency)} />
          {index === 0 && completed.size === 0 && <span className="competency-tag">Start here</span>}</>}
        summary={<p>{lesson.summary}</p>} />
    </li>)}</ol>
    <p className="learning-independence-note">{learningIndependenceNote}</p>
    <EvaluationReference /><Link href="/dashboard" className="inline-link">Return to Dashboard</Link>
  </section>;
}
