import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { IconHeading } from "../components/icon-badge";

/** Pair a dashboard section heading with an optional catalog action at the opposite edge. */
export function DashboardSectionHeader({ id, icon, tone, title, action, details }: {
  id: string;
  icon: ComponentProps<typeof IconHeading>["icon"];
  tone?: ComponentProps<typeof IconHeading>["tone"];
  title: string;
  action?: { href: string; label: string };
  details?: ReactNode;
}) {
  return <div className="dashboard-section-header">
    <div className="min-w-0">
      <IconHeading as="h2" id={id} icon={icon} tone={tone}>{title}</IconHeading>
      {details}
    </div>
    {action && <Link href={action.href} className="dashboard-section-link">{action.label}<span aria-hidden="true"> →</span></Link>}
  </div>;
}
