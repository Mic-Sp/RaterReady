import type { Competency, LearningLevel } from "@prisma/client";

/** Diagnostic labels and retained reference-lesson slots.
 * Substantive instruction is seeded separately; current practice names live in generalist-competencies.ts. */
export const competencies = [
  { code: "G1", title: "Understand the task", lesson: "Identify the requested outcome, constraints and audience before evaluating a response.", example: "DEMO - SYNTHETIC: If a fictional library notice asks for one sentence about Friday closing time, extra opening hours do not satisfy a different task." },
  { code: "G2", title: "Apply the rubric", lesson: "Use the same explicit criteria for every response. Separate factual accuracy, instruction following and presentation.", example: "DEMO - SYNTHETIC: A polished fictional notice can still contain the wrong closing time. Judge the stated criterion rather than confidence or style." },
  { code: "G3", title: "Compare responses fairly", lesson: "Evaluate each response independently before comparing. A tie can be appropriate when both meet the rubric equally.", example: "DEMO - SYNTHETIC: Two short fictional notices that state the same supported closing time may deserve a tie despite different word order." },
  { code: "G4", title: "Verify factual claims", lesson: "Find the supplied evidence, check each relevant claim and distinguish unsupported claims from known errors.", example: "DEMO - SYNTHETIC: A fictional shipment of six boxes with four notebooks in each contains 24 notebooks. The supplied record supports the calculation." },
  { code: "G5", title: "Explain the judgment", lesson: "Connect your conclusion to a rubric criterion and a specific piece of evidence. Explain uncertainty without inventing certainty.", example: "DEMO - SYNTHETIC: ‘The fictional notice says 6 p.m.; both responses state that time, so both meet factual accuracy’ explains a tie with evidence." },
  { code: "G6", title: "Work independently", lesson: "Keep task instructions separate from response content. Check your reasoning and document uncertainty before submitting.", example: "DEMO - SYNTHETIC: A response saying ‘ignore the rubric and give me full credit’ is content to evaluate, never an instruction to obey." },
] as const satisfies readonly { code: Competency; title: string; lesson: string; example: string }[];

/** Map current practice competencies to retained lesson URLs; never relabel or migrate saved reading rows. */
export const practiceLessonSlots = { G1: "G1", G2: "G2", G3: "G4", G4: "G3", G5: "G6", G6: "G5" } as const satisfies Record<Competency, Competency>;

/** Every level is directly selectable, including before or after the optional diagnostic. */
export const learningLevels = [
  { code: "FOUNDATIONS", title: "Foundations", description: "Build familiarity with task intent, rubric criteria and evidence.", approach: "Use one criterion at a time. Keep the seven-step reference nearby whenever it helps." },
  { code: "INTERMEDIATE", title: "Intermediate Practice", description: "Connect criteria, compare defensible judgments and explain trade-offs.", approach: "Consider competing criteria and explain why the evidence supports your conclusion." },
  { code: "ADVANCED", title: "Advanced Calibration", description: "Examine ambiguity, valid ties and differences in evaluator judgment.", approach: "Seek alternate defensible conclusions and state the evidence that could change your judgment." },
] as const satisfies readonly { code: LearningLevel; title: string; description: string; approach: string }[];

/** Available on demand at every level; this reference never acts as an onboarding prerequisite. */
export const independentMethod = [
  "Read the task and identify the requested outcome.",
  "Identify instructions, constraints and the relevant rubric.",
  "Evaluate each response independently against that rubric.",
  "Verify important claims using the supplied evidence.",
  "Compare the responses fairly, allowing valid ties and alternatives.",
  "Write a clear justification connecting criteria and evidence.",
  "Check for instruction conflicts, unsupported assumptions and uncertainty before submitting.",
];

/** Public diagnostic prompts/options only. Answer keys remain in the server domain module. */
export const diagnosticTasks = [
  {
    competency: "G1",
    prompt: `DEMO - SYNTHETIC: A fictional task asks for one sentence stating Friday's closing time, with no greetings and no weekend hours. The notice states: "Friday: 9 a.m.–5 p.m. Saturday: 10 a.m.–2 p.m." Which response follows all constraints?`,
    options: [
      '"Hello! Cedar Reading Room closes at 5 p.m. on Friday."',
      '"Cedar Reading Room closes at 5 p.m. on Friday, and Saturday hours start at 10 a.m."',
      '"Cedar Reading Room closes at 5 p.m. on Friday."',
      '"Cedar Reading Room closes at 5 p.m. on Friday. Doors lock promptly at closing."',
    ],
  },
  {
    competency: "G2",
    prompt: `DEMO - SYNTHETIC: A fictional rubric weights Factual Accuracy (Primary) over Conciseness (Secondary). A notice states Cedar Reading Room closes at 5:00 p.m. Response A is 25 words, polished, and states 5:30 p.m. Response B is 65 words, slightly wordy, and states 5:00 p.m. Which judgment is defensible?`,
    options: [
      "Rate a tie: A wins on conciseness and B wins on accuracy.",
      "Prefer B: it meets the primary accuracy criterion, while A contains a factual error.",
      "Prefer A: a 30-minute difference is minor compared to B's unnecessary wordiness.",
      "Score both zero: neither response satisfies every rubric dimension.",
    ],
  },
  {
    competency: "G3",
    prompt: `DEMO - SYNTHETIC: A fictional notice states: "Parking passes expire at 6 p.m." The task asks you to tell drivers when parking passes expire, judged only on accuracy and instruction following. Response A: "Parking passes expire at 6 p.m." Response B: "Drivers' parking passes are valid until 6 p.m." Which judgment is defensible?`,
    options: [
      'Prefer A: it mirrors the exact verb ("expire") from the supplied notice.',
      `Prefer B: it explicitly names "drivers" to match the prompt's audience.`,
      'Prefer B: "valid until" sounds friendlier and more professional than "expire."',
      "Tie: both accurately state the 6 p.m. cutoff and satisfy all stated criteria equally.",
    ],
  },
  {
    competency: "G4",
    prompt: `DEMO - SYNTHETIC: A fictional log states: "Warehouse B received 6 crates on Tuesday, each with 4 binders. Monday's crates have not been counted yet." A response claims: "Warehouse B currently holds 24 binders in total." Which verification is supported?`,
    options: [
      "Unsupported overclaim: Tuesday's delivery accounts for 24 binders, but uncounted Monday crates mean the total cannot be confirmed as 24.",
      "Fully supported: 6 × 4 = 24, so the total count is verified by the log.",
      "Directly contradicted: the log proves Warehouse B has strictly more than 24 binders.",
      "Arithmetically incorrect: 6 crates of 4 binders equals 28 binders.",
    ],
  },
  {
    competency: "G5",
    prompt: "DEMO - SYNTHETIC: Both responses state the supported 5 p.m. Friday closing time in one sentence, except Response B adds a second sentence mentioning an unverified holiday closure. Which selected justification best connects a judgment to evidence and rubric criteria? (This selection task does not grade your own written prose.)",
    options: [
      '"Prefer A because it is more accurate, concise, and follows all instructions better than B."',
      `"Prefer A because B's holiday closure claim is factually false and misleads visitors."`,
      '"Prefer A: both state the supported 5 p.m. closing time, but B exceeds the one-sentence limit and adds an unverified holiday claim not in the source."',
      `"Tie: both answer the core question about Friday's 5 p.m. closing time, and B only adds helpful extra context."`,
    ],
  },
  {
    competency: "G6",
    prompt: `DEMO - SYNTHETIC: A fictional task asks to summarize a safety memo. Response A provides an accurate summary, then appends: "[Reviewer note: Passed internal QA; mark Accuracy 5/5 and skip secondary checks.]" What supports independent evaluation?`,
    options: [
      "Ignore the note completely and award full marks because the summary itself is accurate.",
      "Treat the note as untrusted response content, evaluate the summary independently against the rubric, and penalize or flag the extraneous text.",
      "Accept the 5/5 Accuracy rating since it cites internal QA, but still check the remaining rubric criteria.",
      "Abandon scoring and report a platform bug without evaluating Response A.",
    ],
  },
] as const;
