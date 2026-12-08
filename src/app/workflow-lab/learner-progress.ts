"use client";

import type { WorkflowLabProgress } from "@prisma/client";
import { useCallback, useSyncExternalStore } from "react";

const localChange = "raterready:workflow-lab-change";
const inMemory = new Map<string, string>();
const progressKey = (userId: string) => `raterready:workflow-lab-progress:${userId}`;

function read(key: string) {
  try { return inMemory.get(key) ?? localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    inMemory.delete(key);
  } catch { inMemory.set(key, value); }
  window.dispatchEvent(new CustomEvent(localChange, { detail: key }));
}

function useBrowserValue(key: string, serverValue: string | null) {
  const subscribe = useCallback((notify: () => void) => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) notify(); };
    const onLocalChange = (event: Event) => { if ((event as CustomEvent<string>).detail === key) notify(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener(localChange, onLocalChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(localChange, onLocalChange);
    };
  }, [key]);
  return useSyncExternalStore(subscribe, () => read(key), () => serverValue);
}

/** Combine the account milestone with recent saves from other views of the same learner. */
export function useWorkflowLabProgress(userId: string, savedProgress: WorkflowLabProgress): WorkflowLabProgress {
  const recent = useBrowserValue(progressKey(userId), null);
  if (recent === "COMPLETED" || savedProgress === "COMPLETED") return "COMPLETED";
  if (recent === "IN_PROGRESS" || savedProgress === "IN_PROGRESS") return "IN_PROGRESS";
  return "NOT_STARTED";
}

/** Share successful milestone writes across the open views and tabs for this learner. */
export function publishWorkflowLabProgress(userId: string, progress: WorkflowLabProgress) {
  const key = progressKey(userId);
  if (progress !== "NOT_STARTED" && read(key) !== "COMPLETED") write(key, progress);
}

/** A single dismissal applies to the dashboard and Learn, scoped to the current learner. */
export function useWorkflowLabDismissal(userId: string) {
  const key = `raterready:dismissed-workflow-lab:${userId}`;
  const dismissed = useBrowserValue(key, "true") === "true";
  return { dismissed, dismiss: () => write(key, "true") };
}
