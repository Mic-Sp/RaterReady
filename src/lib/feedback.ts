export const feedbackCategories = { BUG: "Bug", UX: "UX / confusing", AI_GRADING: "AI grading", IDEA: "Idea" } as const;
export const feedbackStatuses = { OPEN: "Open", REVIEWED: "Reviewed", RESOLVED: "Resolved" } as const;

/** Accept only learner page paths. Exclude query strings, bearer links and timed exam workspaces. */
export function isFeedbackPath(path: string) {
  return path.length <= 200 && /^\/(?:dashboard|welcome|account|onboarding|diagnostic|workflow-lab|capstone|learn(?:\/G[1-6])?|(?:technical-preview|practice)(?:\/[\w-]+)?|opportunities(?:\/referral-demo)?)$/.test(path);
}
