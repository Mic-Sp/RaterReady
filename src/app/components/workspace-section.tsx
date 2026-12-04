import { IconHeading } from "./icon-badge";
import type { ReactNode } from "react";

/** Named cards create explicit task/evidence/rubric boundaries without changing DOM order, focus, or disclosure behavior. */
export function WorkspaceSection({ headingId, title, kind, children }: { headingId: string; title: string; kind: "task" | "evidence" | "rubric"; children: ReactNode }) {
  return <section className={`workspace-card workspace-${kind}`} aria-labelledby={headingId} data-workspace-section={kind}>
    <header className="workspace-card-header"><IconHeading as="h2" id={headingId} icon={kind === "task" ? "response" : kind} tone={kind === "evidence" ? "emerald" : kind === "task" ? "slate" : "indigo"}>{title}</IconHeading></header>
    <div className="workspace-card-content">{children}</div>
  </section>;
}
