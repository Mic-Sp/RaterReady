import { SyntheticDisclosure } from "../demo-badge";
import { IconHeading } from "../icon-badge";
import { DashboardSectionHeader } from "../../dashboard/section-header";

/** Show a fictional next step without reading a profile or running live exam readiness. */
export function DashboardPreview() {
  return <section className="learning-page learning-dashboard" aria-labelledby="landing-heading">
    <header className="dashboard-header">
      <SyntheticDisclosure />
      <IconHeading id="landing-heading" icon="dashboard">Your Candidate Dashboard</IconHeading>
      <p className="page-intro">This preview follows a sample learner starting Foundations.</p>
    </header>
    <section className="dashboard-next" data-tour="dashboard-next" aria-labelledby="dashboard-next-heading">
      <DashboardSectionHeader id="dashboard-next-heading" icon="progress" title="What’s Next" />
      <h3>Read the Prompt and Find the Rubric</h3>
      <p>Start Skill 1 by turning a request into a checklist. Then use it to compare two responses.</p>
    </section>
    <section className="learning-section">
      <DashboardSectionHeader id="curriculum-heading" icon="book" title="Learning Curriculum" />
      <p>Foundations · 0 of 6 lessons complete</p>
      <progress value={0} max={6} aria-label="Sample lessons completed" />
    </section>
  </section>;
}

/** Explain qualification without loading an attempt, checking readiness or offering exam actions. */
export function ExamPreview() {
  return <article className="learner-page learning-page qualification-readiness" aria-labelledby="capstone-heading">
    <header className="learner-page-header" data-tour="exam-overview">
      <SyntheticDisclosure>Synthetic exam material</SyntheticDisclosure>
      <IconHeading id="capstone-heading" icon="exam">Generalist Qualification Exam</IconHeading>
      <p className="track-subtitle">Timed · Independent work · Human review</p>
      <p className="exam-overview">Preview only. No timer has started. A finalized score of 85% or higher earns a credential.</p>
    </header>
    <section className="learning-section">
      <h2>Before You Start</h2>
      <p>Complete the required practice, review your time limit and read the independent-work policy.</p>
      <h2>After You Submit</h2>
      <p>Your work goes to human review before your result is final.</p>
    </section>
  </article>;
}
