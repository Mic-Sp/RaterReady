import { headingTitle } from "../../lib/heading-title";
import { skillLabel } from "../../lib/skill-labels";
import { examReadinessLabels } from "../../lib/capstone-results";
import { RetakePractice } from "../capstone/retake-practice";
import { LevelContinuationAction } from "../components/level-continuation";
import { nextLearningLevel, type LevelContinuation } from "../../lib/learning-progression";
import type { Competency } from "@prisma/client";
import { IconBadge, IconHeading, CompetencyTag } from "../components/icon-badge";
import { DemoBadge, SyntheticText } from "../components/demo-badge";
import Link from "next/link";
import type { AuthIdentity } from "../../server/auth/accounts";
import type { getLearningSnapshot } from "../../server/learning/service";
import { practicePlacementGuidance } from "../capstone/practice-readiness";
import type { CapstoneReadiness } from "../../server/capstone/service";
import type { getCandidateOpportunities } from "../../server/opportunities/service";
import type { CandidateCredential } from "../../lib/credential-content";
import { competencies, learningLevels } from "../../lib/learning-content";
import { generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { catalogHeading, competencySummaries } from "../../lib/catalog-presentation";
import { reviewTimestamp } from "../../lib/review-presentation";
import { RubricGuide } from "../components/rubric-guide";
import { EvaluationReference } from "../components/evaluation-reference";
import { CandidateCredentials } from "../components/candidate-credentials";
import { WorkflowLabNotice, WorkflowLabStatus } from "../components/workflow-lab-promotion";
import { trackSubtitles } from "../components/track-subtitles";
import { LearningCard } from "../components/learning-card";
import { learningIndependenceNote } from "../components/reading-status";
import { StatusBadge } from "../components/status-badge";
import { BrandBackdrop } from "../components/brand-backdrop";
import { chooseLevel, beginSkillsCheck } from "../learning/actions";
import { promptingLabEntry } from "../../data/basicPromptingLab";
import { PromptingLabRecommendation } from "@/components/labs/PromptingLabRecommendation";
import { diagnosticSuggestedLevelSchema } from "../../server/domain/diagnostic";
import { getDashboardNextStep, journey } from "./next-step";
import { DashboardSectionHeader } from "./section-header";
import { SegmentBar } from "./segment-bar";

const notices: Record<string, string> = {
  "level-saved": "Learning level saved. All completed lessons remain saved.",
  "lesson-saved": "Lesson completion saved.",
  "diagnostic-skipped": "Skills check skipped. Your learning level and completed lessons are unchanged.",
};

const optionalExplorations = [
  { id: "workflow-lab", href: "/workflow-lab", title: "Workflow Skills Lab", description: "Set up your workspace for independent evaluation." },
  { ...promptingLabEntry, description: "New to AI chat? Learn how prompts steer responses." },
  { id: "technical-preview", href: "/technical-preview", title: "Technical Preview", description: "Review code and explain what the evidence supports." },
] as const;

/** Present saved reading, practice and exam progress without treating suggestions as prerequisites. */
export function LearningDashboard({ user, profile, notice, readingSummary, continuation, activeDraft, readiness, credentials = [], opportunities }: {
  user: AuthIdentity;
  profile: Awaited<ReturnType<typeof getLearningSnapshot>>;
  notice?: string;
  readingSummary?: string;
  continuation: LevelContinuation;
  activeDraft: { scenarioId: string; scenario: { title: string } } | null;
  readiness?: CapstoneReadiness;
  credentials?: CandidateCredential[];
  opportunities?: Pick<Awaited<ReturnType<typeof getCandidateOpportunities>>, "unlocked" | "reason">;
}) {
  const completed = new Set(profile.moduleProgress.filter((item) => item.level === profile.selectedLevel).map((item) => item.competency));
  const completedLessons = profile.curriculum.filter((item) => completed.has(item.competency)).length;
  const lastCompletedIndex = profile.curriculum.findLastIndex((item) => completed.has(item.competency));
  const unreadIndex = profile.curriculum.findIndex((item) => !completed.has(item.competency));
  const unread = profile.curriculum[unreadIndex];
  const readingComplete = profile.curriculum.length > 0 && !unread;
  const level = learningLevels.find((item) => item.code === profile.selectedLevel)!;
  const nextLevel = learningLevels.find((item) => item.code === nextLearningLevel[profile.selectedLevel]);
  const lessonsHref = `/learn?level=${profile.selectedLevel}`;
  const diagnostic = profile.diagnostic;
  const diagnosticComplete = diagnostic?.status === "COMPLETED";
  const workflowLab = { userId: user.id, recommended: profile.workflowLabRecommended, savedProgress: profile.workflowLabProgress };
  const suggestion = diagnosticComplete ? diagnosticSuggestedLevelSchema.parse(diagnostic.suggestedLevel) : null;
  const suggestedLevel = learningLevels.find((item) => item.code === suggestion);
  const levelPractice = profile.practiceProgress.filter((item) => item.level === profile.selectedLevel);
  const practiceAreas = new Set(levelPractice.map((item) => item.competency));
  // Tied submission timestamps fall back to the highest skill number.
  const lastPracticed = levelPractice.toSorted((a, b) =>
    b.lastCompletedAt.getTime() - a.lastCompletedAt.getTime() || b.competency.localeCompare(a.competency))[0];
  const remainingPractice = competencies.find((item) => !practiceAreas.has(item.code))?.code;
  const examPassed = Boolean(opportunities?.unlocked || opportunities?.reason === "ACTIVE_CREDENTIAL_REQUIRED" || readiness?.latestFinalized?.passed);
  const next = getDashboardNextStep({
    level: profile.selectedLevel,
    nextLesson: unread && { competency: unread.competency, title: unread.title, number: unreadIndex + 1 },
    continuation,
    hasReadLesson: completed.size > 0,
    exam: readiness?.kind,
    retake: readiness?.form === "B",
    examPassed,
    opportunitiesUnlocked: Boolean(opportunities?.unlocked),
  });
  const completedStages = {
    Learn: readingComplete,
    Practice: !remainingPractice,
    Qualify: examPassed || readiness?.kind === "ALREADY_PASSED",
    Opportunities: Boolean(opportunities?.unlocked),
  };
  const draftTitle = activeDraft && headingTitle(catalogHeading(activeDraft.scenario.title));
  const destination = "href" in next ? next.href : undefined;
  let nextActivity = "label" in next ? `to ${next.label.toLowerCase()}` : nextLevel?.title ?? "the next learning level";
  let destinationHint = next.description;
  if (next.stage === "Learn" && destination && unread) {
    nextActivity = headingTitle(unread.title);
    destinationHint = `Next up: ${nextActivity}`;
  } else if (activeDraft && draftTitle && destination === `/practice/${activeDraft.scenarioId}`) {
    // A different open draft keeps its own link and does not change the recommended destination.
    nextActivity = `to resume ${draftTitle}`;
    destinationHint = `Resumes saved draft: ${draftTitle}`;
  } else if (remainingPractice && continuation.kind === "practice" && destination === `/practice/${continuation.scenarioId}`) {
    nextActivity = `${skillLabel(remainingPractice)} · ${generalistPracticeCompetencies[remainingPractice]}`;
    destinationHint = `Next up: ${nextActivity}`;
  }

  function lessonCard(index: number, complete: boolean) {
    const lesson = profile.curriculum[index];
    return <li className={complete ? undefined : "dashboard-up-next"}>
      <LearningCard headingId={`lesson-${lesson.competency}`} headingLevel={3} title={headingTitle(lesson.title)}
        href={`/learn/${lesson.competency}?level=${profile.selectedLevel}`} action={`${complete ? "Review" : "Read"} Lesson ${index + 1}`}
        metadata={<><span className="competency-tag">Lesson {index + 1}</span>
          {complete ? <StatusBadge tone="success"><span aria-hidden="true" className="me-1">✓</span>Last Completed</StatusBadge> : <StatusBadge>Up Next</StatusBadge>}
        </>}
        summary={<p>{lesson.summary}</p>} />
    </li>;
  }

  function practiceCard(code: Competency, submissions?: number) {
    return <li className={submissions === undefined ? "dashboard-up-next" : undefined}><LearningCard headingId={`practice-area-${code}`} headingLevel={3} title={generalistPracticeCompetencies[code]}
      metadata={<><CompetencyTag codes={[code]}>{skillLabel(code)} · {level.title}</CompetencyTag>
        <StatusBadge>{submissions === undefined ? "Up Next" : "Last Practiced"}</StatusBadge>
      </>}
      summary={<p>{competencySummaries[code]}</p>}
      detail={submissions === undefined ? undefined : `${submissions} practice ${submissions === 1 ? "submission" : "submissions"}`}
      href={`/practice?competency=${code}&level=${profile.selectedLevel}`}
      action={`${submissions === undefined ? "Practice" : "Revisit"} ${skillLabel(code)}`} /></li>;
  }

  const curriculum = readingComplete
    ? <section className="learning-section dashboard-wide dashboard-curriculum-complete" aria-labelledby="curriculum-heading">
      <DashboardSectionHeader id="curriculum-heading" icon="book" tone="emerald" title="Learning Curriculum"
        action={{ href: lessonsHref, label: "Browse All Lessons" }}
        details={<div className="dashboard-section-progress">
          <p><span aria-hidden="true">✓ </span><strong>{level.title} Complete</strong> · <strong className="dashboard-metric">{completedLessons}</strong> of {profile.curriculum.length} lessons marked complete</p>
          <SegmentBar label="Lessons marked complete at the current level" value={completedLessons} max={profile.curriculum.length} tone="emerald" />
        </div>} />
    </section>
    : <section className="learning-section dashboard-wide" aria-labelledby="curriculum-heading">
      <DashboardSectionHeader id="curriculum-heading" icon="book" title="Learning Curriculum"
        action={{ href: lessonsHref, label: `Browse All Lessons in ${level.title}` }} />
      <div className="dashboard-section-progress">
        <p><strong>{level.title}</strong> · <strong className="dashboard-metric">{completedLessons}</strong> of {profile.curriculum.length} lessons marked complete</p>
        <SegmentBar label="Lessons marked complete at the current level" value={completedLessons} max={profile.curriculum.length || 6} />
      </div>
      {unread && <ul className="learning-card-grid dashboard-focus-grid" role="list">
        {lastCompletedIndex >= 0 && lessonCard(lastCompletedIndex, true)}
        {lessonCard(unreadIndex, false)}
      </ul>}
    </section>;

  const practice = <section className="learning-section dashboard-wide" aria-labelledby="practice-progress-heading">
    <DashboardSectionHeader id="practice-progress-heading" icon="practice" title="Generalist Practice Progress"
      action={{ href: "/practice?level=ALL", label: "Browse All Generalist Practice Scenarios" }} />
    <p className="track-subtitle">{trackSubtitles.calibration}</p>
    <div className="dashboard-section-progress">
      <p><strong className="dashboard-metric">{practiceAreas.size}</strong> of 6 competency areas practiced</p>
      <SegmentBar label="Competency areas with submitted practice" value={practiceAreas.size} max={6} />
    </div>
    {remainingPractice && <p>Send a practice submission to check off a skill area. You can revisit any exercise.</p>}
    {activeDraft && <p><Link href={`/practice/${activeDraft.scenarioId}`} className="dashboard-draft-link">Open Saved Draft: <SyntheticText rebrand>{draftTitle}</SyntheticText><span aria-hidden="true"> →</span></Link></p>}
    <ul className="learning-card-grid dashboard-focus-grid" role="list">
      {lastPracticed && practiceCard(lastPracticed.competency, lastPracticed.submissionCount)}
      {remainingPractice
        ? practiceCard(remainingPractice)
        : <li><LearningCard headingId="all-skills-practiced" headingLevel={3} title="All 6 Skills Practiced"
          metadata={<span className="competency-tag">{level.title}</span>}
          summary={<p>Revisit any skill in this level{nextLevel ? `, or use Change Your Learning Level below to choose ${nextLevel.title}` : ""}.</p>}
          href={`/practice?level=${profile.selectedLevel}`} action="Browse Practice in This Level" /></li>}
    </ul>
  </section>;

  return <section className="learning-page learning-dashboard relative isolate" aria-labelledby="landing-heading">
    <div className="pointer-events-none absolute -inset-x-2 -top-4 -z-10 h-[min(28rem,110vw)]" aria-hidden="true">
      <BrandBackdrop showDots={false} />
    </div>
    <header className="dashboard-header relative isolate overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 -z-10 size-56 rounded-full bg-indigo-400/20 blur-3xl dark:bg-indigo-500/20" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-45 [background-image:radial-gradient(rgb(99_102_241/0.28)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_right,black_25%,transparent_75%)] dark:opacity-30" />
      <p className="eyebrow"><DemoBadge /> · Practice and Exam Scenarios</p>
      <IconHeading id="landing-heading" icon="dashboard">Your Candidate Dashboard</IconHeading>
      <p className="page-intro">Welcome back, <SyntheticText disclosedAbove>{user.name}</SyntheticText>. Your next step is <SyntheticText disclosedAbove rebrand>{nextActivity}</SyntheticText>.</p>
    </header>
    {notice && Object.hasOwn(notices, notice) && <p role="status" className="success-note">{notices[notice]}{readingSummary && ` ${readingSummary}`}</p>}

    <section className="dashboard-next" aria-labelledby="dashboard-next-heading">
      <DashboardSectionHeader id="dashboard-next-heading" icon="progress" title="What’s Next" />
      <ol className="dashboard-journey" aria-label="Your Generalist journey" role="list">
        {journey.map((stage, index) => {
          const current = next.stage === stage;
          const state = current ? "current" : completedStages[stage] ? "done" : "locked";
          return <li key={stage} data-state={state} aria-current={current ? "step" : undefined}>
            <span><span aria-hidden="true">{index + 1}. </span>{stage}{stage === "Qualify" && " · 85%+ Score"}</span>
            {state === "done" && <span><span aria-hidden="true"> ✓</span><span className="sr-only"> Complete</span></span>}
            {current && <strong>You Are Here</strong>}
          </li>;
        })}
      </ol>
      <p className="mb-3 text-sm text-(--muted)">Credentials are issued after owner review confirms a passing score.</p>
      {"continuation" in next
        ? <LevelContinuationAction continuation={next.continuation} />
        : <Link href={next.href} className="primary-button button-link" aria-describedby="dashboard-next-destination">{next.label}<span aria-hidden="true"> →</span></Link>}
      <p id="dashboard-next-destination" className="mt-2 text-sm text-(--muted)"><SyntheticText disclosedAbove rebrand>{destinationHint}</SyntheticText></p>
    </section>
    <WorkflowLabNotice {...workflowLab} placement="dashboard" />

    <div className="dashboard-grid">
      {unread ? <>{curriculum}{practice}</> : <>{practice}{curriculum}</>}
      <div className="dashboard-wide dashboard-action-grid grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="learning-section readiness-card dashboard-action-card lg:col-span-2 lg:row-span-2" aria-labelledby="readiness-heading">
          <DashboardSectionHeader id="readiness-heading" icon={examPassed ? "complete" : "exam"} tone={examPassed ? "emerald" : "amber"} title="Generalist Qualification Exam Readiness" />
          <p className="track-subtitle">{trackSubtitles.exam}</p>
          {readiness?.practice && <div className={`mt-2 mb-4 grid gap-3${readiness.form === "A" ? " sm:grid-cols-2" : ""}`}>
            {readiness.form === "A" && <div className="dashboard-stat">
              <p><strong className="dashboard-metric">{readiness.practice.completed}</strong> of {readiness.practice.required} required practice completions</p>
              <SegmentBar label="Required Practice Completions" value={readiness.practice.completed} max={readiness.practice.required} />
              {!readiness.practice.accelerated && <p className="text-sm text-(--muted)">{readiness.practice.required} of {readiness.practice.total} catalog scenarios required.</p>}
            </div>}
            <div className="dashboard-stat">
              <p><strong className="dashboard-metric">{readiness.practice.practiced}</strong> of {readiness.practice.total} scenarios practiced</p>
            </div>
          </div>}
          <div className={readiness?.kind === "MISSING_PRACTICE" ? "dashboard-readiness-callout" : undefined}>
            <p><strong>{readiness?.kind === "READY" && continuation.kind !== "exam" ? "Exam Access Is Open" : readiness ? headingTitle(examReadinessLabels[readiness.kind]) : "Not Yet Assessed"}</strong></p>
            {readiness?.form === "A" && readiness.practice && <p>{practicePlacementGuidance(readiness.practice)}</p>}
          </div>
          {readiness?.latestFinalized && <p>Latest score: {readiness.latestFinalized.finalScore.toFixed(2)} / 100 · {readiness.latestFinalized.passed ? "Passed" : "Not yet passed"}. <Link href={`/capstone/${readiness.latestFinalized.attemptId}`} className="inline-link">View Score and Feedback</Link></p>}
          {readiness?.earlierFormA && <p>First attempt score · {readiness.earlierFormA.finalScore.toFixed(2)} / 100.{" "}
            <Link className="inline-link" href={`/capstone/${readiness.earlierFormA.attemptId}`}>View First Attempt Feedback</Link></p>}
          <RetakePractice remediation={readiness?.remediation ?? null} />
          {readiness?.kind === "COOLDOWN" && readiness.cooldownUntil && <p>Your waiting period ends <time dateTime={readiness.cooldownUntil}>{reviewTimestamp(readiness.cooldownUntil)}</time>.</p>}
          <div className="dashboard-card-action"><Link href="/capstone" className="secondary-button button-link">View Exam Readiness</Link></div>
        </section>
        <section className="learning-section" aria-labelledby="level-heading">
          <DashboardSectionHeader id="level-heading" icon="progress" title="Change Your Learning Level" />
          {suggestedLevel && <p className="dashboard-placement-callout"><strong>Diagnostic Suggestion</strong> · {suggestedLevel.title}</p>}
          <form action={chooseLevel} className="form-field">
            <label htmlFor="learning-level">Learning Level</label>
            <select id="learning-level" name="level" defaultValue={profile.selectedLevel}>{learningLevels.map((item) => <option key={item.code} value={item.code}>{item.title}</option>)}</select>
            <button className="secondary-button" type="submit">Save Learning Level</button>
          </form>
        </section>
        <section className="learning-section dashboard-action-card" aria-labelledby="opportunity-access-heading">
          <DashboardSectionHeader id="opportunity-access-heading" icon="opportunity" tone={opportunities?.unlocked ? "emerald" : "slate"} title="Remote Opportunity Access" />
          <p className="mb-2">{opportunities?.unlocked
            ? <StatusBadge tone="success">Unlocked</StatusBadge>
            : <span className="dashboard-locked-badge"><IconBadge icon="lock" tone="slate" />Locked</span>}</p>
          <p><strong>{opportunities?.unlocked ? "Your Opportunity Queue Is Open" : examPassed ? "You Passed the Exam" : "Opportunities Unlock After You Pass the Exam"}</strong></p>
          <p>{opportunities?.unlocked ? "Browse curated listings. Each listing explains how to apply and what to expect." : examPassed ? "An active credential is the last step to access the queue." : "Pass the Generalist Qualification Exam and earn an active credential to access the queue."}</p>
          <div className="dashboard-card-action"><Link href="/opportunities" className="secondary-button button-link">Check Curated Opportunity Queue</Link></div>
        </section>
      </div>
      {credentials.length > 0 && <div className="dashboard-wide"><CandidateCredentials records={credentials} compact /></div>}
      {!diagnosticComplete && <section className="learning-section dashboard-wide dashboard-action-card" aria-labelledby="diagnostic-status-heading">
        <DashboardSectionHeader id="diagnostic-status-heading" icon="rubric" title="Optional Skills Check" />
        <p>{diagnostic?.status === "IN_PROGRESS" ? "In Progress" : diagnostic?.status === "SKIPPED" ? "Skipped" : "Not Started"}. Use this untimed check to find a learning level that feels right.</p>
        <form action={beginSkillsCheck} className="dashboard-card-action"><button className="secondary-button" type="submit">{diagnostic?.status === "IN_PROGRESS" ? "Resume Optional Skills Check" : "Start Optional Skills Check"}</button></form>
      </section>}
      <section className="learning-section dashboard-wide" aria-labelledby="optional-heading">
        <DashboardSectionHeader id="optional-heading" icon="compass" tone="slate" title="Optional Explorations" />
        <ul className="dashboard-exploration-list grid grid-cols-1 gap-3 md:grid-cols-3" role="list">
          {optionalExplorations.map(({ id, href, title, description }) => <li key={id} className="dashboard-exploration-row">
            <div className="workflow-lab-entry-title">
              <Link className="dashboard-exploration-link" href={href} aria-describedby={`dashboard-${id}-description`}>
                {title}
                <span className="dashboard-exploration-arrow" aria-hidden="true">→</span>
              </Link>
              {id === "workflow-lab" && <WorkflowLabStatus {...workflowLab} />}
              {id === promptingLabEntry.id && <PromptingLabRecommendation userId={user.id} />}
            </div>
            <p id={`dashboard-${id}-description`}>{description}</p>
          </li>)}
        </ul>
      </section>
    </div>

    <details className="reference-panel dashboard-reference">
      <summary>
        <span className="dashboard-reference-title"><IconBadge icon="book" tone="slate" />Reference</span>
        <IconBadge icon="chevron" tone="slate" />
      </summary>
      <div className="dashboard-reference-content">
        <RubricGuide showDisclosure={false} />
        <EvaluationReference />
      </div>
    </details>
    <p className="learning-independence-note">{learningIndependenceNote}</p>
  </section>;
}
