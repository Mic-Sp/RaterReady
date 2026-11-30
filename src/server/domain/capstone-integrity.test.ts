import { describe, expect, it } from "vitest";
import { integrityReport, summarizeIntegrity } from "./capstone-integrity";

const counters = { focusLossCount: 1, blockedPasteCount: 2, captureShortcutCount: 3, awayMs: 5000 };

describe("browser integrity signals", () => {
  it("combines document checkpoints and caps reported away time at the server-observed duration", () => {
    expect(summarizeIntegrity([counters, counters], 8000)).toEqual({
      focusLossCount: 2, blockedPasteCount: 4, captureShortcutCount: 6, awayMs: 8000, elapsedMs: 8000, recorded: true,
    });
    expect(summarizeIntegrity([], 0).recorded).toBe(false);
  });
  it("rejects prose, extra fields, invalid document IDs and unbounded or fractional numbers", () => {
    const report = { ...counters, documentId: crypto.randomUUID() };
    expect(integrityReport.safeParse(report).success).toBe(true);
    for (const patch of [{ clipboard: "private" }, { candidateId: "other" }, { documentId: "bad" },
      { awayMs: -1 }, { focusLossCount: 1.5 }, { captureShortcutCount: 100001 }]) {
      expect(integrityReport.safeParse({ ...report, ...patch }).success).toBe(false);
    }
  });
});
