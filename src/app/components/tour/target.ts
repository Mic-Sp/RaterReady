import { previewMethod, steps } from "./playback";

/** Wait for route content, then track only the visible portion above the controls.
 * The document already reserves the site header in scroll-padding.
 */
export function trackTarget(index: number, ring: HTMLElement, card: HTMLElement, onStable: (stable: boolean) => void) {
  const step = steps[index];
  const message = card.querySelector<HTMLElement>(".tour-message");
  let target: HTMLElement | null = null;
  let restore: (() => void) | undefined;
  let frame = 0;
  let settle = 0;
  let stable = false;

  function measure() {
    frame = 0;
    if (!target?.isConnected) return;
    // At high zoom the message scrolls separately to keep all four controls reachable.
    if (message) message.tabIndex = message.scrollHeight > message.clientHeight ? 0 : -1;
    const bounds = target.getBoundingClientRect();
    const header = document.querySelector('.site-header[data-sticky="true"]');
    const mini = document.querySelector("#main-content .lesson-mini-header");
    const top = Math.max(0, bounds.top, header?.getBoundingClientRect().bottom ?? 0,
      mini && getComputedStyle(mini).position === "sticky" ? mini.getBoundingClientRect().bottom : 0);
    const bottom = Math.min(card.getBoundingClientRect().top - 12, bounds.bottom);
    const visible = bottom > top && bounds.width > 0;
    ring.hidden = !visible;
    if (visible) Object.assign(ring.style, {
      left: bounds.left + "px", width: bounds.width + "px", top: top + "px", height: bottom - top + "px",
    });
    clearTimeout(settle);
    if (stable) {
      stable = false;
      onStable(false);
    }
    if (visible) settle = window.setTimeout(() => {
      stable = true;
      onStable(true);
    }, 220);
  }

  function queueMeasure() {
    if (!frame) frame = requestAnimationFrame(measure);
  }

  function align(behavior: ScrollBehavior) {
    if (!target?.isConnected) return;
    const mini = document.querySelector("#main-content .lesson-mini-header");
    const margin = mini && getComputedStyle(mini).position === "sticky" ? mini.getBoundingClientRect().height : 0;
    const original = target.style.scrollMarginTop;
    target.style.scrollMarginTop = margin + 10 + "px";
    target.scrollIntoView({ block: "start", behavior });
    target.style.scrollMarginTop = original;
  }

  // Font zoom can grow a non-sticky header by an entire viewport. Re-align after
  // layout changes, leaving ordinary scrolling and the first smooth scroll alone.
  let measured = false;
  const resize = new ResizeObserver(() => {
    if (measured) align("instant");
    measured = true;
    queueMeasure();
  });
  const observer = new MutationObserver(() => resolve(false));
  function resolve(fallback: boolean) {
    const main = document.getElementById("main-content");
    if (!main) return;
    target = main.querySelector<HTMLElement>(`[data-tour="${step.anchor}"]`);
    if (!target && fallback) {
      for (const selector of step.fallback) {
        target = main.querySelector<HTMLElement>(selector);
        if (target) break;
      }
      target ??= main.querySelector("h1") ?? main;
    }
    if (!target) return;
    observer.disconnect();
    clearTimeout(deadline);
    restore = previewMethod(target);
    align(matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth");
    const header = document.querySelector(".site-header");
    if (header) resize.observe(header);
    resize.observe(target);
    resize.observe(card);
    if (message) resize.observe(message);
    resize.observe(main);
    window.addEventListener("scroll", queueMeasure, { passive: true });
    window.addEventListener("resize", queueMeasure);
    queueMeasure();
  }

  const deadline = window.setTimeout(() => resolve(true), 1600);
  observer.observe(document.getElementById("main-content") ?? document.body, { childList: true, subtree: true });
  resolve(false);
  return () => {
    observer.disconnect();
    resize.disconnect();
    window.removeEventListener("scroll", queueMeasure);
    window.removeEventListener("resize", queueMeasure);
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    clearTimeout(settle);
    restore?.();
    ring.hidden = true;
  };
}
