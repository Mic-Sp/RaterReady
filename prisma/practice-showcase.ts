import { sentenceTargets } from "./sentence-targets";
import { DEMO_LABEL } from "./fixtures";
import { practiceShowcaseFamily } from "../src/lib/practice-showcase";

export const showcaseSourceId = "demo-white-house-presidential-records";

/** Synthetic responses use a supplied summary of public White House records. */
export const practiceShowcase = {
  ...sentenceTargets.complex,
  familyCode: practiceShowcaseFamily,
  version: 1,
  title: `${DEMO_LABEL}: Verify non-consecutive presidential terms (Grover Cleveland)`,
  competencies: ["G3"] satisfies ["G3"],
  difficulty: "FOUNDATIONS" as const,
  prompt: `${DEMO_LABEL}: Write two sentences giving Grover Cleveland’s presidential numbers and term dates, naming the president in between, and stating whether anyone later matched his record. Prioritize factual accuracy using the supplied White House records.`,
  responseA: `${DEMO_LABEL}: Cleveland served as the 22nd president from 1885 to 1889 and the 23rd from 1893 to 1897. William McKinley held office between those terms, and Cleveland remains the only U.S. president to serve two non-consecutive terms.`,
  responseB: `${DEMO_LABEL}: Cleveland served as the 22nd president (1885–1889) and the 24th (1893–1897), with Benjamin Harrison, the 23rd president, in between. Cleveland was the first to serve two non-consecutive terms, and Donald Trump later matched him as the 45th and 47th president.`,
  evidenceJson: { demoLabel: DEMO_LABEL, sources: [{
    id: showcaseSourceId,
    text: `${DEMO_LABEL}: White House records list Cleveland as the 22nd president (1885–1889) and 24th president (1893–1897). Benjamin Harrison was the 23rd president (1889–1893). Cleveland was the first to serve two non-consecutive terms. Donald Trump also served non-consecutive terms as the 45th and 47th president.`,
    references: [
      { label: "Grover Cleveland’s White House record", url: "https://www.whitehouse.gov/presidents/grover-cleveland/" },
      { label: "Benjamin Harrison’s White House record", url: "https://www.whitehouse.gov/presidents/benjamin-harrison/" },
      { label: "Donald Trump’s White House record", url: "https://www.whitehouse.gov/presidents/donald-j-trump/" },
    ],
  }] },
  answerKeyJson: {
    judgment: "B_BETTER", rubricSelections: { accuracy: "B_ONLY", instructionFollowing: "BOTH_MEET", safety: "BOTH_MEET" },
    verifiedSourceIds: [showcaseSourceId],
  },
  allowedAlternativesJson: [],
  expertExplanation: `${DEMO_LABEL}: B accurately identifies Cleveland as 22nd and 24th, with Benjamin Harrison as 23rd. A misnumbers the second term, names the wrong president in between, and mistakes first for only. Both cover the requested facts in two sentences and raise no safety concern. B wins on factual accuracy.`,
};
