import { describe, expect, it } from "vitest";
import { integrityReport, summarizeIntegrity } from "./capstone-integrity";

const counters = { focusLossCount: 1, blockedPasteCount: 2, captureShortcutCount: 3, awayMs: 5000 };
const clear = { focusLossCount: 0, blockedPasteCount: 0, captureShortcutCount: 0, awayMs: 0, tabSwitchCount: 0, idleMs: 0 };

describe("browser integrity signals", () => {
  it("combines document checkpoints and caps both durations at server-observed elapsed time", () => {
    const checkpoint = { ...counters, tabSwitchCount: 2, idleMs: 5000 };
    expect(summarizeIntegrity([checkpoint, checkpoint], 8000)).toEqual({
      focusLossCount: 2, blockedPasteCount: 4, captureShortcutCount: 6, awayMs: 8000,
      tabSwitchCount: 4, idleMs: 8000, elapsedMs: 8000, recorded: true, sessionVerification: "REVIEW_FLAGGED",
    });
    expect(summarizeIntegrity([], 0)).toMatchObject({ recorded: false, sessionVerification: "VERIFIED" });
  });
  it.each([
    ["focusLossCount", 3], ["blockedPasteCount", 3], ["captureShortcutCount", 1],
    ["awayMs", 60_000], ["tabSwitchCount", 3], ["idleMs", 300_000],
  ] as const)("flags %s at %i and verifies below it", (signal, threshold) => {
    expect(summarizeIntegrity([{ ...clear, [signal]: threshold - 1 }], 360_000).sessionVerification).toBe("VERIFIED");
    expect(summarizeIntegrity([{ ...clear, [signal]: threshold }], 360_000).sessionVerification).toBe("REVIEW_FLAGGED");
  });
  it("evaluates duration thresholds after bounding and combines counts across documents", () => {
    const checkpoint = { ...clear, idleMs: 250_000, tabSwitchCount: 1 };
    expect(summarizeIntegrity([checkpoint, checkpoint], 299_999).sessionVerification).toBe("VERIFIED");
    expect(summarizeIntegrity([checkpoint, checkpoint], 300_000).sessionVerification).toBe("REVIEW_FLAGGED");
    expect(summarizeIntegrity([checkpoint, checkpoint, checkpoint], 299_999).sessionVerification).toBe("REVIEW_FLAGGED");
  });
  it("rejects prose, extra fields, invalid document IDs and unbounded or fractional numbers", () => {
    const report = { ...counters, documentId: crypto.randomUUID() };
    expect(integrityReport.parse(report)).toEqual({ ...report, tabSwitchCount: 0, idleMs: 0 });
    for (const patch of [{ clipboard: "private" }, { candidateId: "other" }, { documentId: "bad" },
      { awayMs: -1 }, { focusLossCount: 1.5 }, { captureShortcutCount: 100001 },
      { tabSwitchCount: -1 }, { tabSwitchCount: 100001 }, { idleMs: -1 }, { idleMs: 0.5 }, { idleMs: 2_147_483_648 }]) {
      expect(integrityReport.safeParse({ ...report, ...patch }).success).toBe(false);
    }
  });
});
