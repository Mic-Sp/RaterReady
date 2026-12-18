import { skillLabel } from "../../lib/skill-labels";
import { PracticeReadiness } from "./practice-readiness";
import { RetakePractice } from "./retake-practice";
import { IconHeading } from "../components/icon-badge";
import { trackSubtitles } from "../components/track-subtitles";
import { ExamPreview } from "../components/tour/previews";
import type { Metadata } from "next";
import Link from "next/link";
import { requirePageRole } from "../../server/auth/page-access";
import { prisma } from "../../lib/prisma";
import { getCapstoneReadiness, type CapstoneReadiness } from "../../server/capstone/service";
import { generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { SyntheticDisclosure } from "../components/demo-badge";
import { VerificationRequestForm } from "../components/account-link-forms";
import { CapstoneStartForm } from "./start-form";
import { ServerStatusRefresh } from "./server-status-refresh";
import { resumeCapstoneAction } from "./actions";
import { verifyClaimsLabel } from "../../lib/assessment-presentation";

export const metadata: Metadata = { title: "Generalist Qualification Exam Readiness | RaterReady" };

const eligibility = {
  READY: { title: "You're Eligible to Start" },
  ACTIVE: { title: "Your Exam Is in Progress" },
  MISSING_PRACTICE: { title: "Complete the Required Practice", detail: "Submit your practice and resolve any feedback marked “Needs revision” for it to count." },
  REMEDIATION: { title: "Practice Once More to Unlock Your Retake" },
  RETAKE_COMPLETE: { title: "You’ve Used Your Retake", detail: "You can keep practicing all six areas." },
  COOLDOWN: { title: "Your Next Attempt Opens Soon" },
  AWAITING_REVIEW: { title: "Your Exam Is Being Reviewed", detail: "You can see your result here after human review." },
  ALREADY_PASSED: { title: "You've Passed the Exam" },
  CAPACITY: { title: "The Exam Is Temporarily Unavailable", detail: "Please check back later." },
  UNAVAILABLE: { title: "The Exam Is Temporarily Unavailable", detail: "Please check back later." },
  EMAIL_UNVERIFIED: { title: "Verify Your Email to Start" },
} satisfies Record<CapstoneReadiness["kind"], { title: string; detail?: string }>;

const notices: Record<string, string> = {
  started: "Your timer has started. Resume your exam below.",
  resumed: "Your exam has the same deadline.",
  "not-active": "There is no active exam to resume.",
};

/** Display authoritative timestamps with a consistent, explicit timezone. */
function timestamp(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "long", timeZone: "UTC" }).format(new Date(value));
}

function duration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return [minutes > 0 && `${minutes} ${minutes === 1 ? "minute" : "minutes"}`, remainder > 0 && `${remainder} ${remainder === 1 ? "second" : "seconds"}`].filter(Boolean).join(" ");
}

function ExamDetails({ view }: { view: CapstoneReadiness }) {
  const { blueprint, attempt } = view;
  return <details className="reference-panel exam-details">
    <summary>Exam Details</summary>
    {blueprint && <>
      <h2>Scoring and Retakes</h2>
      <p className="exam-threshold">Passing threshold: {blueprint.scoringPolicy.passingThreshold}%</p>
      <p>Evaluation judgment draws on Skills 2, 4 and 5. Rubric application draws on Skills 1 and 5. Factual verification draws on Skill 3, and written justifications on Skill 6.</p>
      {!attempt && <dl className="blueprint-grid">
        <div><dt>Evaluation judgment</dt><dd>{blueprint.scoringPolicy.judgment} points</dd></div>
        <div><dt>Rubric application</dt><dd>{blueprint.scoringPolicy.rubric} points</dd></div>
        <div><dt>Factual verification</dt><dd>{blueprint.scoringPolicy.verification} points</dd></div>
        <div><dt>Written justifications</dt><dd>{blueprint.scoringPolicy.written} points</dd></div>
      </dl>}
      <p><strong>Wait Time Between Attempts</strong> · One retake is available after a reviewed first attempt score below {blueprint.scoringPolicy.passingThreshold}%.</p>
      <p>Complete one Generalist practice submission after your first attempt is reviewed and allow {blueprint.retakeCooldownHours} hours from finalization. You can practice during the wait. A submission marked “Needs revision” counts once you revise it and submit successfully.</p>
    </>}
    <h2>Practice by Area</h2>
    <p>Lessons, the diagnostic, Workflow Skills Lab and Technical Preview don’t count toward exam practice coverage.</p>
    <ul>
      {(Object.keys(generalistPracticeCompetencies) as (keyof typeof generalistPracticeCompetencies)[]).map((code) => {
        const count = view.practiceSubmissionCounts[code];
        return <li key={code}><Link className="inline-link" href={`/practice?competency=${code}`}>{skillLabel(code)} · {generalistPracticeCompetencies[code]}</Link> · {count} {count === 1 ? "submission" : "submissions"}</li>;
      })}
    </ul>
    <h2>Exam Setup</h2>
    <dl className="timing-grid">
      <div><dt>Last checked</dt><dd><time dateTime={view.serverNow}>{timestamp(view.serverNow)}</time></dd></div>
      {blueprint && <>
        <div><dt>Independent-Work Policy version</dt><dd>{blueprint.independentWorkPolicyVersion}</dd></div>
        <div><dt>Timing multiplier</dt><dd>{attempt?.appliedTimeMultiplier ?? view.timeMultiplier}×</dd></div>
      </>}
      {attempt && <>
        <div><dt>Attempt reference</dt><dd data-testid="capstone-attempt-id">{attempt.id}</dd></div>
        <div><dt>Timer started</dt><dd><time dateTime={attempt.startedAt}>{timestamp(attempt.startedAt)}</time></dd></div>
        <div><dt>Policy accepted</dt><dd><time dateTime={attempt.acknowledgedAt}>{timestamp(attempt.acknowledgedAt)}</time></dd></div>
      </>}
    </dl>
    {blueprint && <p>Your time limit is rounded up to the nearest second. Changes to your timing settings apply to a new attempt. Contact RaterReady before starting if you have a timing question.</p>}
  </details>;
}

/** Candidate-only authorization precedes the metadata lookup. Only the server can grant eligibility or start an exam timer. */
export default async function CapstoneReadinessPage({ searchParams }: { searchParams: Promise<{ tour?: string; notice?: string }> }) {
  const user = await requirePageRole("CANDIDATE");
  // Readiness can expire attempts and enqueue grading even on a GET.
  if ((await searchParams).tour === "1") return <ExamPreview />;
  const view = await getCapstoneReadiness(prisma, user.id);
  const { notice } = await searchParams;
  const { blueprint, attempt } = view;
  // A changed pin remounts the consent form so acceptance cannot carry over to a revised policy.
  const policyKey = blueprint && [blueprint.id, blueprint.version, blueprint.scoringPolicy.version, blueprint.independentWorkPolicyVersion].join(":");
  const ready = view.kind === "READY";
  const current: { title: string; detail?: string } = eligibility[view.kind];
  const practiceTarget = view.form === "A" ? view.practice.missing[0] : undefined;
  return <article className="learner-page learning-page qualification-readiness" aria-labelledby="capstone-heading">
    <header className="learner-page-header">
      <p className="eyebrow"><SyntheticDisclosure>Synthetic exam material</SyntheticDisclosure></p>
      <IconHeading id="capstone-heading" icon="exam">Generalist Qualification Exam</IconHeading>
      <p className="track-subtitle">{trackSubtitles.exam}</p>
      {blueprint && <div className="exam-overview">
        <p>{duration(blueprint.baseDurationSeconds)} · {blueprint.questionCount} scenarios ({blueprint.writtenPromptCount} with short written answers) · Pass at {blueprint.scoringPolicy.passingThreshold}%.</p>
        {view.grantedSeconds !== null && view.grantedSeconds !== blueprint.baseDurationSeconds && <p>Your time limit: <strong>{duration(view.grantedSeconds)}</strong>.</p>}
      </div>}
    </header>
    {notice && Object.hasOwn(notices, notice) && <p role="status" className="success-note">{notices[notice]}</p>}

    <section className="learner-section-card exam-readiness" aria-labelledby="exam-readiness-heading">
      <h2 id="exam-readiness-heading">Before You Start</h2>
      <p className="exam-tools-note"><strong>Stay in this browser tab.</strong> Use <strong>{verifyClaimsLabel}</strong> to find primary sources, <strong>Preview source</strong> to read available excerpts here, and the temporary <strong>Research scratchpad</strong> for notes instead of switching tabs, windows or apps.</p>
      <CapstoneStartForm key={policyKey} blueprint={blueprint && { id: blueprint.id, version: blueprint.version, rules: blueprint.rules, independentWorkPolicyVersion: blueprint.independentWorkPolicyVersion, scoringPolicyVersion: blueprint.scoringPolicy.version }} ready={ready} active={Boolean(attempt)}>
        <li className="exam-check-row">
          <span className="exam-check-icon" aria-hidden="true">{view.form === "A" && !practiceTarget ? "✓" : "○"}</span>
          <div>
            <PracticeReadiness view={view} />
            <Link className="inline-link" href={practiceTarget ? `/practice?competency=${practiceTarget.competency}&level=${practiceTarget.level}` : "/practice"}>
              {practiceTarget ? `Practice ${skillLabel(practiceTarget.competency)}` : "Browse Generalist Practice"}
            </Link>
          </div>
        </li>
        <li className="exam-check-row">
          <span className="exam-check-icon" aria-hidden="true">{ready ? "✓" : "○"}</span>
          {/* Announce eligibility changes without rereading a fresh UTC timestamp on each server refresh. */}
          <div aria-live="polite" aria-atomic="true">
            <h3>{current.title}</h3>
            {current.detail && <p>{current.detail}</p>}
            {view.kind === "COOLDOWN" && view.cooldownUntil && <p>Try again after <time dateTime={view.cooldownUntil}>{timestamp(view.cooldownUntil)}</time>.</p>}
            {view.kind === "COOLDOWN" && view.lastExpiredAt && <p>Your previous timer ended at <time dateTime={view.lastExpiredAt}>{timestamp(view.lastExpiredAt)}</time>.</p>}
            <RetakePractice remediation={view.remediation} />
            {view.latestFinalized && <div>
              <p>Latest finalized score · {view.latestFinalized.finalScore.toFixed(2)} / 100.</p>
              <p>Judgment, rubric ratings and verification · {view.latestFinalized.deterministicScore.toFixed(2)} / 95.
                Written justifications · {view.latestFinalized.writtenScore.toFixed(2)} / 5.</p>
              <Link className="inline-link" href={`/capstone/${view.latestFinalized.attemptId}`}>View Score and Competency Feedback</Link>
            </div>}
            {view.earlierFormA && <p>First attempt score · {view.earlierFormA.finalScore.toFixed(2)} / 100.{" "}
              <Link className="inline-link" href={`/capstone/${view.earlierFormA.attemptId}`}>View First Attempt Feedback</Link></p>}
          </div>
        </li>
      </CapstoneStartForm>
    </section>

    {view.kind === "EMAIL_UNVERIFIED" && <section className="learner-section-card learning-section readiness-summary-card" aria-label="Generalist Qualification Exam email verification">
      <h2>Confirm Your Email Address</h2>
      <p>While you verify your email, you can keep learning and practicing at your own pace.</p>
      <VerificationRequestForm /><Link href="/verify-email" className="inline-link">Manage Email Verification</Link>
    </section>}
    {attempt && <section className="learner-section-card exam-resume" aria-labelledby="active-attempt-heading">
      <h2 id="active-attempt-heading">Your Exam Deadline</h2>
      <p><time dateTime={attempt.expiresAt}>{timestamp(attempt.expiresAt)}</time>. Your timer keeps running while you’re away.</p>
      <form action={resumeCapstoneAction}><button className="primary-button" type="submit">Resume Active Attempt</button></form>
    </section>}

    <section className="learner-section-card exam-after-submit" aria-labelledby="after-submit-heading">
      <h2 id="after-submit-heading">What Happens After You Submit</h2>
      <p>A person reviews every submission before your result appears, so review times vary during the pilot. A passing result earns your pilot credential and opens the Opportunities queue.</p>
    </section>
    <ExamDetails view={view} />
    <div className="exam-entry-links">
      <Link href="/dashboard" className="inline-link">Return to Dashboard</Link>
      {!ready && !attempt && <form action="/capstone" method="get"><button type="submit" className="text-button">Check Eligibility Again</button></form>}
    </div>
    <ServerStatusRefresh active={view.kind === "ACTIVE"} />
  </article>;
}
