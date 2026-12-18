import { Fragment, type ReactNode } from "react";
import { qualificationExamText } from "../../lib/assessment-presentation";
import { syntheticBody, syntheticMarker } from "../../lib/synthetic-presentation";

/** A non-interactive, text-labeled amber pill marks synthetic content without adding live announcements or changing reading order. */
export function DemoBadge() {
  return <span className="demo-badge" data-synthetic-badge="true">{syntheticMarker}</span>;
}

/** Identify fictional learning material with ordinary text. */
export function SyntheticDisclosure({ children = "Synthetic practice material" }: { children?: ReactNode }) {
  return <span data-synthetic-disclosure="true">{children}</span>;
}

/** Stack an independent disclosure or return the content under an existing page disclosure. */
export function SyntheticBlock({ children, disclosedAbove = false }: { children: ReactNode; disclosedAbove?: boolean }) {
  if (disclosedAbove) return children;
  return <span className="synthetic-block">
    <span className="synthetic-label-row"><DemoBadge /></span>
    <span className="synthetic-body">{children}</span>
  </span>;
}

type SyntheticTextProps = {
  children: string | null | undefined | false; rebrand?: boolean; disclosedAbove?: boolean;
};

/** Render escaped fixture text using plain disclosure copy on learner and public pages. */
export function SyntheticText({ children, rebrand = false, disclosedAbove = false }: SyntheticTextProps) {
  if (typeof children !== "string") return null;
  const text = rebrand ? qualificationExamText(children) : children;
  const body = syntheticBody(text);
  const content = (body ?? text).replaceAll(syntheticMarker, "synthetic example");
  if (disclosedAbove || body === null) return content;
  return <><SyntheticDisclosure>Synthetic example</SyntheticDisclosure>{content && <> · <span>{content}</span></>}</>;
}

/** Preserve explicit fixture markers in the operator console. */
export function OperatorSyntheticText({ children, rebrand = false, disclosedAbove = false }: SyntheticTextProps) {
  if (typeof children !== "string") return null;
  const text = rebrand ? qualificationExamText(children) : children;
  const body = syntheticBody(text);
  if (disclosedAbove) return body ?? text;
  if (body === "") return <DemoBadge />;
  const content = (body ?? text).split(syntheticMarker).map((part, index) => <Fragment key={index}>{index > 0 && <DemoBadge />}{part}</Fragment>);
  return body === null ? content : <SyntheticBlock>{content}</SyntheticBlock>;
}
