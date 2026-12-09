"use client";

import { SyntheticText } from "./demo-badge";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import type { Role } from "@prisma/client";
import { promptingLabEntry } from "@/data/basicPromptingLab";

const candidateLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/learn", label: "Learn" },
  { href: "/practice", label: "Practice" },
  { href: "/capstone", label: "Exam" },
  { href: "/opportunities", label: "Opportunities" },
];

const labLinks = [
  { href: promptingLabEntry.href, label: promptingLabEntry.title },
  { href: "/workflow-lab", label: "Workflow Lab" },
  { href: "/technical-preview", label: "Technical Preview" },
];

/** Role-specific links are presentation only; the active section follows client navigation, including nested routes. */
export function NavigationLinks({ role }: { role: Role }) {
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
  const renderLinks = (items: typeof candidateLinks) => items.map(({ href, label }) => (
    <li key={href}><Link href={href} aria-current={current(href)}><SyntheticText>{label}</SyntheticText></Link></li>
  ));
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
