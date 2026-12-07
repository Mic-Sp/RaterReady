import type { EvidenceReference } from "../../lib/assessment-presentation";
import { SyntheticText } from "./demo-badge";

/** Render titled evidence beneath the workspace’s page-level synthetic disclosure. */
export function VerificationEvidence({ sources }: { sources: readonly { id: string; title: string; text: string; references?: readonly EvidenceReference[] }[] }) {
  return <ul>{sources.map((source) => <li key={source.id}>
    <strong>{source.title}</strong>
    <p><SyntheticText rebrand disclosedAbove>{source.text}</SyntheticText></p>
    {source.references?.length ? <ul className="verification-reference-links" role="list">{source.references.map(reference => <li key={reference.url}>
      <a href={reference.url} className="inline-link" target="_blank" rel="noreferrer">{reference.label} (opens in a new tab)</a>
    </li>)}</ul> : null}
  </li>)}</ul>;
}
