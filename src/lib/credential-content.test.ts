import { expect, it } from "vitest";
import { linkedInCertificationUrl } from "./credential-content";

it("encodes the exact public URL and UTC certification fields for LinkedIn", () => {
  const verification = "https://raterready.example/verify/abc";
  const link = new URL(linkedInCertificationUrl({ credentialCode: "abc", isDemo: false, publicShareEnabled: true,
    status: "ACTIVE", track: "GENERALIST", competencies: [], issuedAt: "2026-12-31T23:45:00-05:00",
    attemptId: "private", blueprintVersion: 1, scoringPolicyVersion: 1 }, verification));
  expect(link.origin + link.pathname).toBe("https://www.linkedin.com/profile/add");
  expect(Object.fromEntries(link.searchParams)).toEqual({ startTask: "CERTIFICATION_NAME", name: "RaterReady Generalist credential",
    organizationName: "RaterReady", issueYear: "2027", issueMonth: "1", certId: "abc", certUrl: verification });
});
