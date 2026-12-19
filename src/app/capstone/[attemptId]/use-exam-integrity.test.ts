// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isCaptureShortcut, useExamIntegrity } from "./use-exam-integrity";

it("matches capture and print without intercepting ordinary editing or navigation", () => {
  for (const init of [{ key: "PrintScreen" }, { key: "p", ctrlKey: true }, { key: "P", metaKey: true },
    ...["3", "4", "5"].map((key) => ({ key, metaKey: true, shiftKey: true })),
    { key: "$", code: "Digit4", metaKey: true, shiftKey: true }]) {
    expect(isCaptureShortcut(new KeyboardEvent("keydown", init))).toBe(true);
  }
  for (const key of ["Tab", "ArrowLeft", "Backspace", "p", "3", "c", "v"]) {
    expect(isCaptureShortcut(new KeyboardEvent("keydown", { key }))).toBe(false);
  }
});

/** Mount the hook with an attached exam ref and control the clock and document state independently. */
function mountExam() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  const visibilityState = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const hasFocus = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const fetchCheckpoint = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchCheckpoint);
  let checkpoint: ReturnType<typeof useExamIntegrity>["integrityCheckpoint"] | undefined;
  function Exam() {
    const { exam, integrityCheckpoint } = useExamIntegrity("attempt", true);
    checkpoint = integrityCheckpoint;
    return createElement("section", { ref: exam }, createElement("textarea", { "aria-label": "Response" }));
  }
  const { getByRole } = render(createElement(Exam));
  return {
    snapshot: () => checkpoint?.(),
    response: getByRole("textbox", { name: "Response" }),
    fetchCheckpoint,
    advance: (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); }),
    setVisibility(state: DocumentVisibilityState) {
      visibilityState.mockReturnValue(state);
      fireEvent(document, new Event("visibilitychange"));
    },
    setFocus(focused: boolean) {
      hasFocus.mockReturnValue(focused);
      fireEvent(window, new Event(focused ? "focus" : "blur"));
    },
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("exam integrity checkpoints", () => {
  it("counts transitions into hidden separately from blur and ignores repeated hidden events", () => {
    const exam = mountExam();
    exam.setFocus(false);
    expect(exam.snapshot()).toMatchObject({ focusLossCount: 1, tabSwitchCount: 0 });
    exam.setVisibility("hidden");
    exam.setVisibility("hidden");
    expect(exam.snapshot()).toMatchObject({ focusLossCount: 1, tabSwitchCount: 1 });
    exam.setVisibility("visible");
    exam.setFocus(true);
    exam.setVisibility("hidden");
    expect(exam.snapshot()).toMatchObject({ focusLossCount: 2, tabSwitchCount: 2 });
  });

  it.each(["keydown", "pointerdown", "scroll", "input"] as const)(
    "starts idle time after 60 seconds and resets the inactivity window on %s",
    async (event) => {
      const exam = mountExam();
      await exam.advance(60_000);
      expect(exam.snapshot()?.idleMs).toBe(0);
      await exam.advance(5_000);
      expect(exam.snapshot()?.idleMs).toBe(5_000);
      fireEvent(exam.response, event === "keydown" ? new KeyboardEvent(event, { key: "a" }) : new Event(event));
      await exam.advance(60_000);
      expect(exam.snapshot()?.idleMs).toBe(5_000);
      await exam.advance(2_000);
      expect(exam.snapshot()?.idleMs).toBe(7_000);
    },
  );

  it.each(["blur", "hidden", "pagehide"] as const)("suspends idle time on %s and starts a fresh window on return", async (event) => {
    const exam = mountExam();
    await exam.advance(65_000);
    if (event === "blur") exam.setFocus(false);
    else if (event === "hidden") exam.setVisibility("hidden");
    else fireEvent(window, new Event("pagehide"));

    await exam.advance(90_000);
    expect(exam.snapshot()).toMatchObject({ awayMs: 90_000, idleMs: 5_000 });
    if (event === "blur") exam.setFocus(true);
    else if (event === "hidden") exam.setVisibility("visible");
    else fireEvent(window, new Event("pageshow"));

    await exam.advance(60_000);
    expect(exam.snapshot()).toMatchObject({ awayMs: 90_000, idleMs: 5_000 });
    await exam.advance(1_000);
    expect(exam.snapshot()).toMatchObject({ awayMs: 90_000, idleMs: 6_000 });
  });

  it("includes both counters in keepalive reports and the final snapshot between heartbeats", async () => {
    const exam = mountExam();
    await exam.advance(10_000);
    expect(exam.fetchCheckpoint).toHaveBeenCalledTimes(1);
    expect(exam.fetchCheckpoint).toHaveBeenLastCalledWith("/api/capstone/attempt/integrity",
      expect.objectContaining({ method: "POST", keepalive: true }));
    expect(exam.fetchCheckpoint.mock.lastCall?.[1]?.body).toBe(JSON.stringify(exam.snapshot()));
    expect(exam.snapshot()).toMatchObject({ tabSwitchCount: 0, idleMs: 0 });

    exam.setVisibility("hidden");
    expect(exam.fetchCheckpoint.mock.lastCall?.[1]?.body).toBe(JSON.stringify(exam.snapshot()));
    expect(exam.snapshot()).toMatchObject({ tabSwitchCount: 1, idleMs: 0 });
    exam.setVisibility("visible");
    await exam.advance(70_000);
    expect(exam.fetchCheckpoint.mock.lastCall?.[1]?.body).toBe(JSON.stringify(exam.snapshot()));
    expect(exam.snapshot()).toMatchObject({ tabSwitchCount: 1, idleMs: 10_000 });

    const reportCount = exam.fetchCheckpoint.mock.calls.length;
    await exam.advance(2_000);
    expect(exam.snapshot()).toMatchObject({ tabSwitchCount: 1, idleMs: 12_000 });
    expect(exam.fetchCheckpoint).toHaveBeenCalledTimes(reportCount);
  });
});
