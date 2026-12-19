import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import ReviewCasePage from "./[reviewCaseId]/page";
import { ReviewQueue } from "./review-queue";

const inspect = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("../../../lib/prisma", () => ({ prisma: {} }));
vi.mock("../../../server/auth/page-access", () => ({ requirePageRole: vi.fn() }));
vi.mock("../../../server/review/service", () => ({ inspectReviewCase: inspect }));
vi.mock("./review-form", () => ({ ReviewForm: () => null }));

it.each([
  ["VERIFIED", "Proctoring Signals Clear", "Clear", "success", 1],
  ["REVIEW_FLAGGED", "Review Flagged", "Flagged", "warning", 3],
] as const)("renders %s on the review and queue", async (sessionVerification, label, pill, tone, tabSwitchCount) => {
  const row = {
    reviewCaseId: "review", attemptId: "attempt", candidateName: "DEMO - SYNTHETIC learner", form: "A",
    submittedAt: "2026-12-18T12:00:00Z", finalizedAt: null, status: "PENDING", reason: "ALPHA_SIGN_OFF",
    independentScoresSaved: false, sessionVerification,
  } as const;
  inspect.mockResolvedValue({ ...row, stage: "PRELIMINARY", prompts: [],
    integrity: { recorded: true, sessionVerification, tabSwitchCount, idleMs: 65_000, awayMs: 0, elapsedMs: 180_000,
      focusLossCount: 1, captureShortcutCount: 0, blockedPasteCount: 0, researchQueryCount: 0 } });
  const detail = renderToStaticMarkup(await ReviewCasePage({ params: Promise.resolve({ reviewCaseId: row.reviewCaseId }) }));
  expect(detail).toContain(`status-${tone}">${label}</span>`);
  expect(detail).toContain(`Tab switches</dt><dd>${tabSwitchCount}</dd>`);
  expect(detail).toContain("Foreground idle time</dt><dd>1m 5s</dd>");
  const queue = renderToStaticMarkup(<ReviewQueue rows={[row]} pending total={1} />);
  expect(queue).toContain(`status-${tone}">${pill}</span>`);
  expect(queue).toContain('<p class="field-hint">Attempt reference: ');
  expect(queue).toContain('href="/admin/reviews/review">Review Submission</a>');
  const history = renderToStaticMarkup(<ReviewQueue rows={[{ ...row, status: "FINALIZED" }]} pending={false} total={1} />);
  expect(history).toContain('href="/admin/reviews/review">View Review</a>');
});
