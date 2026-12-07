import { SyntheticText } from "./demo-badge";

/** Render titled evidence beneath the workspace’s page-level synthetic disclosure. */
export function VerificationEvidence({ sources }: { sources: readonly { id: string; title: string; text: string }[] }) {
  return <ul>{sources.map((source) => <li key={source.id}>
    <strong>{source.title}</strong>
    <p><SyntheticText rebrand disclosedAbove>{source.text}</SyntheticText></p>
  </li>)}</ul>;
}
