"use client";

import { TourContext, TourVisit } from "./tour/context";
import { useContext, useEffect, useEffectEvent } from "react";
import { usePathname } from "next/navigation";

/** Signal visible visits after hydration so route prefetching never counts as a visit or lesson start. */
export function LearningActivity({ lesson = false }: { lesson?: boolean }) {
  const pathname = usePathname();
  const tour = useContext(TourContext);
  const visit = useContext(TourVisit);
  // Read the latest playback state even from a visibility listener installed before launch.
  // Closing the overlay must not itself count as opening the lesson.
  const suppressed = useEffectEvent(() => !!tour || visit?.checking() ||
    new URLSearchParams(window.location.search).get("tour") === "1");
  useEffect(() => {
    // The actual reader emits its own signal only after the server has found a valid lesson.
    if (!lesson && /^\/learn\/G[1-6]\/?$/.test(pathname)) return;
    // Escape can close the overlay before a requested lesson finishes rendering.
    // Keep the marker for repeat mounts until a different page is visited.
    if (visit?.arrived(window.location.pathname + window.location.search)) return;
    const record = () => {
      if (!suppressed() && document.visibilityState === "visible") void fetch("/api/learning-activity", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lesson }),
      }).catch(() => {});
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [lesson, pathname, visit]);
  return null;
}
