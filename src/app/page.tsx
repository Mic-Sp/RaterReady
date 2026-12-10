import { publicRegistrationAllowed } from "../server/auth/registration-policy";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { roleLandingPath } from "../lib/role-routing";
import { optionalPageIdentity } from "../server/auth/page-access";
import { DemoBadge } from "./components/demo-badge";
import { IconBadge } from "./components/icon-badge";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Free AI Evaluation Training | RaterReady",
  description: "Free browser-based RLHF evaluation training for justice-impacted and nontraditional talent.",
};

const steps = [
  { name: "Learn", icon: "book", title: "Build Your Judgment",
    description: "Choose from three levels and learn how Reinforcement Learning from Human Feedback (RLHF) uses human ratings to make AI responses accurate and safe.",
    meta: "Lessons · Untimed" },
  { name: "Practice", icon: "compare", title: "Compare Two Responses",
    description: "Apply a rubric, explain your choice, and use feedback to try again at your own pace.",
    meta: "Practice · Untimed" },
  { name: "Qualify", icon: "exam", title: "Earn a Pilot Credential",
    description: "Pass the timed Generalist Qualification Exam to earn a pilot credential after human review. You decide whether to share it publicly.",
    meta: "Timed Exam · Human Reviewed" },
] as const;

const proofPoints = [
  "Six Generalist Skill Areas",
  "Rubric-First Grading",
  "Timed Qualification Exam",
  "Human-Reviewed Credentials",
];

const linkMotion = "motion-safe:hover:-translate-y-0.5";

function LandingLinks({ enrollmentOpen, primaryOnly = false }: { enrollmentOpen: boolean; primaryOnly?: boolean }) {
  return <div className="landing-links">
    {enrollmentOpen && <Link className={`group primary-button button-link ${linkMotion}`} href="/register">
      Create a Free Learner Account
      {primaryOnly && <span className="ms-2 inline-block motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true">→</span>}
    </Link>}
    {(!enrollmentOpen || !primaryOnly) && <Link className={`${enrollmentOpen ? "secondary" : "primary"}-button button-link ${linkMotion}`} href="/login">Sign In</Link>}
  </div>;
}

/** Public introduction for visitors. Existing sessions go to their server-verified candidate or reviewer destination. */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await optionalPageIdentity();
  if (user) redirect(roleLandingPath(user.role));

  const notice = (await searchParams)?.notice;
  const enrollmentOpen = publicRegistrationAllowed();
  return <article className="public-landing-page mx-auto max-w-6xl" aria-labelledby="landing-heading">
    <section className="landing-hero relative isolate -m-3 grid items-center gap-8 p-3 lg:grid-cols-2" aria-labelledby="landing-heading">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 [mask-composite:intersect]
        [mask-image:radial-gradient(ellipse_65%_65%_at_50%_45%,black_25%,transparent_72%),linear-gradient(to_right,transparent_3%,black_14%,black_86%,transparent_97%),linear-gradient(to_bottom,transparent_3%,black_14%,black_86%,transparent_97%)]">
        <div className="absolute top-6 left-4 h-72 w-1/2 rounded-full bg-indigo-400/20 blur-3xl dark:bg-indigo-500/15" />
        <div className="absolute top-1/4 right-0 h-2/3 w-1/2 rounded-full bg-sky-300/25 blur-3xl dark:bg-sky-500/10" />
        <div className="absolute inset-0 opacity-50 [background-image:radial-gradient(rgb(99_102_241/0.25)_1px,transparent_1px)] [background-size:22px_22px] dark:opacity-35" />
      </div>
      <div>
        {notice === "account-erased" && <p className="success-note" role="status">Your account was erased. You have been signed out.</p>}
        <p className="inline-block rounded-full border border-slate-900 bg-slate-900 px-3 py-1 text-sm font-extrabold text-white dark:border-indigo-400/30 dark:bg-indigo-500/20 dark:text-indigo-200">100% Free Forever</p>
        <h1 id="landing-heading">Learn to Evaluate AI Responses</h1>
        <p className="landing-promise">Built for justice-impacted and nontraditional talent. Build practical skills for remote AI evaluation work—compare answers, check the facts, and explain your judgment at your own pace.</p>
        <LandingLinks enrollmentOpen={enrollmentOpen} />
        <p className="mt-4 text-sm font-medium text-slate-700 dark:text-slate-300">No Resume Required · No Fees · Earn a Pilot Credential</p>
      </div>
      <figure className="landing-preview landing-panel motion-safe:hover:-translate-y-1">
        <figcaption className="flex flex-wrap items-center justify-between gap-2">
          <strong>Practice Preview</strong><DemoBadge />
        </figcaption>
        <div className="landing-preview-body grid gap-4">
          <div><strong>User Prompt</strong><p>A shift runs from 9 a.m. to 1 p.m. How long is it?</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="landing-response landing-response-error"><strong>Response A</strong><p>The shift lasts five hours.</p>
              <span className="landing-pill">✕ Math Error</span>
            </div>
            <div className="landing-response landing-verified"><strong>Response B</strong><p>The shift lasts four hours.</p>
              <span className="landing-pill">✓ Verified &amp; Accurate</span>
            </div>
          </div>
          <p className="landing-rationale"><strong>Why:</strong> 9 a.m. to 1 p.m. is 4 hours, so Response B is correct.</p>
          <span className="landing-pill justify-self-start">Factual Accuracy · Rubric-First Grading</span>
        </div>
      </figure>
    </section>
    <section aria-labelledby="landing-training-heading">
      <ul className="landing-proof mx-auto mb-8 flex max-w-4xl flex-wrap items-center justify-center gap-x-8 gap-y-2 text-center text-sm font-semibold text-slate-600 dark:text-slate-300" role="list">
        {proofPoints.map(point => <li key={point}>{point}</li>)}
      </ul>
      <h2 id="landing-training-heading" className="mb-7 text-center">Learn, Practice, and Show What You Know</h2>
      <ol className="grid grid-cols-1 gap-6 md:grid-cols-3" role="list">
        {steps.map((step, index) => <li className="landing-panel landing-step flex h-full flex-col motion-safe:hover:-translate-y-1.5" key={step.name}>
          <div className="flex flex-wrap items-center gap-3"><IconBadge icon={step.icon} /><span className="landing-pill">Step {index + 1} · {step.name}</span></div>
          <h3>{step.title}</h3>
          <p className="text-(--muted)">{step.description}</p>
          <p className="mt-auto pt-5 text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">{step.meta}</p>
        </li>)}
      </ol>
    </section>
    <section className="landing-banner relative isolate min-w-0 overflow-hidden rounded-2xl border border-indigo-200/70 bg-white bg-linear-to-br from-indigo-50 via-white to-violet-50 shadow-md dark:border-indigo-400/20 dark:bg-slate-900 dark:from-indigo-950/60 dark:via-slate-900 dark:to-violet-950/40" aria-labelledby="landing-cta-heading">
      <div><h2 id="landing-cta-heading" className="text-balance">Ready to Build Your AI Evaluation Skills?</h2>
        <p>{enrollmentOpen ? "Start learning and practicing immediately—zero fees, no resume gatekeeping." : "Already have access? Sign in to continue learning and practicing."}</p>
      </div>
      <LandingLinks enrollmentOpen={enrollmentOpen} primaryOnly />
      <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 -z-10 size-64 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-500/15" />
    </section>
    <footer className="landing-disclosure" aria-labelledby="landing-pilot-heading">
      <div><h2 id="landing-pilot-heading">Pilot &amp; Transparency</h2><DemoBadge /></div>
      <div className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
        <p>{enrollmentOpen ? "Early access is open to sign-ups." : "Public registration is currently closed."} You can start lessons and untimed practice before verifying your email. Scenarios and demonstration accounts are fictional.</p>
        <p>RaterReady is free for learners and for reentry and workforce development partners. RaterReady is independent and has no third-party endorsement. Its six Generalist skill areas are specific to RaterReady. A pilot credential does not guarantee employment.</p>
      </div>
    </footer>
  </article>;
}
