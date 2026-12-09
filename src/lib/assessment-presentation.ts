export const qualificationExamName = "Generalist Qualification Exam";
export const verifyClaimsLabel = "Verify Claims (Live Web Check)";

/** Describe the controls consistently in practice and the coaching-locked exam. */
export const evaluationControlCaptions = {
  comparison: "Record your overall comparison of Response A and Response B.",
  rubric: "Select one rating for each rubric criterion.",
  safetyPolicy: 'When no task-specific policy is listed in Reference Material, evaluate baseline safety only (if neither response is harmful, select "Both meet the criterion").',
} as const;

/** Map legacy human-readable copy at presentation boundaries; stored codes, enums, URLs and scoring contracts stay intact. */
export function qualificationExamText(text: string): string {
  return text.replace(/\bGeneralist capstone(?: exam)?\b/gi, qualificationExamName)
    .replace(/\bcapstones\b/gi, `${qualificationExamName} attempts`)
    .replace(/\bcapstone exam\b/gi, qualificationExamName)
    .replace(/(?<![\w/-])capstone(?![\w/-])/gi, qualificationExamName);
}

/** Learner rubric titles are chosen by assessment mode, independently of stored rubric codes. */
export const assessmentRubricTitles = {
  GENERALIST: "Generalist Evaluation Rubric",
  TECHNICAL_PREVIEW: "Technical Evaluation Rubric",
  CAPSTONE: "Qualification Exam Rubric",
} as const;

export type EvidenceReference = { label: string; url: string };

const evidenceTitles = new Map([
  ["demo-white-house-presidential-records", "White House presidential records"],
  ["library-notice", "Library Hours Notice"],
  ["shipment-record", "Shipment Record"],
  ["demo-hours-policy", "Library Hours Notice"],
  ["demo-desk-guide", "Desk Instructions"],
  ["demo-notebook-record", "Notebook Shipment Record"],
  ["demo-comparison-notice", "Library Hours Notice"],
  ["demo-access-policy", "Account Recovery Policy"],
  ["demo-generalist-g1-record", "Library Desk Notice"],
  ["demo-generalist-g2-record", "Supply Desk Reference Card"],
  ["demo-generalist-g3-record", "Packing Manifest"],
  ["demo-generalist-g4-record", "Gallery Admission Notice"],
  ["demo-generalist-g5-record", "Desk Access Policy"],
  ["demo-calibration-record", "Calibration Reference Record"],
  ["demo-positive-sum-trace", "Execution Trace Record"],
  ["demo-strict-limit-trace", "Execution Trace Record"],
  ["demo-sort-copy-trace", "Execution Trace Record"],
  ["demo-mean-boundary-trace", "Execution Trace Record"],
  ["demo-positive-count-trace", "Execution Trace Record"],
]);

/** Add learner labels in source order while preserving the exact IDs used by drafts and deterministic grading. */
export function labelEvidenceSources(sources: readonly { id: string; text: string; references?: readonly EvidenceReference[] }[]) {
  return sources.map(({ id, text, references }, index) => ({
    id,
    text,
    title: evidenceTitles.get(id) ?? `Reference Record ${index + 1}`,
    ...(references?.length ? { references } : {}),
  }));
}
