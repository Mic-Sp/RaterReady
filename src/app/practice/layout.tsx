import type { ReactNode } from "react";

/** Group the catalog and scenario views within the shared learner shell. */
export default function PracticeLayout({ children }: { children: ReactNode }) {
  return <div className="practice-layout">{children}</div>;
}
