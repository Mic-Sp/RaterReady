import { Fragment, type ReactNode } from "react";
import { qualificationExamText } from "../../lib/assessment-presentation";
import { syntheticBody, syntheticMarker } from "../../lib/synthetic-presentation";

/** A non-interactive, text-labeled amber pill marks synthetic content without adding live announcements or changing reading order. */
export function DemoBadge() {
  return <span className="demo-badge" data-synthetic-badge="true">{syntheticMarker}</span>;
}

/** Stack a leading disclosure and its content in phrasing elements, valid within paragraphs and headings. */
export function SyntheticBlock({ children }: { children: ReactNode }) {
  return <span className="synthetic-block">
    <span className="synthetic-label-row"><DemoBadge /></span>
    <span className="synthetic-body">{children}</span>
  </span>;
}

/** Render leading disclosures above escaped text and keep markers within prose inline. */
export function SyntheticText({ children, rebrand = false }: { children: string | null | undefined | false; rebrand?: boolean }) {
  if (typeof children !== "string") return null;
  const text = rebrand ? qualificationExamText(children) : children;
  const body = syntheticBody(text);
  if (body === "") return <DemoBadge />;
  const content = (body ?? text).split(syntheticMarker).map((part, index) => <Fragment key={index}>{index > 0 && <DemoBadge />}{part}</Fragment>);
  return body === null ? content : <SyntheticBlock>{content}</SyntheticBlock>;
}
