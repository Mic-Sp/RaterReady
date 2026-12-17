/** Shared seed metadata for three levels of justification detail. */
export const sentenceTargets = {
  quick: {
    expectedSentenceMin: 1,
    expectedSentenceMax: 2,
    lengthInstruction: "Use 1–2 sentences to give your verdict and cite the deciding detail.",
  },
  standard: {
    expectedSentenceMin: 2,
    expectedSentenceMax: 4,
    lengthInstruction: "Use 2–4 sentences to compare the replies and connect your verdict to the evidence and rubric.",
  },
  complex: {
    expectedSentenceMin: 3,
    expectedSentenceMax: 5,
    lengthInstruction: "Use 3–5 sentences to explain how the replies handle the key constraints and support your verdict with evidence.",
  },
} as const;
