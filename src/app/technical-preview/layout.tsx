import type { ReactNode } from "react";

/** Group the preview catalog and scenario views within the shared learner shell. */
export default function TechnicalPreviewLayout({ children }: { children: ReactNode }) {
  return <div className="practice-layout">{children}</div>;
}
