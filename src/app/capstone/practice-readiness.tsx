import type { CapstoneReadiness } from "../../server/capstone/service";
import { learningLevels } from "../../lib/learning-content";
import { RequiredPracticeProgress } from "../components/segment-bar";

/** Describe the first-attempt practice requirement for the learner's recorded placement. */
export function practicePlacementGuidance(practice: CapstoneReadiness["practice"]) {
  const placement = learningLevels.find(({ code }) => code === practice.placement);
  const requirement = practice.accelerated
    ? "Complete one Intermediate or Advanced scenario for each skill."
    : "Complete one Foundations and one Intermediate scenario for each skill.";
  return placement ? `Diagnostic placement: ${placement.title}. ${requirement}` : requirement;
}

/** Explain the saved placement and first-attempt practice requirement alongside catalog participation. */
export function PracticeReadiness({ view }: { view: Pick<CapstoneReadiness, "form" | "practice"> }) {
  const { practice } = view;
  return <>
    <p><strong>{practice.practiced} of {practice.total} scenarios practiced</strong></p>
    {view.form === "A" && <>
      <p>{practicePlacementGuidance(practice)}</p>
      <RequiredPracticeProgress completed={practice.completed} required={practice.required} />
      {!practice.accelerated && <p className="mt-2">{practice.required} of {practice.total} catalog scenarios required.</p>}
    </>}
  </>;
}
