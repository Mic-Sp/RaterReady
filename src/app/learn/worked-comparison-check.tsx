"use client";

import { useState } from "react";
import type { WorkedJudgment } from "../../lib/curriculum";

const standardOptions = ["A", "B", "TIE"] as const;
const choices = {
  A: "Prefer Response A",
  B: "Prefer Response B",
  TIE: "Valid Tie",
  BOTH_UNACCEPTABLE: "Both unacceptable",
  NEEDS_CLARIFICATION: "Rubric needs clarification",
} as const satisfies Record<WorkedJudgment, string>;

/** Reveal public lesson reasoning on request. The choice exists only for this mounted lesson. */
export function WorkedComparisonCheck({ judgment, reasoning }: { judgment: WorkedJudgment; reasoning: string[] }) {
  const [selection, setSelection] = useState<WorkedJudgment | "walkthrough" | null>(null);
  const options = judgment === "BOTH_UNACCEPTABLE" || judgment === "NEEDS_CLARIFICATION"
    ? [...standardOptions, judgment] : standardOptions;
  const chosen = selection !== null && selection !== "walkthrough";
  const breakdown = <><h3>Reason through the comparison</h3>{reasoning.map((reason) => <p key={reason}>{reason}</p>)}</>;

  return <>
    <div className="comparison-check" role="group" aria-labelledby="comparison-check-prompt">
      <p id="comparison-check-prompt"><strong>Before reading the breakdown, apply the rubric above—which judgment fits best?</strong></p>
      <div className="comparison-choices">
        {options.map((option) => <button key={option} type="button"
          className="secondary-button" aria-pressed={selection === option} onClick={() => setSelection(option)}>
          {choices[option]}
        </button>)}
      </div>
      <button type="button" className="inline-link" onClick={() => setSelection("walkthrough")}>Reveal walkthrough</button>
    </div>
    <div aria-live="polite" aria-atomic="true">
      {chosen && <p><strong className="competency-tag">{selection === judgment ? "Aligned with rubric" : "Not quite — check the rubric"}</strong>
        {selection !== judgment && <> The rubric supports “{choices[judgment]}”.</>}</p>}
      {selection === "walkthrough" && <span className="sr-only">Walkthrough revealed.</span>}
    </div>
    {selection !== null && breakdown}
    <noscript>{breakdown}</noscript>
  </>;
}
