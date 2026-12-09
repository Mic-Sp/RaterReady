import Link from "next/link";
import { StatusBadge } from "./status-badge";

/** Pair an optional lab's Welcome recommendation with its description and destination. */
export function WelcomeLabRecommendation({ href, title, description }: {
  href: string; title: string; description: string;
}) {
  return <aside className="welcome-workflow-note" aria-label={title}>
    <p>{description}</p>
    <div className="workflow-lab-entry-title">
      <Link href={href} className="inline-link">{title}</Link>
      <StatusBadge>Recommended</StatusBadge>
    </div>
  </aside>;
}
