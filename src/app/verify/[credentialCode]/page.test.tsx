import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CredentialNotFound from "./not-found";
import VerificationPage from "./page";

const mocks = vi.hoisted(() => ({ publicCredential: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("server-only", () => ({}));
vi.mock("../../../lib/prisma", () => ({ prisma: "TEST_DB" }));
vi.mock("../../../server/credentials/service", () => ({ getPublicCredential: mocks.publicCredential }));
beforeEach(() => vi.resetAllMocks());
describe("public certificate presentation", () => {
  it.each([true, false])("shows the proctoring badge and disclosure only for clear signals (%s)", async (clear) => {
    mocks.publicCredential.mockResolvedValue({ credentialCode: "public-code", issuedAt: "2026-11-24T12:00:00Z",
      competencies: ["G1"], proctoringSignalsClear: clear });
    const html = renderToStaticMarkup(await VerificationPage({ params: Promise.resolve({ credentialCode: "public-code" }) }));
    expect(html.includes("Proctoring Signals Clear")).toBe(clear);
    expect(html.includes("Browser-reported signals only; does not guarantee absence of external aids.")).toBe(clear);
    expect(html).not.toMatch(/Review Flagged|focusLossCount|tabSwitchCount|awayMs|idleMs|blockedPasteCount|captureShortcutCount|researchQueryCount/);
  });
  it("renders only the public projection in metadata rows beside unmistakable pilot and independence disclosures", async () => {
    mocks.publicCredential.mockResolvedValue({ isDemo: true, displayName: "Public Alias", credentialCode: "public-code", issuedAt: "2026-11-24T12:00:00.000Z", competencies: ["G1", "G2", "G3", "G4", "G5", "G6"], blueprintVersion: 1, scoringPolicyVersion: 2 });
    const html = renderToStaticMarkup(await VerificationPage({ params: Promise.resolve({ credentialCode: "public-code" }) }));
    expect(html).toContain("Public Alias");
    expect(html).toContain("Factual Verification");
    expect(html).toContain("Verified Credential");
    expect(html).toContain('<dl class="certificate-metadata">');
    expect(html).toContain("public-code");
    expect(html).toContain("PRELIMINARY PILOT CREDENTIAL");
    expect(html).toContain("skills listed are specific to RaterReady");
    expect(html).toContain("does not imply third-party AI lab or platform endorsement");
    expect(html).toContain("Owner-reviewed and finalized passing result");
    expect(html).toContain("justice-impacted and nontraditional talent");
    expect(html).toContain('href="/register"');
    expect(html).toContain('href="/login"');
    expect(html).not.toContain("candidateId");
    expect(mocks.publicCredential).toHaveBeenCalledWith("TEST_DB", "public-code");
  });
  it("keeps unknown, unshared and inactive projections identical without reflecting the requested identifier", async () => {
    mocks.publicCredential.mockResolvedValue(null);
    for (const credentialCode of ["unknown-private-sentinel", "unshared-private-sentinel", "inactive-private-sentinel"]) {
      await expect(VerificationPage({ params: Promise.resolve({ credentialCode }) })).rejects.toThrow(/404/);
    }
    const html = renderToStaticMarkup(<CredentialNotFound />);
    expect(html).toContain("Credential Unavailable");
    expect(html).not.toContain("certificate-metadata");
    expect(html).toContain('href="/register"');
  });
});

it("withholds DB lookups after the verification budget is exhausted", async () => {
  const budget = await import("../../../server/credentials/verification-budget");
  const admission = vi.spyOn(budget, "admitVerification").mockReturnValue(false);
  try {
    await expect(VerificationPage({ params: Promise.resolve({ credentialCode: "limited" }) })).rejects.toThrow(/404/);
    expect(mocks.publicCredential).not.toHaveBeenCalled();
  } finally { admission.mockRestore(); }
});
