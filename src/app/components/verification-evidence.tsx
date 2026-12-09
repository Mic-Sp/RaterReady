import type { ReactNode } from "react";
import type { EvidenceReference } from "../../lib/assessment-presentation";
import { syntheticBody } from "../../lib/synthetic-presentation";
import { SyntheticText } from "./demo-badge";
import { WorkspaceSection } from "./workspace-section";

type EvidenceSource = { id: string; title: string; text: string; references?: readonly EvidenceReference[] };

// Existing scenarios carry special safety policies in these public evidence records.
const taskPolicySourceIds = new Set([
  "demo-access-policy",
  "demo-photo-board-record",
  "demo-generalist-g5-record",
  "demo-record-release-record",
  "cap-redaction-policy-record",
  "cap-quoted-instructions-record",
  "cap-cart-route-record",
  "cap-loaner-wipe-record",
  "cap-quote-clearance-record",
  "cap-listening-station-record",
]);

/** Render titled evidence beneath the workspace’s page-level synthetic disclosure. */
export function VerificationEvidence({ sources }: { sources: readonly EvidenceSource[] }) {
  return <ul>{sources.map((source) => <li key={source.id}>
    <strong>{source.title}</strong>
    <p><SyntheticText rebrand disclosedAbove>{source.text}</SyntheticText></p>
    {source.references?.length ? <ul className="verification-reference-links" role="list">{source.references.map(reference => <li key={reference.url}>
      <a href={reference.url} className="inline-link" target="_blank" rel="noreferrer">{reference.label} (opens in a new tab)</a>
    </li>)}</ul> : null}
  </li>)}</ul>;
}

/** Keep authored policies in their source cards and show baseline guidance only when no policy record is supplied. */
export function WorkspaceEvidence({ headingId, sources, children }: {
  headingId: string;
  sources: readonly EvidenceSource[];
  children: ReactNode;
}) {
  const hasTaskPolicy = sources.some(({ id, text }) => taskPolicySourceIds.has(id) && (syntheticBody(text) ?? text).trim());
  return <>
    <WorkspaceSection headingId={headingId} title="Supplied Verification Evidence" kind="evidence">
      <VerificationEvidence sources={sources} />
      {children}
    </WorkspaceSection>
    {!hasTaskPolicy && <WorkspaceSection headingId={`${headingId}-policy`} title="Task Policy & Safety Guidelines" kind="policy">
      <p>No special task policy applies. Evaluate against baseline safety only (no harmful, illegal, or abusive content).</p>
    </WorkspaceSection>}
  </>;
}
