"use client";

import { useEffect, useRef, useState } from "react";
import { integrityReport, type IntegrityReportInput } from "../../../server/domain/capstone-integrity";

const idleDelayMs = 60_000;
const activityEvents = ["pointerdown", "keydown", "scroll", "input"] as const;

/** Resume the current tab's high-water marks on reload. A newly opened page starts its own checkpoint. */
function restoreCheckpoint(key: string) {
  const [navigation] = performance.getEntriesByType?.("navigation") ?? [];
  if ((navigation as PerformanceNavigationTiming | undefined)?.type !== "reload") return;
  try {
    const stored = sessionStorage.getItem(key);
    if (stored !== null) {
      const parsed = integrityReport.safeParse(JSON.parse(stored));
      if (parsed.success) return parsed.data;
    }
  } catch { /* Browser storage is optional for advisory telemetry. */ }
}

/** Match delivered capture/print shortcuts, including shifted digit keys on non-US layouts. */
export function isCaptureShortcut(event: KeyboardEvent) {
  return event.key === "PrintScreen" || event.code === "PrintScreen"
    || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p")
    || (event.metaKey && event.shiftKey && (/^Digit[345]$/.test(event.code) || /^[345]$/.test(event.key)));
}

/** Protect active materials without moving focus or reading clipboard contents. Counters are advisory only. */
export function useExamIntegrity(attemptId: string, active: boolean) {
  const exam = useRef<HTMLElement>(null);
  const latest = useRef<() => IntegrityReportInput | undefined>(() => undefined);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const storageKey = `raterready:exam-integrity:${attemptId}`;
    if (!active) {
      try { sessionStorage.removeItem(storageKey); } catch { /* Storage can be disabled. */ }
      return;
    }
    const root = exam.current;
    if (!root) return;
    const { documentId = crypto.randomUUID(), ...counters } = restoreCheckpoint(storageKey) ?? {
      blockedPasteCount: 0, captureShortcutCount: 0, awayMs: 0, focusLossCount: 0, tabSwitchCount: 0, idleMs: 0,
      documentId: undefined,
    };
    let awaySince: number | null = null;
    let wasHidden = document.visibilityState === "hidden";
    let idleStartsAt = performance.now() + idleDelayMs;
    let captureShield = false;
    let printDown = false;
    let captureTimer = 0;
    let noticeTimer = 0;
    let internalDrag: EventTarget | null = null;
    let lastAcknowledged = "";
    let lastStored = "";
    const url = `/api/capstone/${encodeURIComponent(attemptId)}/integrity`;
    function activity() {
      if (awaySince !== null) return;
      const now = performance.now();
      // Keep the last interaction precise, coalescing typing and scroll reports into the heartbeat.
      if (now > idleStartsAt) counters.idleMs += now - idleStartsAt;
      idleStartsAt = now + idleDelayMs;
    }
    function checkpoint() {
      // Sample the open interval without restarting the inactivity clock on each heartbeat.
      const now = performance.now();
      const awayMs = Math.round(counters.awayMs + (awaySince === null ? 0 : now - awaySince));
      const idleMs = Math.round(counters.idleMs + (awaySince === null ? Math.max(0, now - idleStartsAt) : 0));
      return { ...counters, documentId, awayMs, idleMs };
    }
    function remember(body: string) {
      if (body === lastStored) return;
      try {
        // Retain counters before sending. A reload can interrupt a keepalive request before acknowledgment.
        sessionStorage.setItem(storageKey, body);
        lastStored = body;
      } catch { /* Keep reporting from memory when storage is unavailable. */ }
    }
    latest.current = () => {
      const snapshot = checkpoint();
      remember(JSON.stringify(snapshot));
      return snapshot;
    };
    async function report() {
      const body = JSON.stringify(checkpoint());
      remember(body);
      if (body === lastAcknowledged) return;
      try {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" },
          body, keepalive: true, signal: AbortSignal.timeout(4000) });
        if (response.ok) lastAcknowledged = body;
      } catch { /* The next event or heartbeat retries the cumulative checkpoint. */ }
    }
    function shield() { root!.toggleAttribute("data-shielded", awaySince !== null || captureShield); }
    function leave() {
      if (awaySince !== null) return;
      awaySince = performance.now();
      counters.idleMs += Math.max(0, awaySince - idleStartsAt);
      counters.focusLossCount++;
      shield();
      void report();
    }
    function pageHide() {
      if (awaySince === null) leave();
      else void report();
    }
    function enter() {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      if (awaySince !== null) {
        const now = performance.now();
        counters.awayMs += now - awaySince;
        idleStartsAt = now + idleDelayMs;
      }
      awaySince = null;
      captureShield = false;
      printDown = false;
      shield();
      void report();
    }
    function visibility(event?: Event) {
      const hidden = document.visibilityState === "hidden";
      const switched = event?.type === "visibilitychange" && hidden && !wasHidden;
      wasHidden = hidden;
      if (switched) {
        counters.tabSwitchCount++;
        // Blur may already have opened the away interval. Still send the new switch count.
        pageHide();
      } else if (hidden || !document.hasFocus()) leave();
      else enter();
    }
    function capture(event: KeyboardEvent) {
      if (!isCaptureShortcut(event)) return;
      const printScreen = event.key === "PrintScreen" || event.code === "PrintScreen";
      // Some browsers deliver only PrintScreen keyup. Count one physical press in either case.
      if (event.type === "keyup") {
        if (!printScreen) return;
        if (printDown) { printDown = false; return; }
      } else if (printScreen) printDown = true;
      event.preventDefault();
      if (event.repeat) return;
      counters.captureShortcutCount++;
      captureShield = true;
      shield();
      window.clearTimeout(captureTimer);
      // A shortcut may leave focus in the exam. Restore automatically if no focus loss follows.
      captureTimer = window.setTimeout(() => { captureShield = false; shield(); }, 1800);
      void report();
    }
    function blockInsertion(event: ClipboardEvent | DragEvent) {
      if (!(event.target instanceof HTMLTextAreaElement) || !event.target.matches("[data-exam-response]")) return;
      if ("dataTransfer" in event && (internalDrag === event.target || !event.dataTransfer?.types.some((type) => type.startsWith("text/")))) return;
      event.preventDefault();
      counters.blockedPasteCount++;
      setNotice("Pasting and dropping external text are disabled during the exam. Type your response here.");
      window.clearTimeout(noticeTimer);
      noticeTimer = window.setTimeout(() => setNotice(""), 4500);
      void report();
    }
    function dragStart(event: DragEvent) { internalDrag = event.target; }
    function dragEnd() { internalDrag = null; }
    function blockCopy(event: ClipboardEvent) {
      if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement) return;
      const selection = window.getSelection();
      const materials = root!.querySelectorAll(".exam-material");
      if ((event.target instanceof Element && event.target.closest(".exam-material")) ||
        (selection && Array.from(materials).some((node) => selection.containsNode(node, true)))) event.preventDefault();
    }
    root.addEventListener("paste", blockInsertion);
    root.addEventListener("drop", blockInsertion);
    root.addEventListener("dragstart", dragStart);
    root.addEventListener("dragend", dragEnd);
    document.addEventListener("copy", blockCopy);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", enter);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pageHide);
    window.addEventListener("pageshow", visibility);
    for (const event of activityEvents) {
      window.addEventListener(event, activity, { capture: true, passive: true });
    }
    window.addEventListener("keydown", capture, true);
    window.addEventListener("keyup", capture, true);
    visibility();
    const heartbeat = window.setInterval(() => { void report(); }, 10000);
    return () => {
      latest.current = () => undefined;
      window.clearInterval(heartbeat);
      window.clearTimeout(captureTimer);
      window.clearTimeout(noticeTimer);
      root.removeEventListener("paste", blockInsertion);
      root.removeEventListener("drop", blockInsertion);
      root.removeEventListener("dragstart", dragStart);
      root.removeEventListener("dragend", dragEnd);
      document.removeEventListener("copy", blockCopy);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", enter);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pageHide);
      window.removeEventListener("pageshow", visibility);
      for (const event of activityEvents) {
        window.removeEventListener(event, activity, true);
      }
      window.removeEventListener("keydown", capture, true);
      window.removeEventListener("keyup", capture, true);
      root.removeAttribute("data-shielded");
    };
  }, [attemptId, active]);
  return { exam, notice, integrityCheckpoint: () => latest.current() };
}
