"use client";

import type { WorkflowLabProgress } from "@prisma/client";
import Link from "next/link";
import { useWorkflowLabDismissal, useWorkflowLabProgress } from "../workflow-lab/learner-progress";
import { IconBadge } from "./icon-badge";
import { StatusBadge } from "./status-badge";
import { WelcomeLabRecommendation } from "./welcome-lab-recommendation";

export type WorkflowLabState = { savedProgress: WorkflowLabProgress; recommended: boolean };
type LabState = WorkflowLabState & { userId: string };

const workflowLabEntry = {
  href: "/workflow-lab",
  title: "Workflow Skills Lab",
  description: "Practice arranging windows, switching tabs, and using shortcuts at your own pace.",
};

/** Show the prep recommendation until the learner dismisses it or finishes the lab. */
export function WorkflowLabNotice({ userId, savedProgress, recommended, placement }: LabState & {
  placement: "dashboard" | "learn" | "welcome";
}) {
  const progress = useWorkflowLabProgress(userId, savedProgress);
  const { dismissed, dismiss } = useWorkflowLabDismissal(userId);
  if (!recommended || progress === "COMPLETED" || (placement !== "welcome" && dismissed)) return null;

  if (placement === "welcome") return <WelcomeLabRecommendation {...workflowLabEntry} />;

  const link = <Link href={workflowLabEntry.href} className="inline-link">{workflowLabEntry.title}<span aria-hidden="true"> →</span></Link>;
  const onLearn = placement === "learn";
  return <aside className="workflow-lab-notice" aria-label={onLearn ? "Before you begin" : "Recommended from your check-in"}>
    <IconBadge icon="practice" />
    {onLearn ? <div>
      <p className="workflow-lab-entry-title"><strong>{link}</strong><StatusBadge>Recommended</StatusBadge></p>
      <p>{workflowLabEntry.description}</p>
    </div> : <div>
      <p><strong>Recommended from your check-in</strong></p>
      <p>Set up your evaluation workspace in the {link}</p>
    </div>}
    <button type="button" className="text-button" aria-label="Dismiss Workflow Skills Lab recommendation" onClick={dismiss}>Dismiss</button>
  </aside>;
}

/** Show the saved suggestion alongside ongoing progress and replace it with completion when finished. */
export function WorkflowLabStatus({ userId, savedProgress, recommended }: LabState) {
  const progress = useWorkflowLabProgress(userId, savedProgress);
  if (progress === "COMPLETED") return <StatusBadge tone="success">Completed</StatusBadge>;
  return <>
    {recommended && <StatusBadge>Recommended</StatusBadge>}
    {progress === "IN_PROGRESS" && <StatusBadge tone="pending">In Progress</StatusBadge>}
  </>;
}

/** Show only the recommendation in the lab menu, following completion in any open tab. */
export function WorkflowLabRecommendation({ userId, savedProgress, recommended }: LabState) {
  const progress = useWorkflowLabProgress(userId, savedProgress);
  return recommended && progress !== "COMPLETED" ? <StatusBadge>Recommended</StatusBadge> : null;
}
