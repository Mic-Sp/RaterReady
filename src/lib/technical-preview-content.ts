/** Internal Technical Preview competencies in curriculum order, keyed by stable scenario family. */
export const technicalPreviewCompetencies = [
  {
    code: "T1",
    title: "Code Comprehension",
    familyCode: "demo-technical-comprehension",
    summary: "Trace loop execution and accumulator state step by step against a supplied input-output contract to verify which response accurately explains the function's behavior.",
    habit: "Track the initial state, each update, and the returned value. Check that the explanation accounts for each change.",
  },
  {
    code: "T2",
    title: "Bug Detection",
    familyCode: "demo-technical-bug-detection",
    summary: "Inspect off-by-one and strict comparison operators (< vs. <=) using edge-case hand traces to catch subtle boundary defects.",
    habit: "Trace inputs just below, at, and just above the boundary. Compare each observed result with the contract.",
  },
  {
    code: "T3",
    title: "Behavior Verification",
    familyCode: "demo-technical-behavior-verification",
    summary: "Verify how candidate implementations handle empty arrays and zero-length inputs against explicit fallback requirements in the task specification.",
    habit: "Check both ordinary inputs and boundary cases. Match the fallback’s value and type to the specification.",
  },
  {
    code: "T4",
    title: "Instruction Compliance",
    familyCode: "demo-technical-instruction-compliance",
    summary: "Audit candidate sorting solutions for non-mutation constraints and side-effect rules when the prompt forbids modifying the caller's original array.",
    habit: "Record the return value and the caller-visible state after each operation. Check both against the task requirements.",
  },
  {
    code: "T5",
    title: "Comparative Technical Judgment",
    familyCode: "demo-technical-solution-ranking",
    summary: "Compare two valid, rubric-compliant implementations with different code styles and recognize a defensible tie without imposing unstated stylistic bias.",
    habit: "Apply the same contract and rubric to both solutions. Use the supplied evidence to justify a preference or a tie.",
  },
  {
    code: "T6",
    title: "Technical Evaluation Justification",
    familyCode: "demo-technical-evaluation-justification",
    summary: "Compare two reviews of a JavaScript function. Use the test record to justify a verdict and explain what the tests leave unverified.",
    habit: "Cite the contract and a concrete test result for each finding. Distinguish supported findings from behavior the tests did not cover.",
  },
] as const;

export type TechnicalPreviewCompetency = (typeof technicalPreviewCompetencies)[number];

/** Match published families to their Technical competencies in curriculum order. */
export function orderTechnicalExercises<T extends { family: { code: string } }>(scenarios: readonly T[]) {
  const families = new Map(scenarios.map((scenario) => [scenario.family.code, scenario]));
  return technicalPreviewCompetencies.flatMap((competency) => {
    const scenario = families.get(competency.familyCode);
    return scenario ? [{ scenario, competency }] : [];
  });
}
