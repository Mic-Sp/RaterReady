"use client";

import { useEffect, useRef, useState } from "react";
import type { IntegrityCounters } from "../../../server/domain/capstone-integrity";

/** Match delivered capture/print shortcuts, including shifted digit keys on non-US layouts. */
export function isCaptureShortcut(event: KeyboardEvent) {
  return event.key === "PrintScreen" || event.code === "PrintScreen"
    || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p")
    || (event.metaKey && event.shiftKey && (/^Digit[345]$/.test(event.code) || /^[345]$/.test(event.key)));
}

/** Protect active materials without moving focus or reading clipboard contents. Counters are advisory only. */
export function useExamIntegrity(attemptId: string, active: boolean) {
  const exam = useRef<HTMLElement>(null);
  const latest = useRef<() => (IntegrityCounters & { documentId: string }) | undefined>(() => undefined);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const root = exam.current;
    if (!active || !root) return;
    const documentId = crypto.randomUUID();
    const counters: IntegrityCounters = { blockedPasteCount: 0, captureShortcutCount: 0, awayMs: 0, focusLossCount: 0 };
    let awaySince: number | null = null;
    let captureShield = false;
    let printDown = false;
    let captureTimer = 0;
    let noticeTimer = 0;
    let internalDrag: EventTarget | null = null;
    let lastAcknowledged = "";
    const url = `/api/capstone/${encodeURIComponent(attemptId)}/integrity`;
    function checkpoint() {
      const awayMs = Math.round(counters.awayMs + (awaySince === null ? 0 : performance.now() - awaySince));
      return { ...counters, documentId, awayMs };
    }
    latest.current = checkpoint;
    async function report() {
      const body = JSON.stringify(checkpoint());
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
      counters.focusLossCount++;
      shield();
      void report();
    }
    function pageHide() {
      if (awaySince === null) leave();
      else void report();
    }
    function enter() {
      if (document.hidden) return;
      if (awaySince !== null) counters.awayMs += performance.now() - awaySince;
      awaySince = null;
      captureShield = false;
      printDown = false;
      shield();
      void report();
    }
    function visibility() {
      if (document.hidden || !document.hasFocus()) leave();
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
      window.removeEventListener("keydown", capture, true);
      window.removeEventListener("keyup", capture, true);
      root.removeAttribute("data-shielded");
    };
  }, [attemptId, active]);
  return { exam, notice, integrityCheckpoint: () => latest.current() };
}
