import type { ReactNode } from "react";

/** Keep active and locked attempt views within the shared learner shell. */
export default function CapstoneExamLayout({ children }: { children: ReactNode }) {
  return <div className="practice-layout">{children}</div>;
}
