import { beforeEach, describe, expect, it, vi } from "vitest";
import { updatePractice, updateTechnicalPreview } from "./actions";
import type { PracticeFormState } from "./form-state";
import { evaluationJustificationLimit } from "../../lib/evaluation-input";
import { PracticeEvaluationError } from "../../server/domain/practice-scoring";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), coach: vi.fn(), load: vi.fn(), save: vi.fn(), revalidate: vi.fn() }));
vi.mock("../../server/practice/narrative", () => ({ phrasePracticeCoaching: mocks.coach }));
vi.mock("server-only", () => ({}));
vi.mock("../../lib/auth", () => ({ requireCandidate: mocks.guard }));
vi.mock("../../lib/prisma", () => ({ prisma: "TEST_DB" }));
vi.mock("../../server/practice/service", () => ({ loadPracticeScenario: mocks.load }));
vi.mock("../../server/practice/workspace", async (original) => ({ ...await original<typeof import("../../server/practice/workspace")>(), saveOrSubmitPractice: mocks.save }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));

const initial: PracticeFormState = { sequence: 0, revision: 0, savedAt: null, submittedAt: null, message: "No draft", values: { rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" } };

/** Build only synthetic posted values; account identity and scores are deliberately forged to test allowlisting. */
function form(intent: string) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ scenarioId: "practice-id", scenarioVersion: "1", rubricVersion: "2", revision: "0", intent,
    candidateId: "another-user", deterministicScore: "100", scratchpad: "PRIVATE_NOTES" })) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.guard.mockResolvedValue({ id: "guarded-candidate" });
  mocks.load.mockResolvedValue({ rubric: { practice: { criteria: [{ id: "accuracy" }] } } });
  mocks.save.mockResolvedValue({ revision: 1, savedAt: "2026-11-20T15:00:00.000Z", submittedAt: null, result: null });
});

describe("practice Server Action security and state", () => {
  it("allows unanswered draft saves using session ownership and only server-confirmed timestamps", async () => {
    const result = await updatePractice(initial, form("save"));
    expect(mocks.save).toHaveBeenCalledWith("TEST_DB", "guarded-candidate", { scenarioId: "practice-id", scenarioVersion: 1, rubricVersion: 2, revision: 0, judgment: undefined, rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" }, false, "GENERALIST");
    expect(result).toMatchObject({ revision: 1, savedAt: "2026-11-20T15:00:00.000Z", submittedAt: null });
    expect(JSON.stringify(mocks.save.mock.calls)).not.toContain("PRIVATE_NOTES");
    expect(mocks.revalidate).toHaveBeenCalledWith("/dashboard");
  });

  it("associates missing submission controls with fields while preserving partial work", async () => {
    const data = form("submit"); data.set("writtenJustification", "  ");
    const result = await updatePractice(initial, data);
    expect(Object.keys(result.fieldErrors!)).toEqual(["judgment", "rating:accuracy", "writtenJustification"]);
    expect(result.values.writtenJustification).toBe("  ");
    expect(result.savedAt).toBeNull();
    expect(result.inputIssue).toBe("comparison-required");
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("identifies length and allowed-choice stops without returning raw parser or grading detail", async () => {
    const data = form("submit");
    data.set("judgment", "TIE"); data.set("rating:accuracy", "BOTH_MEET");
    data.set("writtenJustification", "a".repeat(evaluationJustificationLimit + 1));
    expect(await updatePractice(initial, data)).toMatchObject({ inputIssue: "length", submittedAt: null });
    expect(mocks.save).not.toHaveBeenCalled();
    data.set("writtenJustification", "DEMO - SYNTHETIC: the supplied evidence supports this comparison.");
    data.set("verifiedSourceIds", "unsupported-source");
    mocks.save.mockRejectedValueOnce(new PracticeEvaluationError("INVALID_SUBMISSION", "unsupported-choice"));
    const result = await updateTechnicalPreview(initial, data);
    expect(result).toMatchObject({ inputIssue: "unsupported-choice", submittedAt: null });
    expect(result.error).not.toContain("INVALID_SUBMISSION");
    expect(result.result).toBeUndefined();
  });

  it("passes varied prose verbatim for review rather than scoring its wording", async () => {
    const data = form("submit"); data.set("judgment", "TIE"); data.set("rating:accuracy", "BOTH_MEET");
    const prose = "DEMO - SYNTHETIC: Both answers meet the supplied rubric; my phrasing is independent.";
    data.set("writtenJustification", prose);
    const result = await updatePractice(initial, data);
    expect(mocks.save.mock.calls[0][2].writtenJustification).toBe(prose);
    expect(mocks.save.mock.calls[0][3]).toBe(true);
    expect(result.values.writtenJustification).toBe(prose);
  });

  it("fails before data access for an unauthorized role and sanitizes internal errors", async () => {
    mocks.guard.mockRejectedValueOnce(new Error("Forbidden"));
    await expect(updatePractice(initial, form("save"))).rejects.toThrow("Forbidden");
    expect(mocks.load).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    mocks.save.mockRejectedValue(new Error("SECRET_DATABASE_CONNECTION_AND_KEYS"));
    const result = await updatePractice(initial, form("save"));
    expect(result.error).toContain("Practice could not be saved");
    expect(JSON.stringify(result)).not.toContain("SECRET_");
    expect(result.revision).toBe(0);
  });

  it("fixes each action's track on the server, ignoring forged track and credential fields", async () => {
    const data = form("save"); data.set("track", "GENERALIST"); data.set("passed", "true"); data.set("mode", "CAPSTONE");
    await updateTechnicalPreview(initial, data);
    expect(mocks.load).toHaveBeenCalledWith("TEST_DB", "guarded-candidate", "practice-id", "TECHNICAL_PREVIEW");
    expect(mocks.save.mock.calls[0][4]).toBe("TECHNICAL_PREVIEW");
    expect(mocks.save.mock.calls[0][2]).not.toHaveProperty("track");
    expect(mocks.save.mock.calls[0][2]).not.toHaveProperty("passed");
    mocks.guard.mockRejectedValue(new Error("Forbidden"));
    mocks.load.mockClear(); mocks.save.mockClear();
    await expect(updateTechnicalPreview(initial, data)).rejects.toThrow("Forbidden");
    expect(mocks.load).not.toHaveBeenCalled(); expect(mocks.save).not.toHaveBeenCalled();
  });

  it.each([[updatePractice, "GENERALIST"], [updateTechnicalPreview, "TECHNICAL_PREVIEW"]] as const)("persists an explicit empty reset using the acknowledged revision and fixed track %s", async (action, track) => {
    const data = form("reset"); data.set("revision", "4"); data.set("judgment", "A_BETTER"); data.set("writtenJustification", "Old text must not return");
    const result = await action({ ...initial, submittedAt: "2026-11-20T15:00:00.000Z" }, data);
    expect(mocks.save).toHaveBeenCalledWith("TEST_DB", "guarded-candidate", expect.objectContaining({ revision: 4, judgment: undefined, rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" }), false, track);
    expect(result).toMatchObject({ intent: "reset", submittedAt: null, values: { judgment: undefined, rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" } });
    expect(result.result).toBeUndefined();
  });

  it("keeps a failed reset locked with its prior feedback and revision", async () => {
    const previous = { ...initial, revision: 4, submittedAt: "2026-11-20T15:00:00.000Z", values: { ...initial.values, writtenJustification: "Submitted reasoning" } };
    mocks.save.mockRejectedValue(new Error("Internal error"));
    const result = await updatePractice(previous, form("reset"));
    expect(result).toMatchObject({ revision: 4, submittedAt: previous.submittedAt, values: previous.values });
    expect(result.error).toBeDefined();
  });
});

describe("practice sentence targets", () => {
  function evaluation(count: number, intent = "submit") {
    const data = form(intent);
    data.set("judgment", "TIE");
    data.set("rating:accuracy", "BOTH_MEET");
    data.set("writtenJustification", "Both match the evidence. ".repeat(count));
    data.set("expectedSentenceMin", "0");
    data.set("expectedSentenceMax", "99");
    return data;
  }

  beforeEach(() => {
    mocks.load.mockResolvedValue({ expectedSentenceMin: 2, expectedSentenceMax: 4,
      rubric: { practice: { criteria: [{ id: "accuracy" }] } } });
  });

  it.each([0, 1, 5])("keeps %i sentences editable without an attempt or practiceFailureCount write", async (count) => {
    const data = evaluation(count);
    const result = await updatePractice(initial, data);
    expect(result).toMatchObject({ inputIssue: "sentence-count", submittedAt: null, revision: 0,
      values: { judgment: "TIE", rubricSelections: { accuracy: "BOTH_MEET" }, writtenJustification: data.get("writtenJustification") } });
    expect(result.fieldErrors?.writtenJustification).toContain(`${count} sentence`);
    expect(result.fieldErrors?.writtenJustification).toContain("2–4");
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.coach).not.toHaveBeenCalled();
  });

  it.each([2, 4])("accepts the %i-sentence boundary and phrases successful feedback", async count => {
    mocks.save.mockResolvedValue({ revision: 1, submittedAt: "2026-12-17T00:00:00Z",
      result: { feedback: { rationale: { needsRevision: false, narrative: "Local" } } } });
    mocks.coach.mockResolvedValue("Coached");
    const result = await updatePractice(initial, evaluation(count));
    expect(result.result?.feedback.rationale.narrative).toBe("Coached");
    expect(mocks.coach).toHaveBeenCalledOnce();
  });

  it("saves short drafts without grading", async () => {
    await updatePractice(initial, evaluation(1, "save"));
    expect(mocks.save).toHaveBeenCalledWith("TEST_DB", "guarded-candidate",
      expect.objectContaining({ writtenJustification: "Both match the evidence. " }), false, "GENERALIST");
    expect(mocks.coach).not.toHaveBeenCalled();
  });

  it("keeps deterministic revision feedback local even for in-range submissions", async () => {
    mocks.save.mockResolvedValue({ revision: 1, submittedAt: "2026-12-17T00:00:00Z",
      result: { feedback: { rationale: { needsRevision: true, narrative: "Local" } } } });
    const result = await updateTechnicalPreview(initial, evaluation(2));
    expect(result.result?.feedback.rationale).toMatchObject({ needsRevision: true, narrative: "Local" });
    expect(mocks.coach).not.toHaveBeenCalled();
  });
});
