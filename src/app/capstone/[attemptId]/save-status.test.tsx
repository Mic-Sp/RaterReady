// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapstoneExam } from "./workspace";
import { CapstoneSaveStatus } from "./save-status";
import type { CapstoneMutationResult, CapstoneWorkspace } from "../../../server/capstone/workspace";

const mocks = vi.hoisted(() => ({ autosave: vi.fn(), sync: vi.fn(), submit: vi.fn(), session: vi.fn(), replace: vi.fn() }));
vi.mock("../workspace-actions", () => ({ autosaveCapstoneAction: mocks.autosave, syncCapstoneClockAction: mocks.sync, submitCapstoneExamAction: mocks.submit }));
vi.mock("next-auth/react", () => ({ getSession: mocks.session }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("../../credentials/actions", () => ({ updateCredentialSharingAction: vi.fn() }));
vi.mock("../../appeals/actions", () => ({ submitAppealAction: vi.fn() }));
const initial: CapstoneWorkspace = { snapshot: { id: "attempt", status: "IN_PROGRESS", revision: 0,
  serverNow: "2026-11-24T12:00:00.000Z", startedAt: "2026-11-24T12:00:00.000Z", expiresAt: "2026-11-24T13:00:00.000Z",
  savedAt: null, submittedAt: null, deterministicScore: null, blueprintVersion: 1, scoringPolicyVersion: 1 },
  slots: Array.from({ length: 6 }, (_, index) => ({ position: index + 1, competency: "G1", title: "DEMO - SYNTHETIC task", writtenPrompt: "Use the evidence.", scenarioVersion: 1,
    prompt: "Task context", responseA: "Output A", responseB: "Output B", evidence: [{ id: "demo-private-record", text: "Supplied policy and evidence", title: "Reference Record 1" }],
    expectedSentenceMin: null, expectedSentenceMax: null, lengthInstruction: null,
    rubric: { title: "Qualification Exam Rubric", version: 1, criteria: [],
      deterministicWeights: { evaluationJudgment: 40, rubricApplication: 30, factualVerification: 25 }, writtenWeight: 5 },
    draft: { position: index + 1, rubricSelections: {}, verifiedSourceIds: [], writtenJustification: "" } })) };
beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.resetAllMocks(); HTMLElement.prototype.scrollIntoView = vi.fn(); mocks.sync.mockResolvedValue(initial.snapshot); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("source-first Generalist Qualification Exam and truthful live save confirmation", () => {
  it("orders the task, full-width evidence and A/B outputs before the form", () => {
    const { container } = render(<CapstoneExam userId="learner" initial={initial} />);
    expect(container.innerHTML).not.toMatch(/\bForm\s+[AB]\b|unused scenario sets/i);
    expect(container.textContent).not.toMatch(/Fill Sample Evaluation|Sample Query/);
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Written Justification for Question 1" }).value).toBe("");
    const headings = screen.getAllByRole("heading").map((heading) => heading.textContent);
    const order = ["Task Prompt", "Supplied Verification Evidence", "Response A", "Response B"].map((title) => headings.indexOf(title));
    expect(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]))).toBe(true);
    const responseB = screen.getByRole("heading", { name: "Response B" });
    expect(responseB.compareDocumentPosition(screen.getByRole("form", { name: "Question 1 evaluation" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const drawer = screen.getByRole("region", { name: "Evaluation workspace status" }).querySelector(".workspace-quick-reference") as HTMLDetailsElement;
    const rubric = drawer.querySelector(".workspace-rubric-reference") as HTMLDetailsElement;
    expect(drawer.open).toBe(false);
    expect(rubric.open).toBe(false);
    expect(rubric.textContent).toContain("Qualification Exam Rubric Version 1");
    expect(rubric.textContent).toContain("Written Justification: 5 points");
    expect(screen.getByRole("region", { name: "Supplied Verification Evidence" }).textContent).toContain("Reference Record 1");
    expect((screen.getByRole("checkbox", { name: "Use source: Reference Record 1" }) as HTMLInputElement).value).toBe("demo-private-record");
    expect(container.textContent).not.toMatch(/Scenario version|\bdemo-[a-z0-9-]+/);
  });

  it("announces debounced and manual saves only after server acknowledgment and withdraws the saved state on new edits", async () => {
    let acknowledge!: (value: CapstoneMutationResult) => void;
    mocks.autosave.mockImplementation(() => new Promise((resolve) => { acknowledge = resolve; }));
    render(<CapstoneExam userId="learner" initial={initial} />);
    const status = screen.getByRole("status", { name: "Qualification Exam save status" });
    const input = screen.getByRole("textbox", { name: "Written Justification for Question 1" });
    fireEvent.change(input, { target: { value: "DEMO - SYNTHETIC: independent reasoning" } });
    expect(status.getAttribute("data-save-state")).toBe("unsaved");
    await act(async () => { await vi.advanceTimersByTimeAsync(750); });
    expect(status.getAttribute("data-save-state")).toBe("saving");
    expect(status.textContent).not.toContain("Saved to server at");
    const first = { ...initial.snapshot, revision: 1, savedAt: "2026-11-24T12:00:05.000Z" };
    await act(async () => { acknowledge({ ok: true, code: "SAVED", snapshot: first }); });
    expect(status.getAttribute("data-save-state")).toBe("saved");
    expect(status.textContent).toContain("Saved to server at 12:00:05 UTC");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(document.querySelectorAll('.capstone-save-status[aria-live="polite"]').length).toBe(1);
    const inline = screen.getByRole("form", { name: "Question 1 evaluation" }).querySelector(".capstone-save-status")!;
    expect(inline.textContent).toContain("Saved to server at 12:00:05 UTC");
    expect(inline.hasAttribute("aria-live")).toBe(false);
    expect(status.querySelector("time")?.dateTime).toBe(first.savedAt);
    fireEvent.change(input, { target: { value: "DEMO - SYNTHETIC: revised reasoning" } });
    expect(status.getAttribute("data-save-state")).toBe("unsaved");
    expect(status.textContent).not.toContain("Saved to server at");
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    expect(status.getAttribute("data-save-state")).toBe("saving");
    await act(async () => { acknowledge({ ok: true, code: "SAVED", snapshot: { ...first, revision: 2, savedAt: "2026-11-24T12:00:09.000Z" } }); });
    expect(status.textContent).toContain("Saved to server at 12:00:09 UTC");
    expect(inline.textContent).toContain("Saved to server at 12:00:09 UTC");
    expect(status.textContent).toContain("revision 2");
    expect(mocks.autosave).toHaveBeenCalledTimes(2);
  });

  it.each([{ dirty: true }, { saving: true }, { blocked: "CONFLICT" as const }, { clockError: true }])("does not present historical saves as current success when %j", (patch) => {
    render(<CapstoneSaveStatus session={{ current: { ...initial.snapshot, revision: 1, savedAt: "2026-11-24T12:00:05.000Z" }, dirty: false, saving: false, blocked: null, clockError: false, message: "Check saved work.", ...patch }} />);
    const status = screen.getByRole("status", { name: "Qualification Exam save status" });
    expect(status.getAttribute("data-save-state")).not.toBe("saved");
    expect(status.textContent).not.toContain("Saved to server at");
    expect(status.textContent).toContain("Last server-confirmed save:");
  });
});

/** Open the confirmation card with a complete, server-saved attempt. */
async function confirmSavedExam() {
  const saved: CapstoneWorkspace = {
    snapshot: { ...initial.snapshot, revision: 1, savedAt: initial.snapshot.serverNow },
    slots: initial.slots.map((slot) => ({ ...slot, draft: { ...slot.draft, judgment: "TIE",
      verifiedSourceIds: ["demo-private-record"], writtenJustification: "DEMO - SYNTHETIC: I checked the source." } })),
  };
  mocks.sync.mockResolvedValue(saved.snapshot);
  render(<CapstoneExam userId="demo-marcus" initial={saved} />);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Review Final Submission" })); });
  const card = within(screen.getByRole("region", { name: "Confirm Final Submission" }));
  fireEvent.click(card.getByRole("checkbox"));
  return { card, saved };
}

describe("confirmed exam submission", () => {
  beforeEach(() => { mocks.session.mockResolvedValue({ user: { id: "demo-marcus" } }); });

  it("submits and opens the locked result even when a second client session refresh would fail", async () => {
    mocks.session.mockResolvedValueOnce({ user: { id: "demo-marcus" } }).mockRejectedValue(new Error("Session endpoint unavailable"));
    const { card, saved } = await confirmSavedExam();
    const snapshot = { ...saved.snapshot, revision: 2, status: "PENDING_REVIEW", submittedAt: saved.snapshot.serverNow };
    mocks.submit.mockResolvedValue({ ok: true, code: "SUBMITTED", snapshot });
    mocks.sync.mockResolvedValue(null);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check Server Status" })); });
    expect((card.getByRole("button", { name: "Submit Qualification Exam" }) as HTMLButtonElement).disabled).toBe(false);

    await act(async () => { fireEvent.click(card.getByRole("button", { name: "Submit Qualification Exam" })); });

    expect(mocks.submit).toHaveBeenCalledWith({
      attemptId: "attempt", revision: 1, confirmed: true,
      integrity: expect.objectContaining({ tabSwitchCount: 0, idleMs: 0 }),
    });
    expect(mocks.session).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: /Submitted — Responses Locked/ })).toBe(document.activeElement);
    expect(mocks.replace).toHaveBeenCalledWith("/capstone/attempt?notice=submitted", { scroll: false });
  });

  it("shows a server validation failure beside the confirmation controls", async () => {
    const { card } = await confirmSavedExam();
    mocks.submit.mockResolvedValue({ ok: false, code: "CONFIRMATION", snapshot: null });
    await act(async () => { fireEvent.click(card.getByRole("button", { name: "Submit Qualification Exam" })); });
    expect(card.getByRole("alert").textContent).toContain("Explicit final-submission confirmation is required.");
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("keeps the incomplete-response error visible beside the submission controls", async () => {
    const { card, saved } = await confirmSavedExam();
    mocks.submit.mockResolvedValue({ ok: false, code: "INCOMPLETE", snapshot: saved.snapshot, incompletePositions: [2] });
    await act(async () => { fireEvent.click(card.getByRole("button", { name: "Submit Qualification Exam" })); });
    const submission = within(screen.getByRole("region", { name: "Final Submission" }));
    expect(submission.getByRole("alert").textContent).toContain("Complete the remaining required fields");
    expect(screen.getByRole("heading", { name: "Question 2" })).toBeTruthy();
  });

  it("shows a safe error near confirmation even if recovery cannot complete", async () => {
    const { card } = await confirmSavedExam();
    mocks.submit.mockRejectedValue(new Error("PRIVATE_DATABASE_ERROR"));
    mocks.session.mockImplementation(() => new Promise(() => {}));
    await act(async () => { fireEvent.click(card.getByRole("button", { name: "Submit Qualification Exam" })); });
    expect(card.getByRole("alert").textContent).toContain("Submission confirmation is unavailable.");
    expect(card.queryByText(/PRIVATE_DATABASE_ERROR/)).toBeNull();
    expect((card.getByRole("button", { name: "Submit Qualification Exam" }) as HTMLButtonElement).disabled).toBe(false);
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
