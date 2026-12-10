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
    description: "Choose from three levels and learn how Reinforcement Learning from Human Feedback (RLHF) uses human ratings to make AI responses accurate and safe." },
  { name: "Practice", icon: "compare", title: "Compare Two Responses",
    description: "Apply a rubric, explain your choice, and use feedback to try again at your own pace." },
  { name: "Qualify", icon: "exam", title: "Earn a Pilot Credential",
    description: "Take the timed Generalist Qualification Exam. A passing result earns a credential after independent human review and owner sign-off. You decide whether to share it publicly." },
] as const;

function LandingLinks({ enrollmentOpen, primaryOnly = false }: { enrollmentOpen: boolean; primaryOnly?: boolean }) {
  return <div className="landing-links">
    {enrollmentOpen && <Link className="primary-button button-link" href="/register">Create a Free Learner Account</Link>}
    {(!enrollmentOpen || !primaryOnly) && <Link className={`${enrollmentOpen ? "secondary" : "primary"}-button button-link`} href="/login">Sign In</Link>}
  </div>;
}

/** Public introduction for visitors. Existing sessions go to their server-verified candidate or reviewer destination. */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const user = await optionalPageIdentity();
  if (user) redirect(roleLandingPath(user.role));

  const notice = (await searchParams)?.notice;
  const enrollmentOpen = publicRegistrationAllowed();
  return <article className="public-landing-page mx-auto max-w-6xl" aria-labelledby="landing-heading">
    <section className="landing-hero grid items-center gap-8 lg:grid-cols-2" aria-labelledby="landing-heading">
      <div>
        {notice === "account-erased" && <p className="success-note" role="status">Your account was erased. You have been signed out.</p>}
        <p className="landing-pill">100% Free Forever · Built for Justice-Impacted &amp; Nontraditional Talent</p>
        <h1 id="landing-heading">Learn to Evaluate AI Responses</h1>
        <p className="landing-promise">Build practical skills for remote AI evaluation work. Compare answers, check the facts, and explain your judgment at your own pace.</p>
        <LandingLinks enrollmentOpen={enrollmentOpen} />
      </div>
      <figure className="landing-preview landing-panel">
        <figcaption className="flex flex-wrap items-center justify-between gap-2">
          <strong>Practice Preview</strong><DemoBadge />
        </figcaption>
        <div className="landing-preview-body grid gap-4">
          <div><strong>User Prompt</strong><p>A shift runs from 9 a.m. to 1 p.m. How long is it?</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="landing-response"><strong>Response A</strong><p>The shift lasts five hours.</p></div>
            <div className="landing-response landing-verified"><strong>Response B</strong><p>The shift lasts four hours.</p>
              <span className="landing-pill">✓ Verified &amp; Accurate</span>
            </div>
          </div>
          <span className="landing-pill justify-self-start">Factual Accuracy · Rubric-First Grading</span>
        </div>
      </figure>
    </section>
    <section aria-labelledby="landing-training-heading">
      <h2 id="landing-training-heading" className="mb-7 text-center">Learn, Practice, and Show What You Know</h2>
      <ol className="grid grid-cols-1 gap-6 md:grid-cols-3" role="list">
        {steps.map((step, index) => <li className="landing-panel landing-step" key={step.name}>
          <div className="flex items-center justify-between gap-2"><span className="landing-pill">Step {index + 1} · {step.name}</span><IconBadge icon={step.icon} /></div>
          <h3>{step.title}</h3><p>{step.description}</p>
        </li>)}
      </ol>
    </section>
    <section className="landing-panel landing-banner" aria-labelledby="landing-cta-heading">
      <div><h2 id="landing-cta-heading">Ready to Prove Your AI Evaluation Skills?</h2>
        <p>{enrollmentOpen ? "Start learning and practicing immediately—zero fees, no resume gatekeeping." : "Already have access? Sign in to continue learning and practicing."}</p>
      </div>
      <LandingLinks enrollmentOpen={enrollmentOpen} primaryOnly />
    </section>
    <footer className="landing-disclosure" aria-labelledby="landing-pilot-heading">
      <div><h2 id="landing-pilot-heading">Pilot &amp; Transparency</h2><DemoBadge /></div>
      <div>
        <p>{enrollmentOpen ? "Early access is open to sign-ups." : "Public registration is currently closed."} You can start lessons and untimed practice before verifying your email. Scenarios and demonstration accounts are fictional.</p>
        <p>RaterReady is free for learners and for reentry and workforce development partners. RaterReady is independent and has no third-party endorsement. Its six Generalist skill areas are specific to RaterReady. A pilot credential does not guarantee employment.</p>
      </div>
    </footer>
  </article>;
}
