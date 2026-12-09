import { IconHeading } from "./icon-badge";
import type { ReactNode } from "react";

/** Name the task and evidence cards in the workspace's reading order. */
export function WorkspaceSection({ headingId, title, kind, children }: { headingId: string; title: string; kind: "task" | "evidence" | "policy"; children: ReactNode }) {
  return <section className={`workspace-card workspace-${kind}`} aria-labelledby={headingId} data-workspace-section={kind}>
    <header className="workspace-card-header"><IconHeading as="h2" id={headingId} icon={kind === "task" ? "response" : "evidence"} tone={kind === "task" ? "slate" : "emerald"}>{title}</IconHeading></header>
    <div className="workspace-card-content">{children}</div>
  </section>;
}
