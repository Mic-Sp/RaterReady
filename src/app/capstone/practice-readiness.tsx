import type { CapstoneReadiness } from "../../server/capstone/service";

/** Explain the saved placement and first-attempt practice requirement alongside catalog participation. */
export function PracticeReadiness({ view }: { view: Pick<CapstoneReadiness, "form" | "practice"> }) {
  const { practice } = view;
  return <>
    <p><strong>{practice.practiced} of {practice.total} scenarios practiced</strong></p>
    {view.form === "A" && <>
      <p>{practice.accelerated
        ? `Diagnostic placement: ${practice.placement === "ADVANCED" ? "Advanced" : "Intermediate"}. Complete one Intermediate or Advanced scenario for each skill.`
        : "Complete one Foundations and one Intermediate scenario for each skill."}</p>
      <p>{practice.completed} of {practice.required} required practice completions
        {practice.accelerated ? "." : ` (${practice.required} of ${practice.total} catalog scenarios required).`}</p>
    </>}
  </>;
}
