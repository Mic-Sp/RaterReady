import type { CapstoneReadiness } from "../../server/capstone/service";
import { RequiredPracticeProgress } from "../components/segment-bar";

/** Describe the first-attempt practice requirement for the learner's recorded placement. */
export function practicePlacementGuidance(practice: CapstoneReadiness["practice"]) {
  return practice.accelerated
    ? `Diagnostic placement: ${practice.placement === "ADVANCED" ? "Advanced" : "Intermediate"}. Complete one Intermediate or Advanced scenario for each skill.`
    : "Complete one Foundations and one Intermediate scenario for each skill.";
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
