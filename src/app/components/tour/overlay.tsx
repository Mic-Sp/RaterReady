"use client";

import { useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TourCommands, TourContext, TourVisit } from "./context";
import { steps, type Playback } from "./playback";
import { trackTarget } from "./target";

const readingTime = 11000;

/** A keyed step owns its navigation, reversible target and remaining reading time. */
function Step({ state, ring, card }: {
  state: Playback; ring: RefObject<HTMLDivElement | null>; card: RefObject<HTMLElement | null>;
}) {
  const dispatch = useContext(TourCommands);
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const current = pathname + (query ? "?" + query : "");
  const destination = steps[state.index].url;
  const origin = useRef(current);
  const sent = useRef(false);
  const visit = useContext(TourVisit);
  const [stable, setStable] = useState(false);
  const remaining = useRef(readingTime);

  useEffect(() => {
    if (current === destination) {
      return trackTarget(state.index, ring.current!, card.current!, visible => {
        // Once the route has settled, allow manual movement even if the learner scrolls away.
        setStable(visible);
        if (visible) dispatch("ready");
      });
    }
    if (current !== origin.current) {
      dispatch("exit");
      return;
    }
    if (!sent.current) {
      sent.current = true;
      visit?.navigating(destination);
      router.replace(destination, { scroll: false });
    }
    // Never keep navigating after a redirect, failed transition or lost session.
    const timeout = window.setTimeout(() => dispatch("exit"), 15000);
    return () => clearTimeout(timeout);
  }, [current, destination, router, state.index, dispatch, ring, card, visit]);

  useEffect(() => {
    if (!stable || current !== destination || state.paused || !state.ready) return;
    const started = performance.now();
    const timer = window.setTimeout(() => {
      dispatch(document.hidden || document.querySelector("dialog[open]") ? "pause" : "elapsed");
    }, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [stable, current, destination, state.ready, state.paused, dispatch]);
  return null;
}

/** Keep one focusable control surface across steps. The inactive application is restored on every exit. */
function TourDialog({ state }: { state: Playback }) {
  const dispatch = useContext(TourCommands);
  const card = useRef<HTMLElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const step = steps[state.index];
  const last = state.index === steps.length - 1;

  useLayoutEffect(() => {
    const background = document.querySelectorAll<HTMLElement>(".site-frame, .skip-link");
    background.forEach(node => { node.inert = true; });
    card.current?.focus({ preventScroll: true });
    function pauseIfBlocked() {
      if (document.hidden || document.querySelector("dialog[open]")) dispatch("pause");
    }
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) dispatch("exit");
    }
    const exit = () => dispatch("exit");
    const dialogs = new MutationObserver(pauseIfBlocked);
    dialogs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["open"] });
    pauseIfBlocked();
    window.addEventListener("popstate", exit);
    document.addEventListener("keydown", keydown);
    document.addEventListener("visibilitychange", pauseIfBlocked);
    return () => {
      dialogs.disconnect();
      window.removeEventListener("popstate", exit);
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("visibilitychange", pauseIfBlocked);
      background.forEach(node => { node.inert = false; });
      const trigger = document.querySelector<HTMLElement>(".tour-trigger") ?? document.getElementById("main-content");
      trigger?.focus();
    };
  }, [dispatch]);

  useLayoutEffect(() => {
    const message = card.current?.querySelector(".tour-message");
    if (message) message.scrollTop = 0;
  }, [state.index]);

  return <>
    <div className="tour-spotlight" ref={ring} hidden aria-hidden="true" />
    <section className="tour-card" ref={card} role="dialog" aria-modal="true" aria-labelledby="tour-title"
      aria-describedby="tour-step tour-description" tabIndex={-1} onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof Element && event.target.closest("input, textarea, select, details, [contenteditable]"))) return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          dispatch(event.key === "ArrowLeft" ? "back" : "next");
        } else if (event.key === " " && event.target === event.currentTarget) {
          event.preventDefault();
          dispatch("toggle");
        }
      }}>
      <div className="tour-message" role="region" aria-label="Tour instructions" aria-live="polite" aria-atomic="true">
        <p id="tour-step" className="eyebrow">Step {state.index + 1} of {steps.length}</p>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-description">{step.text}</p>
      </div>
      <div className="tour-controls">
        <button type="button" className="secondary-button" onClick={() => dispatch("toggle")}>{state.paused ? "Resume" : "Pause"}</button>
        <button type="button" className="secondary-button" aria-disabled={!state.ready || state.index === 0} onClick={() => dispatch("back")}>Back</button>
        <button type="button" className="primary-button" aria-disabled={!state.ready} onClick={() => dispatch("next")}>{last ? "Finish" : "Next"}</button>
        <button type="button" className="text-button" onClick={() => dispatch("exit")}>Exit Tour</button>
      </div>
    </section>
    <Step key={state.index} state={state} card={card} ring={ring} />
  </>;
}

/** Portal outside the isolated dashboard and sticky navigation stacking contexts. */
export function TourOverlay() {
  const state = useContext(TourContext);
  return state && createPortal(<TourDialog state={state} />, document.body);
}
