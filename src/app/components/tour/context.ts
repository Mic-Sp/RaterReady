"use client";

import { createContext, type Dispatch } from "react";
import type { Command, Playback } from "./playback";

/** Null outside the running tour, including isolated lesson and lab renders. */
export const TourContext = createContext<Playback | null>(null);
export const TourCommands = createContext<Dispatch<Command>>(() => {});

/** A launch check or requested navigation can outlive the dialog. Keep this per provider
 * and remember the last destination through repeat mounts of its activity emitter.
 */
export function createTourVisit() {
  let checking = false;
  let pending: string | null = null;
  return {
    checking: () => checking,
    setChecking(value: boolean) { checking = value; },
    navigating(url: string) { pending = url; },
    arrived(url: string) {
      if (pending === url) return true;
      pending = null;
      return false;
    },
  };
}

export const TourVisit = createContext<ReturnType<typeof createTourVisit> | null>(null);
