import type { MouseEvent } from "react";

/** Focus a pointer-activated choice before its label forwards the native click. */
export function preserveChoicePointerFocus(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || event.detail === 0 || !(event.target instanceof Element)) return;
  const control = event.target.closest<HTMLLabelElement>("label.radio-choice")?.control;
  if (control instanceof HTMLInputElement && (control.type === "radio" || control.type === "checkbox")
    && !control.matches(":disabled") && control !== document.activeElement) {
    // Preserve the native checked state and change event while suppressing the focus scroll.
    control.focus({ preventScroll: true });
  }
}

/** Reveal page focus with one correction that accounts for both sticky surfaces. */
export function revealPageFocus(target: HTMLElement) {
  const main = target.closest("#main-content");
  // The fixed practice notice has its own viewport offset.
  if (!main || target.closest("dialog[open], .foundations-nudge-floating")) return;
  const header = document.querySelector('.site-header[data-sticky="true"]');
  let top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
  const toolbar = main.querySelector<HTMLElement>(".workspace-status-bar");
  if (toolbar && (toolbar.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING) && !toolbar.contains(target)) {
    const bounds = toolbar.getBoundingClientRect();
    if (bounds.height > 0 && bounds.top <= parseFloat(getComputedStyle(toolbar).top) + 1) top = Math.max(top, bounds.bottom);
  }
  top += 8;

  const bounds = target.getBoundingClientRect();
  const bottom = window.innerHeight - 8;
  if (bounds.top < top) window.scrollBy({ top: bounds.top - top, behavior: "instant" });
  else if (bounds.bottom > bottom) window.scrollBy({ top: Math.min(bounds.bottom - bottom, bounds.top - top), behavior: "instant" });
}

/** Move focus deliberately to submitted feedback or validation and reveal it below the sticky UI. */
export function focusEvaluationFeedback(target: HTMLElement | null) {
  if (!target) return;
  target.focus({ preventScroll: true });
  revealPageFocus(target);
}
