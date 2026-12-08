import type { ReactNode } from "react";

/** Pair the grading reference with the material being evaluated, with the reference first in the DOM. */
export function EvaluationMaterials({ id, reference, responseTitle = "AI Responses to Evaluate", children }: {
  id: string; reference: ReactNode; responseTitle?: string; children: ReactNode;
}) {
  return <div className="evaluation-materials">
    <section className="evaluation-pane" aria-labelledby={`${id}-reference-heading`}>
      <h2 id={`${id}-reference-heading`} className="evaluation-pane-heading">Reference Material</h2>
      <div className="evaluation-reference-row">{reference}</div>
    </section>
    <section className="evaluation-pane" aria-labelledby={`${id}-outputs-heading`}>
      <h2 id={`${id}-outputs-heading`} className="evaluation-pane-heading">{responseTitle}</h2>
      {children}
    </section>
  </div>;
}
