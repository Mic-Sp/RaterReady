import { syntheticBody } from "../../lib/synthetic-presentation";
import { SyntheticBlock, SyntheticText } from "./demo-badge";

/** Render titled synthetic evidence, including older records whose text has no disclosure prefix. */
export function VerificationEvidence({ sources }: { sources: readonly { id: string; title: string; text: string }[] }) {
  return <ul>{sources.map((source) => <li key={source.id}>
    <strong>{source.title}</strong>
    <p><SyntheticBlock><SyntheticText rebrand>{syntheticBody(source.text) ?? source.text}</SyntheticText></SyntheticBlock></p>
  </li>)}</ul>;
}
