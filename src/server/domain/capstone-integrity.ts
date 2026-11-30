import { z } from "zod";

const count = z.number().int().min(0).max(100_000);
export const integrityReport = z.strictObject({
  documentId: z.uuid(), focusLossCount: count, blockedPasteCount: count, captureShortcutCount: count,
  awayMs: z.number().int().min(0).max(2_147_483_647),
});
export type IntegrityCounters = Omit<z.infer<typeof integrityReport>, "documentId">;
export const integrityThresholds = { focusLossCount: 3, blockedPasteCount: 3, captureShortcutCount: 1, awayMs: 60_000 } as const;

/** Fold per-document high-water marks into owner-only observations bounded by the server's elapsed exam time. */
export function summarizeIntegrity(rows: IntegrityCounters[], elapsedMs: number) {
  const totals = { focusLossCount: 0, blockedPasteCount: 0, captureShortcutCount: 0, awayMs: 0 };
  for (const row of rows) {
    totals.focusLossCount += row.focusLossCount;
    totals.blockedPasteCount += row.blockedPasteCount;
    totals.captureShortcutCount += row.captureShortcutCount;
    totals.awayMs += row.awayMs;
  }
  return { ...totals, awayMs: Math.min(totals.awayMs, elapsedMs), elapsedMs, recorded: rows.length > 0 };
}
