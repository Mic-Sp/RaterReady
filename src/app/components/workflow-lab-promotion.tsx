"use client";

import type { WorkflowLabProgress } from "@prisma/client";
import Link from "next/link";
import { useWorkflowLabDismissal, useWorkflowLabProgress } from "../workflow-lab/learner-progress";
import { IconBadge } from "./icon-badge";
import { StatusBadge } from "./status-badge";

type LabState = { userId: string; savedProgress: WorkflowLabProgress; recommended: boolean };

/** Show the prep recommendation until the learner dismisses it or finishes the lab. */
export function WorkflowLabNotice({ userId, savedProgress, recommended, placement }: LabState & {
  placement: "dashboard" | "learn" | "welcome";
}) {
  const progress = useWorkflowLabProgress(userId, savedProgress);
  const { dismissed, dismiss } = useWorkflowLabDismissal(userId);
  if (!recommended || progress === "COMPLETED" || (placement !== "welcome" && dismissed)) return null;

  if (placement === "welcome") return <aside className="welcome-workflow-note" aria-label="Optional computer practice">
    <p>Want a little practice with windows, tabs or shortcuts? The optional Workflow Skills Lab lets you try them at your own pace. It is never required.</p>
    <Link href="/workflow-lab" className="inline-link">Try the Workflow Skills Lab</Link>
  </aside>;

  const title = placement === "dashboard" ? "Recommended from your check-in" : "Before you begin";
  return <aside className="workflow-lab-notice" aria-label={title}>
    <IconBadge icon="practice" />
    <div>
      <p><strong>{title}</strong></p>
      <p>Set up your evaluation workspace in the <Link href="/workflow-lab" className="inline-link">Workflow Skills Lab<span aria-hidden="true"> →</span></Link>{placement === "learn" && "."}</p>
    </div>
    <button type="button" className="text-button" aria-label="Dismiss Workflow Skills Lab recommendation" onClick={dismiss}>Dismiss</button>
  </aside>;
}

/** Display account progress ahead of the advisory recommendation on lab entries. */
export function WorkflowLabStatus({ userId, savedProgress, recommended }: LabState) {
  const progress = useWorkflowLabProgress(userId, savedProgress);
  if (progress === "COMPLETED") return <StatusBadge tone="success">Completed</StatusBadge>;
  if (progress === "IN_PROGRESS") return <StatusBadge tone="pending">In progress</StatusBadge>;
  return recommended ? <StatusBadge>Recommended</StatusBadge> : null;
}
