"use client";

import Link from "next/link";
import { useCallback, useState, useSyncExternalStore } from "react";
import type { FoundationsRecommendation } from "../../server/learning/foundations-nudge";
import { IconBadge } from "./icon-badge";

const messages: Record<FoundationsRecommendation, string> = {
  "diagnostic-start": "Finding Intermediate tough? Because you skipped ahead via the Optional Skills Check, reviewing the Foundations track first can help lock in the core rubric mechanics.",
  "diagnostic-suggestion": "Your Optional Skills Check suggested Intermediate. Reviewing the Foundations track can help reinforce the core rubric patterns before retrying.",
  review: "Hitting a wall on this Intermediate concept? Stepping back to review the Foundations track can help reinforce the core rubric patterns before retrying.",
};

/** Show a review suggestion inline or above practice results. Dismissal is shared across both views. */
export function FoundationsNudge({ userId, recommendation, floating = false, onDismiss }: {
  userId: string;
  recommendation: FoundationsRecommendation;
  floating?: boolean;
  onDismiss?: () => void;
}) {
  const key = `raterready:dismissed-foundations-nudge:${userId}`;
  const [dismissedKey, setDismissedKey] = useState<string>();
  const subscribe = useCallback((notify: () => void) => {
    const onStorage = (event: StorageEvent) => { if (event.key === key || event.key === null) notify(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);
  const getDismissed = useCallback(() => {
    try { return localStorage.getItem(key) === "true"; } catch { return false; }
  }, [key]);
  const dismissed = useSyncExternalStore(subscribe, getDismissed, () => true);
  if (dismissed || dismissedKey === key) return null;

  return <aside className={floating ? "foundations-nudge foundations-nudge-floating" : "foundations-nudge"} aria-label="Foundations recommendation">
    <IconBadge icon="review" />
    <div>
      <p aria-live="polite">{messages[recommendation]}</p>
      <div className="lesson-action-bar">
        <Link href="/learn?level=FOUNDATIONS" className="secondary-button button-link">Review Foundations</Link>
        <button type="button" className="text-button" onClick={() => {
          try { localStorage.setItem(key, "true"); } catch { /* This view still honors dismissal if storage is unavailable. */ }
          setDismissedKey(key);
          onDismiss?.();
        }}>Dismiss</button>
      </div>
    </div>
  </aside>;
}
