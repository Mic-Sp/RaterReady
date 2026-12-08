"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { revealPageFocus } from "./workspace-focus";

/** Measure the sticky header for scroll targets and let tall headers scroll away during text reflow. */
export function SiteHeader({ children }: { children: ReactNode }) {
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = header.current!;
    const root = document.documentElement;
    let visibleBottom = -1;
    const setVisibleBottom = (bottom: number) => {
      const next = Math.max(0, Math.ceil(bottom));
      if (next === visibleBottom) return;
      visibleBottom = next;
      root.style.setProperty("--site-visible-header-bottom", `${next}px`);
    };
    const measure = () => {
      const bounds = element.getBoundingClientRect();
      const height = Math.ceil(bounds.height);
      const sticky = height <= window.innerHeight * .4;
      element.dataset.sticky = String(sticky);
      root.style.setProperty("--site-sticky-height", sticky ? `${height}px` : "0px");
      setVisibleBottom(sticky ? height : bounds.bottom);
    };
    const measureScrollingHeader = () => {
      if (element.dataset.sticky === "false") setVisibleBottom(element.getBoundingClientRect().bottom);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measureScrollingHeader, { passive: true });

    let keyboardFocus = false;
    const fromKeyboard = () => { keyboardFocus = true; };
    const clearKeyboardFocus = () => { keyboardFocus = false; };
    // Browsers can dispatch focusin for the old element when a tab becomes active again.
    const onVisibilityChange = () => { if (document.hidden) clearKeyboardFocus(); };
    // Native Tab can leave an in-viewport control behind either sticky surface.
    const revealFocus = (event: FocusEvent) => {
      if (keyboardFocus && event.target instanceof HTMLElement) revealPageFocus(event.target);
    };
    document.addEventListener("keydown", fromKeyboard, true);
    document.addEventListener("pointerdown", clearKeyboardFocus, true);
    window.addEventListener("blur", clearKeyboardFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("focusin", revealFocus);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measureScrollingHeader);
      document.removeEventListener("keydown", fromKeyboard, true);
      document.removeEventListener("pointerdown", clearKeyboardFocus, true);
      window.removeEventListener("blur", clearKeyboardFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("focusin", revealFocus);
      root.style.removeProperty("--site-sticky-height");
      root.style.removeProperty("--site-visible-header-bottom");
    };
  }, []);

  return <header ref={header} className="site-header">{children}</header>;
}
