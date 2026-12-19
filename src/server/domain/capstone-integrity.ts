import { z } from "zod";

const count = z.number().int().min(0).max(100_000);
const duration = z.number().int().min(0).max(2_147_483_647);
export const integrityReport = z.strictObject({
  documentId: z.uuid(), focusLossCount: count, blockedPasteCount: count, captureShortcutCount: count,
  awayMs: duration, tabSwitchCount: count.default(0), idleMs: duration.default(0),
});
export type IntegrityReportInput = z.input<typeof integrityReport>;
export type IntegrityCounters = Omit<IntegrityReportInput, "documentId">;
export const integrityThresholds = {
  focusLossCount: 3, blockedPasteCount: 3, captureShortcutCount: 1, awayMs: 60_000, tabSwitchCount: 3, idleMs: 300_000,
} as const;

/** Fold per-document high-water marks into owner-only observations bounded by the server's elapsed exam time. */
export function summarizeIntegrity(rows: IntegrityCounters[], elapsedMs: number) {
  const totals = { focusLossCount: 0, blockedPasteCount: 0, captureShortcutCount: 0, awayMs: 0, tabSwitchCount: 0, idleMs: 0 };
  for (const row of rows) {
    totals.focusLossCount += row.focusLossCount;
    totals.blockedPasteCount += row.blockedPasteCount;
    totals.captureShortcutCount += row.captureShortcutCount;
    totals.awayMs += row.awayMs;
    totals.tabSwitchCount += row.tabSwitchCount ?? 0;
    totals.idleMs += row.idleMs ?? 0;
  }
  totals.awayMs = Math.min(totals.awayMs, elapsedMs);
  totals.idleMs = Math.min(totals.idleMs, elapsedMs);
  const flagged = (Object.keys(integrityThresholds) as (keyof typeof integrityThresholds)[])
    .some((signal) => totals[signal] >= integrityThresholds[signal]);
  return { ...totals, elapsedMs, recorded: rows.length > 0, sessionVerification: flagged ? "REVIEW_FLAGGED" as const : "VERIFIED" as const };
}
