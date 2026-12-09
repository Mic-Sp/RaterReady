"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SyntheticText } from "./demo-badge";

/** Sticky named status landmark with a native quick-reference disclosure. Full titles remain in the page H1; the compact mirror never creates a second live announcement. */
export function WorkspaceBar({ title, metadata, status, reference }: { title: string; metadata: ReactNode; status: ReactNode; reference: ReactNode }) {
  const bar = useRef<HTMLElement>(null);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const toggle = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = bar.current!;
    const measure = () => document.documentElement.style.setProperty("--workspace-sticky-height", `${Math.ceil(element.getBoundingClientRect().height) + 16}px`);
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(element); window.addEventListener("resize", measure);
    const closeReference = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement && !element.contains(event.target) && disclosure.current) disclosure.current.open = false;
    };
    document.addEventListener("focusin", closeReference);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); document.removeEventListener("focusin", closeReference); document.documentElement.style.removeProperty("--workspace-sticky-height"); };
  }, []);
  return <section ref={bar} className="workspace-status-bar" aria-label="Evaluation workspace status">
    <div className="workspace-bar-context"><p className="workspace-bar-title" title={title}><SyntheticText rebrand disclosedAbove>{title}</SyntheticText></p><div className="workspace-bar-meta">{metadata}</div></div>
    <div className="workspace-bar-status">{status}</div>
    <details className="workspace-quick-reference" ref={disclosure} onKeyDown={(event) => {
      if (event.key === "Escape" && disclosure.current?.open) { event.preventDefault(); disclosure.current.open = false; toggle.current?.focus(); }
    }} onBlur={(event) => { if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
      <summary ref={toggle}>Quick Reference</summary>
      <div className="workspace-reference-content">{reference}<button type="button" className="text-button" onClick={() => { disclosure.current!.open = false; toggle.current?.focus(); }}>Close Quick Reference</button></div>
    </details>
  </section>;
}
