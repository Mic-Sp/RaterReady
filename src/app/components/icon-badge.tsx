import type { Competency } from "@prisma/client";
import type { ReactNode } from "react";
import type { TechnicalPreviewCompetency } from "../../lib/technical-preview-content";

const icons = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  book: "M12 5v15m0-15c-3-2-6-2-9-1v14c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 1Z",
  practice: "M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-6 3v4",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18",
  exam: "M9 4H5v17h14V4h-4m-6-1h6v4H9zM8 12l2 2 5-5m-7 9h8",
  opportunity: "M3 7h18v13H3zM8 7V4h8v3M3 12c6 4 12 4 18 0m-9 2v2",
  review: "M4 5h16v11H9l-5 4zM8 9h8m-8 3h5",
  rubric: "M5 3h14v18H5zM8 7h1m3 0h4m-8 5h1m3 0h4m-8 5h1m3 0h4",
  evidence: "M14 3H5v18h9m0-18 5 5h-5zM8 9h3m-3 4h2m7 5 4 4m-4-4a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  response: "M4 4h16v13H9l-5 4zM8 8h8m-8 4h8",
  compare: "M3 5h7v14H3zM14 5h7v14h-7zM6 9h1m-1 4h1m10-4h1m-1 4h1",
  shield: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4",
  edit: "m7 17-3 1 1-3L15 5l3 3zm6-10 3 3M4 21h16",
  bug: "M8 8a4 4 0 0 1 8 0v8a4 4 0 0 1-8 0zM4 9l4 2m-4 5h4m8-5 4-2m-4 7h4M10 4 8 2m6 2 2-2",
  progress: "M4 20h16M6 16v-4m6 4V8m6 8V4",
  complete: "m5 12 4 4L19 6",
  compass: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm4-14-2.5 5.5L8 16l2.5-5.5L16 8Z",
  lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2",
  chevron: "m6 9 6 6 6-6",
};

type Icon = keyof typeof icons;
type Tone = "indigo" | "emerald" | "slate" | "amber";
type CompetencyCode = Competency | TechnicalPreviewCompetency["code"];

const competencyIcons = {
  G1: "rubric", G2: "response", G3: "evidence", G4: "compare", G5: "shield", G6: "edit",
  T1: "code", T2: "bug", T3: "exam", T4: "shield", T5: "compare", T6: "edit",
} as const satisfies Record<CompetencyCode, Icon>;

/** Render a theme-aware decorative icon that adds no accessible name or focus stop. */
export function IconBadge({ icon, tone = "indigo" }: { icon: Icon; tone?: Tone }) {
  return <svg className={`icon-badge icon-badge-${tone}`} aria-hidden="true" focusable="false" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d={icons[icon]} />
  </svg>;
}

/** Keep heading level and ID explicit while pairing the visible heading with an icon. */
export function IconHeading({ id, as: Heading = "h1", icon, tone, corner = false, children }: {
  id?: string; as?: "h1" | "h2" | "h3"; icon: Icon; tone?: Tone; corner?: boolean; children: ReactNode;
}) {
  return <Heading id={id} className={corner ? "icon-heading icon-heading-corner" : "icon-heading"}>
    <IconBadge icon={icon} tone={tone} />
    <span>{children}</span>
  </Heading>;
}

/** Pick the matching icon for one skill and a shared practice icon for mixed skills. */
export function competencyIcon(codes: readonly CompetencyCode[]) {
  return codes.length === 1 ? competencyIcons[codes[0]] : "practice";
}

/** Show skill context alongside existing labels; multiple skills use a shared practice icon. */
export function CompetencyTag({ codes, children }: { codes: readonly CompetencyCode[]; children: ReactNode }) {
  return <span className="competency-tag competency-tag-with-icon">
    <IconBadge icon={competencyIcon(codes)} />
    <span>{children}</span>
  </span>;
}
