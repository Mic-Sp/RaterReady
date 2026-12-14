"use client";

import { useContext, useEffect, useEffectEvent, useReducer, useState, type ReactNode } from "react";
import { tourDestination } from "@/lib/tour-intent";
import { usePathname, useSearchParams } from "next/navigation";
import { createTourVisit, TourCommands, TourContext, TourVisit } from "./context";
import { canStartTour } from "./eligibility";
import { playback, safeEntry } from "./playback";

/** Keep playback in memory across the learner routes, with no draft or storage keys. */
export function TourProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(playback, null);
  const [visit] = useState(createTourVisit);
  return <TourVisit.Provider value={visit}>
    <TourCommands.Provider value={dispatch}>
      <TourContext.Provider value={state}>{children}</TourContext.Provider>
    </TourCommands.Provider>
  </TourVisit.Provider>;
}

/** The server shell gates role and active exam. Revalidate both before leaving a safe page. */
export function TourTrigger() {
  const path = usePathname();
  const dispatch = useContext(TourCommands);
  const visit = useContext(TourVisit);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const playing = useContext(TourContext) !== null;
  const query = useSearchParams().toString();
  const autoStart = useEffectEvent(() => {
    if (!playing && location.pathname + location.search === tourDestination) void start();
  });
  // Consume once per URL change. Closing on step one must not restart the tour.
  useEffect(() => { autoStart(); }, [path, query]);
  if (!safeEntry(path)) return null;

  async function start() {
    if (!visit || visit.checking() || document.querySelector("dialog[open]")) return;
    const entry = location.href;
    visit.setChecking(true);
    setChecking(true);
    setError("");
    try {
      const allowed = await canStartTour();
      if (location.href !== entry || location.pathname !== path || document.hidden || document.querySelector("dialog[open]")) return;
      if (!allowed) {
        setError("The tour is unavailable during an exam.");
        return;
      }
      dispatch(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "manual" : "play");
    } catch {
      setError("Couldn’t check tour availability. Please try again.");
    } finally {
      visit.setChecking(false);
      setChecking(false);
    }
  }
  return <>
    <button type="button" className="account-action tour-trigger" aria-label="Tour" title="Tour"
      aria-haspopup="dialog" aria-busy={checking} onClick={start}>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 3 17 10 5 17Z" /></svg>
      <span>Tour</span>
    </button>
    {error && <span role="status">{error}</span>}
  </>;
}
