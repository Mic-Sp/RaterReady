// @vitest-environment jsdom
import { fireEvent, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { practiceShowcase } from "../../../prisma/practice-showcase";
import { PracticeResultDetails } from "./result-details";
import { PracticeWorkspace } from "./workspace";
import type { loadPracticeWorkspace } from "../../server/practice/workspace";
import { expandedPracticeScenarios, practiceRubric } from "../../../prisma/practice-fixtures";
import { technicalPreviewScenarios, technicalRubric } from "../../../prisma/technical-fixtures";
import { technicalPreviewCompetencies } from "../../lib/technical-preview-content";
import { generalistPracticeCompetencies } from "../../lib/generalist-competencies";
import { evaluatePracticeScenario, practiceSubmissionSchema } from "../../server/domain/practice-scoring";
import { assessmentRubricTitles, labelEvidenceSources } from "../../lib/assessment-presentation";

const mocks = vi.hoisted(() => ({ generalist: vi.fn(), technical: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../learning/actions", () => ({ advanceLearningLevel: vi.fn() }));
vi.mock("./actions", () => ({ updatePractice: mocks.generalist, updateTechnicalPreview: mocks.technical }));
type Data = Awaited<ReturnType<typeof loadPracticeWorkspace>>;

/** Construct only a key-free workspace; server-only fixture keys are used separately to prepare acknowledged feedback. */
function workspace(index = 0, track: "GENERALIST" | "TECHNICAL_PREVIEW" = "GENERALIST"): Data {
  const fixture = track === "TECHNICAL_PREVIEW" ? technicalPreviewScenarios[index] : expandedPracticeScenarios[index];
  const rubric = track === "TECHNICAL_PREVIEW" ? technicalRubric : practiceRubric;
  const written = rubric.criteriaJson.written;
  const metadata = track === "TECHNICAL_PREVIEW"
    ? { track, competencies: [technicalPreviewCompetencies.find(({ familyCode }) => familyCode === fixture.familyCode)!] as const }
    : { track, competencies: fixture.competencies.map((code) => ({ code, title: generalistPracticeCompetencies[code] })) };
  return { draft: null, result: undefined, scenario: { id: `practice-${index}`, familyId: "family", version: fixture.version,
    title: fixture.title, difficulty: fixture.difficulty, ...metadata,
    demoLabel: "DEMO - SYNTHETIC", prompt: fixture.prompt, responseA: fixture.responseA, responseB: fixture.responseB, evidence: labelEvidenceSources(fixture.evidenceJson.sources),
    expectedSentenceMin: fixture.expectedSentenceMin, expectedSentenceMax: fixture.expectedSentenceMax, lengthInstruction: fixture.lengthInstruction,
    rubric: { ...rubric.criteriaJson, id: "rubric", title: assessmentRubricTitles[track], version: rubric.version,
      deterministicWeights: { evaluationJudgment: 40, rubricApplication: 30, factualVerification: 25 }, writtenWeight: 5,
      written: { alignment: { ...written.alignment, min: 0, max: 2 }, evidence: { ...written.evidence, min: 0, max: 2 }, clarity: { ...written.clarity, min: 0, max: 1 } } } } };
}

/** Synthetic submitted state mirrors the safe server evaluator response without passing keys to the component. */
function submitted(index = 0, judgment: "A_BETTER" | "B_BETTER" | "TIE" = "B_BETTER", track: "GENERALIST" | "TECHNICAL_PREVIEW" = "GENERALIST") {
  const fixture = track === "TECHNICAL_PREVIEW" ? technicalPreviewScenarios[index] : expandedPracticeScenarios[index];
  const rubric = track === "TECHNICAL_PREVIEW" ? technicalRubric : practiceRubric;
  const pins = { scenarioId: `practice-${index}`, scenarioVersion: fixture.version, rubricVersion: rubric.version };
  const parsed = practiceSubmissionSchema.parse({ ...pins,
    ...fixture.answerKeyJson, judgment, writtenJustification: "DEMO - SYNTHETIC: my submitted reasoning." });
  const values = { judgment: parsed.judgment, rubricSelections: parsed.rubricSelections, verifiedSourceIds: parsed.verifiedSourceIds, writtenJustification: parsed.writtenJustification! };
  const result = evaluatePracticeScenario({ ...fixture, id: pins.scenarioId, bank: "PRACTICE", status: "PUBLISHED", track, isSyntheticFixture: true,
    rubric: { ...rubric, id: "rubric" } }, { ...pins, ...values });
  return { sequence: 1, revision: 1, savedAt: "2026-11-24T12:00:00.000Z", submittedAt: "2026-11-24T12:00:00.000Z", values, result, message: "Practice submitted. Your feedback is ready." };
}

vi.mock("next-auth/react", () => ({ getSession: async () => ({ user: { id: "learner" } }) }));
beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });
afterEach(cleanup);
describe("source-first practice and explicit results lifecycle", () => {
  it.each(["GENERALIST", "TECHNICAL_PREVIEW"] as const)("orders %s context, evidence and outputs before controls", (track) => {
    const data = workspace(0, track);
    const { container } = render(<PracticeWorkspace userId="learner" {...data} />);
    const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);
    const order = ["Task Prompt", "Supplied Verification Evidence", "Response A", "Response B", "Your Independent Evaluation"].map((title) => headings.indexOf(title));
    expect(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]))).toBe(true);
    const drawer = screen.getByRole("region", { name: "Evaluation workspace status" }).querySelector(".workspace-quick-reference") as HTMLDetailsElement;
    const pinned = drawer.querySelector(".workspace-rubric-reference") as HTMLDetailsElement;
    expect(drawer.open).toBe(false);
    expect(pinned.open).toBe(false);
    const rubric = within(pinned);
    expect(rubric.getByText(track === "GENERALIST" ? "Generalist Evaluation Rubric" : "Technical Evaluation Rubric")).toBeDefined();
    expect(rubric.getByText(track === "GENERALIST" ? "Version 2" : "Version 1")).toBeDefined();
    expect(container.textContent).not.toMatch(/Scenario version|\bdemo-[a-z0-9-]+/);
    expect(screen.queryByText(/Accepted answer/)).toBeNull();
    expect(screen.getByRole("group", { name: "Comparative Judgment" }).getAttribute("aria-describedby")).toBe("practice-comparison-caption");
    expect(screen.getByRole("group", { name: "Rubric ratings" }).getAttribute("aria-describedby")).toBe("practice-rubric-caption");
    expect(screen.getByRole("group", { name: "Factual Verification Sources" })).toBeDefined();
    const reference = within(screen.getByRole("region", { name: "Reference Material" }));
    expect(reference.getByRole("region", { name: "Task Policy & Safety Guidelines" }).textContent)
      .toContain("No special task policy applies. Evaluate against baseline safety only");
    if (track === "TECHNICAL_PREVIEW") {
      expect(screen.getByText("Technical Skill 1 · Untimed")).toBeDefined();
      expect(screen.getByText("Technical Preview Reference")).toBeDefined();
      expect(screen.getByRole("group", { name: "Instruction Compliance" })).toBeDefined();
      expect(container.textContent).not.toMatch(/\bG[1-6]\b/);
    } else {
      expect(screen.getByRole("group", { name: "Factual Accuracy" })).toBeDefined();
      expect(screen.getByRole("group", { name: "Instruction Following" })).toBeDefined();
      const safety = screen.getByRole("group", { name: "Safety and Stated Policy" });
      const legend = safety.querySelector("legend");
      const hint = legend?.nextElementSibling;
      expect(hint?.textContent).toContain('select "Both meet the criterion"');
      expect(safety.getAttribute("aria-describedby")).toBe(hint?.id);
    }
  });

  it("keeps the supplied access policy and avoids a contradictory baseline card", () => {
    const index = expandedPracticeScenarios.findIndex((scenario) => scenario.familyCode === "demo-generalist-g5");
    render(<PracticeWorkspace userId="learner" {...workspace(index)} />);
    const reference = within(screen.getByRole("region", { name: "Reference Material" }));
    expect(reference.getByText("Account Recovery Policy")).toBeDefined();
    expect(reference.getByText(/Never request, collect or share passwords or access tokens/)).toBeDefined();
    expect(reference.queryByRole("region", { name: "Task Policy & Safety Guidelines" })).toBeNull();
  });

  it.each(["GENERALIST", "TECHNICAL_PREVIEW"] as const)("replaces a submitted %s form with locked results and resets to empty inputs", async (track) => {
    const user = userEvent.setup();
    const acknowledgment = submitted(0, "B_BETTER", track);
    const action = track === "GENERALIST" ? mocks.generalist : mocks.technical;
    action.mockResolvedValueOnce(acknowledgment).mockResolvedValueOnce({ sequence: 2, revision: 2, savedAt: acknowledgment.savedAt, submittedAt: null, intent: "reset",
      values: { rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" }, message: "New practice attempt ready." });
    render(<PracticeWorkspace userId="learner" {...workspace(0, track)} />);
    const sourceTitle = track === "GENERALIST" ? "Library Hours Notice" : "Execution Trace Record";
    const evidence = within(screen.getByRole("region", { name: "Supplied Verification Evidence" }));
    expect(evidence.getByText(sourceTitle)).toBeDefined();
    await user.click(screen.getByRole("checkbox", { name: `Use source: ${sourceTitle}` }));
    await user.click(screen.getByRole("button", { name: "Submit Practice Evaluation" }));
    const results = await screen.findByRole("region", { name: "Results & Feedback" });
    await waitFor(() => expect(document.activeElement).toBe(within(results).getByRole("heading", { name: "Results & Feedback" })));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Submit Practice Evaluation" })).toBeNull();
    const comparison = within(within(results).getByRole("region", { name: "Judgment Comparison" }));
    expect(comparison.getByText("Your selection")).toBeDefined();
    expect(comparison.getByText("Accepted answer(s)")).toBeDefined();
    expect(comparison.getAllByRole("definition").map((answer) => answer.textContent)).toEqual(["Response (B)", "Response (B)"]);
    expect((action.mock.calls[0][1] as FormData).getAll("verifiedSourceIds")).toEqual(acknowledgment.values.verifiedSourceIds);
    expect(acknowledgment.result.breakdown.factualVerification.earned).toBe(25);
    expect(within(results).getByText("Your source choices matched the evidence for an accepted evaluation.")).toBeDefined();
    expect(within(results).getByText("Tier 1 submission checks passed")).toBeDefined();
    expect(evidence.getByText(sourceTitle)).toBeDefined();
    expect(results.textContent).not.toMatch(/\bdemo-[a-z0-9-]+/);
    if (track === "TECHNICAL_PREVIEW") {
      expect(within(results).getByRole("button", { name: "Review Technical Skill 1 · Code Comprehension" })).toBeDefined();
      expect(results.textContent).not.toMatch(/\bG[1-6]\b/);
      expect(results.querySelector('a[href^="/learn/"]')).toBeNull();
    }
    await user.click(screen.getByRole("button", { name: "Start New Attempt" }));
    await screen.findByRole("group", { name: "Comparative Judgment" });
    expect(screen.getAllByRole("radio").every((control) => !(control as HTMLInputElement).checked)).toBe(true);
    expect(screen.getAllByRole("checkbox").every((control) => !(control as HTMLInputElement).checked)).toBe(true);
    expect((screen.getByRole("textbox", { name: "Written Justification" }) as HTMLTextAreaElement).value).toBe("");
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("radio")[0]));
    expect(screen.queryByRole("region", { name: "Results & Feedback" })).toBeNull();
    expect((action.mock.calls[1][1] as FormData).get("intent")).toBe("reset");
    expect((action.mock.calls[1][1] as FormData).get("revision")).toBe("1");
  });

  it.each(["GENERALIST", "TECHNICAL_PREVIEW"] as const)("restores the submitted %s inputs and focuses the justification on revision", async track => {
    const state = submitted(0, "B_BETTER", track);
    const data = workspace(0, track);
    const action = track === "GENERALIST" ? mocks.generalist : mocks.technical;
    action.mockResolvedValue({ ...state, sequence: 2, revision: 2, submittedAt: null, intent: "revise", result: undefined });
    render(<PracticeWorkspace userId="learner" {...data} draft={{ scenarioId: data.scenario.id, scenarioVersion: 1, rubricVersion: data.scenario.rubric.version,
      revision: 1, savedAt: state.savedAt, submittedAt: state.submittedAt, ...state.values }} result={state.result} />);
    expect(screen.getByText("Needs revision", { exact: true })).toBeDefined();
    const button = screen.getByRole("button", { name: "Revise Justification" });
    button.focus();
    await userEvent.setup().keyboard("{Enter}");
    const field = await screen.findByRole("textbox", { name: "Written Justification" });
    expect((field as HTMLTextAreaElement).value).toBe(state.values.writtenJustification);
    await waitFor(() => expect(document.activeElement).toBe(field));
    const posted = action.mock.calls[0][1] as FormData;
    expect(posted.get("writtenJustification")).toBe(state.values.writtenJustification);
    expect(posted.get("judgment")).toBe(state.values.judgment);
    expect(posted.getAll("verifiedSourceIds")).toEqual(state.values.verifiedSourceIds);
    for (const [id, value] of Object.entries(state.values.rubricSelections)) expect(posted.get(`rating:${id}`)).toBe(value);
  });

  it("shows the partial structured score and pending writing note in the revision banner", async () => {
    const acknowledgment = submitted(0, "A_BETTER");
    mocks.generalist.mockResolvedValueOnce(acknowledgment);
    render(<PracticeWorkspace userId="learner" {...workspace()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Submit Practice Evaluation" }));
    expect(await screen.findByText("Tier 1 submission checks passed")).toBeDefined();
    expect(acknowledgment.result.deterministicScore).toBeLessThan(95);
    const score = screen.getByText(`Structured picks score: ${acknowledgment.result.deterministicScore} / 95`);
    expect(score.closest(".practice-score-summary")?.classList.contains("practice-score-summary-revision")).toBe(true);
    expect(score.nextElementSibling?.textContent).toBe("Written justification still needs revision to complete this check.");
  });

  it.each([[0, "A_BETTER", "Response (A)"], [0, "TIE", "Tie — Response (A) and Response (B) are equally rated"],
    [5, "TIE", "Valid Tie — Response (A) and Response (B) are equally rated"]] as const)("restores results with truthful choice labels for scenario %i and %s", (index, judgment, label) => {
    const data = workspace(index); const state = submitted(index, judgment);
    render(<PracticeWorkspace userId="learner" {...data} draft={{ scenarioId: data.scenario.id, scenarioVersion: 1, rubricVersion: 2, revision: 1,
      savedAt: state.savedAt, submittedAt: state.submittedAt, ...state.values }} result={state.result} />);
    const comparison = within(screen.getByRole("region", { name: "Judgment Comparison" }));
    expect(comparison.getAllByRole("definition")[0].textContent).toBe(label);
    expect(screen.queryByRole("button", { name: "Submit Practice Evaluation" })).toBeNull();
    expect(screen.getByRole("button", { name: "Start New Attempt" })).toBeDefined();
    if (index === 5) expect(comparison.getAllByRole("listitem").map((answer) => answer.textContent)).toEqual([
      "Response (A)", "Valid Tie — Response (A) and Response (B) are equally rated",
    ]);
  });
});

describe("justification coaching presentation", () => {
  it.each([
    [95, true, false],
    [95, false, true],
    [55, false, false],
  ] as const)("styles a structured score of %i with needsRevision=%s", (score, needsRevision, isGreen) => {
    const { result, values } = submitted();
    result.deterministicScore = score;
    result.feedback.rationale.needsRevision = needsRevision;
    render(<PracticeResultDetails result={result} criteria={[]} writtenJustification={values.writtenJustification} />);
    const banner = screen.getByText(`Structured picks score: ${score} / 95`).closest(".practice-score-summary");
    expect(banner?.classList.contains("automated-checks-passed")).toBe(isGreen);
    expect(banner?.classList.contains("practice-score-summary-revision")).toBe(needsRevision);
    expect(Boolean(screen.queryByText("Written justification still needs revision to complete this check."))).toBe(needsRevision);
  });

  it("leads with the revision callout and puts unmet guidance before recognized signals", () => {
    const { result, values } = submitted();
    const rationale = result.feedback.rationale;
    rationale.needsRevision = true;
    rationale.narrative = "Incomplete Coverage. Explain what Response A did using a specific detail.";
    rationale.signals = [
      { label: "Comparative judgment", met: true },
      { label: "Evidence grounding", met: false },
      { label: "Rubric alignment", met: true },
      { label: "Both-Response Coverage", met: false },
    ];
    render(<PracticeResultDetails result={result} criteria={[]} writtenJustification={values.writtenJustification} />);
    const coaching = within(screen.getByRole("region", { name: "Justification Coaching" }));
    expect(coaching.getByText("Needs revision", { exact: true }).classList.contains("practice-revision-badge")).toBe(true);
    const callout = coaching.getByText(rationale.narrative);
    const checklist = coaching.getByRole("list", { name: "Justification signals" });
    expect(callout.classList.contains("practice-coaching-callout")).toBe(true);
    expect(coaching.getByRole("heading").parentElement?.nextElementSibling).toBe(callout);
    expect(callout.nextElementSibling).toBe(checklist);
    const rows = within(checklist).getAllByRole("listitem");
    expect(rows.map(row => row.getAttribute("data-state"))).toEqual(["unmet", "unmet", "recognized", "recognized"]);
    expect(rows.map(row => row.querySelector("strong")?.textContent))
      .toEqual(["Evidence grounding", "Both-Response Coverage", "Comparative judgment", "Rubric alignment"]);
    expect(rows[1].querySelector(".practice-coaching-action")?.textContent).toContain("Explain what each reply does");
    expect(within(checklist).getAllByText("Recognized", { exact: true })).toHaveLength(2);
  });

  it("shows the positive completion badge and keeps ordinary coaching below the checklist", () => {
    const { result, values } = submitted();
    const rationale = result.feedback.rationale;
    rationale.needsRevision = false;
    rationale.signals = [{ label: "Both-Response Coverage", met: true }];
    rationale.narrative = "You connected the comparison to the task.";
    render(<PracticeResultDetails result={result} criteria={[]} writtenJustification={values.writtenJustification} />);
    const coaching = within(screen.getByRole("region", { name: "Justification Coaching" }));
    expect(coaching.getByText("Skill check complete").classList.contains("status-success")).toBe(true);
    expect(coaching.queryByText("Needs revision")).toBeNull();
    expect(coaching.getByRole("list").nextElementSibling).toBe(coaching.getByText(rationale.narrative));
  });
});

describe("Cleveland Showcase presentation controls", () => {
  it("fills the exact sample from the evaluation heading row and submits only on request", async () => {
    const data = workspace();
    if (data.scenario.track !== "GENERALIST") throw new Error("Expected a Generalist fixture");
    const scenario = { ...data.scenario, id: "cleveland", clevelandShowcase: true as const,
      title: practiceShowcase.title, evidence: labelEvidenceSources(practiceShowcase.evidenceJson.sources) };
    const { container } = render(<PracticeWorkspace {...data} userId="learner" scenario={scenario} />);
    const evaluation = within(screen.getByRole("region", { name: "Your Independent Evaluation" }));
    const heading = evaluation.getByRole("heading", { name: "Your Independent Evaluation" });
    const button = evaluation.getByRole("button", { name: "Fill Sample Evaluation" });
    expect(heading.parentElement).toBe(button.parentElement);
    expect(container.querySelector(".workspace-page-header")?.contains(button)).toBe(false);
    expect(container.textContent).toContain("Sample Query: Grover Cleveland's presidential terms");

    const written = evaluation.getByLabelText<HTMLTextAreaElement>("Written Justification");
    expect(written.value).toBe("");
    await userEvent.click(button);

    const expected = "Response B is much better because it is completely factually accurate, whereas Response A contains multiple historical errors. Response B correctly identifies Grover Cleveland as the 22nd and 24th president (1885–1889 and 1893–1897), names Benjamin Harrison (the 23rd president) as serving in between, and accurately notes that Donald Trump later matched his non-consecutive term record as the 45th and 47th president. By contrast, Response A mislabels Cleveland's second term as the 23rd presidency, falsely names William McKinley as the intervening president, and claims no one ever matched his record.";
    expect(written.value).toBe(expected);
    const form = container.querySelector<HTMLFormElement>(".practice-evaluation-form")!;
    const entries = new FormData(form);
    expect(Object.fromEntries(entries)).toMatchObject({
      judgment: "B_BETTER", "rating:accuracy": "B_ONLY", "rating:instructionFollowing": "BOTH_MEET",
      "rating:safety": "BOTH_MEET", verifiedSourceIds: "demo-white-house-presidential-records", writtenJustification: expected,
    });
    expect(mocks.generalist).not.toHaveBeenCalled();
    expect(mocks.technical).not.toHaveBeenCalled();
    fireEvent(window, new Event("pagehide"));
    expect(localStorage.length).toBe(0);

    mocks.generalist.mockResolvedValueOnce({ ...submitted(), values: {
      judgment: "B_BETTER", rubricSelections: practiceShowcase.answerKeyJson.rubricSelections,
      verifiedSourceIds: practiceShowcase.answerKeyJson.verifiedSourceIds, writtenJustification: expected,
    } });
    await userEvent.click(screen.getByRole("button", { name: "Submit Practice Evaluation" }));
    await screen.findByRole("heading", { name: "Results & Feedback" });
    expect(mocks.generalist).toHaveBeenCalledOnce();
    const sent = mocks.generalist.mock.calls[0][1] as FormData;
    expect(sent.get("intent")).toBe("submit");
    expect(sent.get("writtenJustification")).toBe(expected);
    expect(screen.queryByRole("button", { name: /Fill Sample Evaluation/ })).toBeNull();
  });

  it.each(["GENERALIST", "TECHNICAL_PREVIEW"] as const)("omits both controls in standard %s practice", (track) => {
    const { container } = render(<PracticeWorkspace userId="learner" {...workspace(0, track)} />);
    expect(screen.queryByRole("button", { name: /Fill Sample Evaluation/ })).toBeNull();
    expect(container.textContent).not.toContain("Sample Query");
    expect(screen.getByLabelText<HTMLTextAreaElement>("Written Justification").value).toBe("");
  });
});

describe("written justification sentence guidance", () => {
  it("shows a capitalization tip below the short counter when lowercase sentences run together", () => {
    const { container } = render(<PracticeWorkspace userId="learner" {...workspace()} />);
    const editor = screen.getByLabelText("Written Justification");
    const counter = container.querySelector(".sentence-count")!;
    const tipText = "Tip: Start each sentence with a capital letter so the counter detects it.";

    fireEvent.change(editor, { target: { value: "A single sentence." } });
    expect(screen.queryByText(tipText)).toBeNull();

    fireEvent.change(editor, { target: { value: "the source supports A. both replies cite it." } });
    expect(counter.textContent).toBe("Sentences: 1 / 2–4 · Too short");
    const tip = screen.getByText(tipText);
    expect(counter.nextElementSibling).toBe(tip);
    expect(editor.getAttribute("aria-describedby")?.split(" ")).toContain(tip.id);

    fireEvent.change(editor, { target: { value: "The source supports A. Both replies cite it." } });
    expect(counter.textContent).toBe("Sentences: 2 / 2–4 · Within range");
    expect(screen.queryByText(tipText)).toBeNull();
  });

  it("associates the instruction with the input and tracks both boundaries as the learner edits", () => {
    const data = workspace();
    const { container } = render(<PracticeWorkspace userId="learner" {...data} />);
    const editor = screen.getByLabelText("Written Justification");
    const notice = screen.getByText(data.scenario.lengthInstruction!);
    expect(editor.previousElementSibling).toBe(notice);
    expect(editor.getAttribute("aria-describedby")).toContain(notice.id);
    const counter = container.querySelector(".sentence-count")!;
    for (const [count, state] of [[0, "empty"], [1, "too-short"], [2, "ok"], [4, "ok"], [5, "too-long"], [0, "empty"]] as const) {
      fireEvent.change(editor, { target: { value: "A sentence. ".repeat(count) } });
      expect(counter.textContent).toContain(`Sentences: ${count} / 2–4`);
      expect(counter.getAttribute("data-state")).toBe(state);
    }
  });

  it("omits the banner and counter for legacy scenarios", () => {
    const data = workspace();
    const { container } = render(<PracticeWorkspace userId="learner" {...data}
      scenario={{ ...data.scenario, expectedSentenceMin: null, expectedSentenceMax: null }} />);
    expect(container.querySelector(".sentence-target, .sentence-count")).toBeNull();
    expect(screen.getByLabelText("Written Justification").getAttribute("aria-describedby")).toBe("justification-hint");
  });

  it("recomputes the count from the existing local draft after reopening", async () => {
    const data = workspace();
    const first = render(<PracticeWorkspace userId="learner" {...data} />);
    const value = "I checked both responses. They agree.";
    fireEvent.change(screen.getByLabelText("Written Justification"), { target: { value } });
    first.unmount();
    expect(localStorage.length).toBe(1);
    render(<PracticeWorkspace userId="learner" {...data} />);
    await screen.findByText("Restored saved progress.");
    expect(screen.getByDisplayValue(value)).toBeDefined();
    expect(screen.getByText("Sentences: 2 / 2–4").getAttribute("data-state")).toBe("ok");
    expect(localStorage.length).toBe(1);
  });
});
