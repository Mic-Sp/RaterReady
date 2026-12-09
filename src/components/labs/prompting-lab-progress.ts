"use client";

import { useSyncExternalStore } from "react";
import { promptingModules } from "@/data/basicPromptingLab";

const progressKey = "raterready_prompt_lab_v1";
const recommendationPrefix = "raterready:prompting-lab-recommended:";
const changeEvent = "prompting-lab-progress";
const memory = new Map<string, string | null>();

function read(key: string) {
  if (memory.has(key)) return memory.get(key) ?? null;
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    // With storage blocked, the lab and its badges can still agree during this visit.
    memory.set(key, value);
  }
  window.dispatchEvent(new Event(changeEvent));
}

function subscribe(notify: () => void) {
  function onStorage({ key }: StorageEvent) {
    if (key === null || key === progressKey || key.startsWith(recommendationPrefix)) notify();
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener(changeEvent, notify);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(changeEvent, notify);
  };
}

function completedModules(saved: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(saved ?? "[]");
    if (Array.isArray(ids)) return promptingModules.map(({ id }) => id).filter(id => ids.includes(id));
  } catch {
    // An unreadable record contributes no completions.
  }
  return [];
}

/** Read the existing device-wide progress after hydration and follow resets and completions. */
export function useCompletedPromptingModules() {
  const saved = useSyncExternalStore(subscribe, () => read(progressKey), () => null);
  return completedModules(saved);
}

/** Record one completed quick check against the latest available browser progress. */
export function completePromptingModule(id: string) {
  const ids = completedModules(read(progressKey));
  if (!ids.includes(id)) write(progressKey, JSON.stringify([...ids, id]));
}

/** Reset the lab's four checks, keeping the learner's check-in suggestion available for replay. */
export function resetPromptingProgress() {
  write(progressKey, null);
}

/** Remember only the derived advice for this learner on this browser, never the check-in answers. */
export function setPromptingLabRecommended(userId: string, recommended: boolean) {
  write(recommendationPrefix + userId, recommended ? "true" : null);
}

/** Show the check-in badge after hydration while any of the four authored modules is incomplete. */
export function usePromptingLabRecommended(userId: string) {
  return useSyncExternalStore(subscribe, () => read(recommendationPrefix + userId) === "true"
    && completedModules(read(progressKey)).length < promptingModules.length, () => false);
}
