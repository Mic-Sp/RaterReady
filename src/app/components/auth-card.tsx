import type { ReactNode } from "react";
import { BrandBackdrop } from "./brand-backdrop";

/** Give the public account forms a shared visual frame and an explicitly named section. */
export function AuthCard({ headingId, title, eyebrow, children }: {
  headingId: string;
  title: string;
  eyebrow: string;
  children: ReactNode;
}) {
  return <div className="auth-page-frame relative isolate py-[clamp(1.5rem,5vw,3.5rem)]">
    <BrandBackdrop />
    <section className="public-auth-page auth-card rounded-2xl border border-slate-200/80 bg-white/95 p-[clamp(1rem,4vw,2rem)] shadow-xl backdrop-blur-sm dark:border-slate-700/80 dark:bg-slate-900/95"
      aria-labelledby={headingId}>
      <p className="mb-3 inline-block rounded-full border border-indigo-200/80 bg-indigo-50 px-3 py-1 text-sm font-semibold text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200">{eyebrow}</p>
      <h1 id={headingId}>{title}</h1>
      {children}
    </section>
  </div>;
}
