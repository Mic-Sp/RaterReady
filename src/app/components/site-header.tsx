"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { revealPageFocus } from "./workspace-focus";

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
      document.removeEventListener("keydown", fromKeyboard, true);
      document.removeEventListener("pointerdown", clearKeyboardFocus, true);
      window.removeEventListener("blur", clearKeyboardFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("focusin", revealFocus);
      root.style.removeProperty("--site-sticky-height");
    };
  }, []);

  return <header ref={header} className="site-header">{children}</header>;
}
