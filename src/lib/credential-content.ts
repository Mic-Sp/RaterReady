import type { Competency } from "@prisma/client";

/** Evidence disclosures apply to every Stage A/B private preview and public verification. */
export const credentialDisclosure = {
  label: "DEMO - SYNTHETIC / PRELIMINARY PILOT CREDENTIAL",
  competencies: "The skills listed are specific to RaterReady’s assessment.",
  evidence: "This credential attests only to RaterReady’s own Generalist Qualification Exam, an unproctored browser-based assessment. It does not imply third-party AI lab or platform endorsement, proctored identity verification, or guaranteed employment.",
};

/** Minimal private credential controls; the public identifier is a UUIDv4, never an internal primary key. */
export type CandidateCredential = {
  isDemo: boolean; credentialCode: string; status: "ACTIVE" | "SUSPENDED" | "REVOKED"; publicShareEnabled: boolean;
  track: string; competencies: Competency[]; issuedAt: string; attemptId: string;
  blueprintVersion: number | null; scoringPolicyVersion: number | null;
};

/** Construct LinkedIn certification fields from the public verification URL and UTC issuance date. */
export function linkedInCertificationUrl(record: CandidateCredential, verificationUrl: string) {
  const date = new Date(record.issuedAt);
  const url = new URL("https://www.linkedin.com/profile/add");
  url.search = new URLSearchParams({
    startTask: "CERTIFICATION_NAME", name: `${record.isDemo ? "DEMO - SYNTHETIC · " : ""}RaterReady Generalist credential`,
    organizationName: "RaterReady", issueYear: String(date.getUTCFullYear()), issueMonth: String(date.getUTCMonth() + 1),
    certId: record.credentialCode, certUrl: verificationUrl,
  }).toString();
  return url.toString();
}
