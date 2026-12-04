"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Measure the sticky header for scroll targets and let tall headers scroll away during text reflow. */
export function SiteHeader({ children }: { children: ReactNode }) {
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = header.current!;
    const root = document.documentElement;
    const measure = () => {
      const height = Math.ceil(element.getBoundingClientRect().height);
      const sticky = height <= window.innerHeight * .4;
      element.dataset.sticky = String(sticky);
      root.style.setProperty("--site-sticky-height", sticky ? `${height}px` : "0px");
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    window.addEventListener("resize", measure);

    // Tabbing can focus an already onscreen control behind the header without scrolling.
    const revealFocus = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || !target.closest("#main-content") ||
          target.closest("dialog[open]") || element.dataset.sticky !== "true") return;
      const top = target.getBoundingClientRect().top;
      const bottom = element.getBoundingClientRect().bottom;
      if (top < bottom + 8) window.scrollBy({ top: top - bottom - 8, behavior: "instant" });
    };
    document.addEventListener("focusin", revealFocus);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("focusin", revealFocus);
      root.style.removeProperty("--site-sticky-height");
    };
  }, []);

  return <header ref={header} className="site-header">{children}</header>;
}
