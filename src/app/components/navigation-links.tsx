"use client";

import { SyntheticText } from "./demo-badge";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { Role } from "@prisma/client";
import { promptingLabEntry } from "@/data/basicPromptingLab";
import { PromptingLabRecommendation } from "@/components/labs/PromptingLabRecommendation";
import { WorkflowLabRecommendation, type WorkflowLabState } from "./workflow-lab-promotion";

const candidateLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/learn", label: "Learn" },
  { href: "/practice", label: "Practice" },
  { href: "/capstone", label: "Exam" },
  { href: "/opportunities", label: "Opportunities" },
];

const labLinks = [
  { href: promptingLabEntry.href, label: promptingLabEntry.title },
  { href: "/workflow-lab", label: "Workflow Skills Lab" },
  { href: "/technical-preview", label: "Technical Preview" },
];

/** Role-specific links are presentation only; the active section follows client navigation, including nested routes. */
export function NavigationLinks({ role, userId, workflowLab }: {
  role: Role; userId: string; workflowLab?: WorkflowLabState | null;
}) {
  const pathname = usePathname();
  const labs = useRef<HTMLDetailsElement>(null);
  const labsToggle = useRef<HTMLElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const menu = labs.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  function closeLabs() {
    if (labs.current?.open) {
      labs.current.open = false;
      labsToggle.current?.focus();
    }
  }
  // Only the server-verified role chooses links. Hiding a link never replaces authorization.
  const isCandidate = role === "CANDIDATE";
  const links = isCandidate ? candidateLinks : [{ href: "/admin", label: "Reviewer Console" }];
  const current = (href: string) => pathname === href ? "page" : pathname.startsWith(`${href}/`) ? "location" : undefined;
  // These pages can run the live readiness transaction. Keep preview navigation read-only.
  const readinessLinks = new Set(["/dashboard", "/capstone", "/opportunities"]);
  const renderLinks = (items: typeof candidateLinks) => items.map(({ href, label }) => {
    const recommendation = href === promptingLabEntry.href
      ? { id: "nav-prompting-lab-recommendation", badge: <PromptingLabRecommendation userId={userId} /> }
      : href === "/workflow-lab" && workflowLab
        ? { id: "nav-workflow-lab-recommendation", badge: <WorkflowLabRecommendation userId={userId} {...workflowLab} /> }
        : null;
    return <li key={href}><Link href={href} prefetch={readinessLinks.has(href) ? false : null} aria-current={current(href)}
      aria-label={recommendation ? label : undefined} aria-describedby={recommendation?.id}>
      {recommendation ? <span className="workflow-lab-entry-title">
        {label}<span id={recommendation.id} className="empty:hidden">{recommendation.badge}</span>
      </span> : <SyntheticText>{label}</SyntheticText>}
    </Link></li>;
  });
  return <nav aria-label="Main navigation" className={isCandidate ? "candidate-nav" : "operator-tabs"}>
    <ul className="navigation-links">{renderLinks(links)}</ul>
    {isCandidate && <details className="navigation-labs" ref={labs} onKeyDown={(event) => {
      if (event.key === "Escape" && event.currentTarget.open) {
        event.preventDefault();
        closeLabs();
      }
    }} onBlur={(event) => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
      <summary ref={labsToggle}>Interactive Labs</summary>
      <ul className="navigation-links" aria-label="Interactive Labs" onClick={(event) => {
        if (event.target instanceof Element && event.target.closest("a")) closeLabs();
      }}>{renderLinks(labLinks)}</ul>
    </details>}
  </nav>;
}
