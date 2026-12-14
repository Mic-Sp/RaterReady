// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BasicPromptingLab } from "@/components/labs/BasicPromptingLab";
import { LearningActivity } from "../learning-activity";
import { createTourVisit, TourContext, TourVisit } from "./context";
import { TourOverlay } from "./overlay";
import { playback, previewMethod, safeEntry, steps } from "./playback";
import { TourProvider, TourTrigger } from "./provider";

const mocks = vi.hoisted(() => ({ router: { replace: vi.fn() }, allowed: vi.fn() }));
vi.mock("./eligibility", () => ({ canStartTour: mocks.allowed }));
vi.mock("next/navigation", () => ({
  useRouter: () => mocks.router, usePathname: () => location.pathname,
  useSearchParams: () => new URLSearchParams(location.search),
}));

afterEach(() => {
  cleanup();
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("tour playback", () => {
  it("waits for stable content, pauses on manual navigation and ends at step seven", () => {
    const start = playback(null, "play");
    expect(playback(start, "elapsed")).toBe(start);
    const ready = playback(start, "ready");
    expect(playback(ready, "back")).toBe(ready);
    expect(playback(ready, "next")).toEqual({ index: 1, paused: true, ready: false });
    const paused = playback(ready, "pause");
    expect(playback(paused, "elapsed")).toBe(paused);
    let state = playback(paused, "toggle");
    for (let index = 0; index < 7; index++) {
      expect(state?.index).toBe(index);
      state = playback(playback(state, "ready"), "elapsed");
    }
    expect(state).toBeNull();
    expect(playback(null, "manual")?.paused).toBe(true);
  });

  it("limits entry to safe pages and movement to the five fixed destinations", () => {
    for (const path of ["/diagnostic", "/capstone/123", "/practice/demo", "/technical-preview/id", "/account", "/admin"]) {
      expect(safeEntry(path)).toBe(false);
    }
    expect(safeEntry("/welcome") && safeEntry("/onboarding")).toBe(true);
    expect([...new Set(steps.map(step => step.url))]).toEqual([
      "/dashboard?tour=1", "/learn/prompting-lab", "/learn/G1?level=FOUNDATIONS", "/practice", "/capstone?tour=1",
    ]);
  });

  it.each([false, true])("restores the practice reference to open=%s", open => {
    const target = document.createElement("details");
    target.open = open;
    expect(previewMethod(target)).toBeUndefined();
    target.dataset.tour = "practice-method";
    const restore = previewMethod(target);
    expect(target.open).toBe(true);
    restore?.();
    expect(target.open).toBe(open);
  });

  it("adds only one temporary upgrade and preserves earlier selections and storage", () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    const lab = (index: number | null) => <TourContext.Provider value={index === null ? null : { index, paused: false, ready: true }}>
      <BasicPromptingLab />
    </TourContext.Provider>;
    const { rerender } = render(lab(null));
    const checks = () => screen.getAllByRole<HTMLInputElement>("checkbox").map(input => input.checked);
    fireEvent.click(screen.getAllByRole("checkbox")[1]);
    expect(checks()).toEqual([false, true, false]);
    for (const index of [1, 2]) {
      rerender(lab(index));
      expect(checks()).toEqual([true, true, false]);
    }
    rerender(lab(null));
    expect(checks()).toEqual([false, true, false]);
    expect(write).not.toHaveBeenCalled();
  });

  it("keeps a late lesson response read-only after Escape, then resumes ordinary visits", () => {
    const send = vi.fn().mockResolvedValue({});
    vi.stubGlobal("fetch", send);
    const visit = createTourVisit();
    visit.navigating(steps[3].url);
    history.replaceState(null, "", steps[3].url);
    const { rerender } = render(<TourVisit.Provider value={visit}><LearningActivity /><LearningActivity lesson /></TourVisit.Provider>);
    fireEvent(document, new Event("visibilitychange"));
    expect(send).not.toHaveBeenCalled();
    history.replaceState(null, "", "/practice");
    rerender(<TourVisit.Provider value={visit}><LearningActivity /></TourVisit.Provider>);
    expect(send).toHaveBeenCalledOnce();
  });

  it("suppresses both activity emitters on previews, during playback, and while paused", () => {
    const send = vi.fn().mockResolvedValue({});
    vi.stubGlobal("fetch", send);
    history.replaceState(null, "", "/dashboard?tour=1");
    const { rerender } = render(<LearningActivity />);
    fireEvent(document, new Event("visibilitychange"));
    expect(send).not.toHaveBeenCalled();
    for (const [index, step] of steps.entries()) {
      history.replaceState(null, "", step.url);
      for (const paused of [false, true]) {
        rerender(<TourContext.Provider value={{ paused, ready: true, index }}>
          <LearningActivity />{index === 3 && <LearningActivity lesson />}
        </TourContext.Provider>);
        fireEvent(document, new Event("visibilitychange"));
      }
    }
    expect(send).not.toHaveBeenCalled();
    history.replaceState(null, "", "/learn/G1");
    rerender(<LearningActivity lesson />);
    expect(send).toHaveBeenCalledWith("/api/learning-activity", expect.objectContaining({ body: '{"lesson":true}' }));
  });
});

function mountTour() {
  history.replaceState(null, "", "/dashboard");
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function(this: HTMLElement) {
    return new DOMRect(0, this.className === "tour-card" ? 500 : 50, 300, 100);
  });
  render(<TourProvider>
    <div className="site-frame"><TourTrigger /><main id="main-content"><div data-tour="dashboard-next" /></main></div>
    <TourOverlay />
  </TourProvider>);
  history.replaceState(null, "", "/dashboard?tour=1");
  const target = document.querySelector<HTMLElement>("[data-tour]")!;
  target.scrollIntoView = vi.fn();
  return screen.getByRole("button", { name: "Tour" });
}

describe("overlay controls", () => {
  it("blocks stale eligibility and open native dialogs", async () => {
    const trigger = mountTour();
    mocks.allowed.mockResolvedValue(false);
    await act(async () => { fireEvent.click(trigger); });
    expect(screen.queryByRole("dialog")).toBeNull();
    const modal = document.createElement("dialog");
    modal.open = true;
    trigger.after(modal);
    fireEvent.click(trigger);
    expect(mocks.allowed).toHaveBeenCalledTimes(1);
  });

  it("preserves remaining reading time, navigates without scroll and restores focus on Escape", async () => {
    const trigger = mountTour();
    mocks.allowed.mockResolvedValue(true);
    await act(async () => { fireEvent.click(trigger); });
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    expect(screen.getByText("Step 1 of 7")).toBeDefined();
    act(() => vi.advanceTimersByTime(500));
    act(() => vi.advanceTimersByTime(6000));
    fireEvent.click(screen.getByText("Pause"));
    act(() => vi.advanceTimersByTime(30000));
    expect(mocks.router.replace).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: " " });
    act(() => vi.advanceTimersByTime(5100));
    expect(mocks.router.replace).toHaveBeenCalledWith("/learn/prompting-lab", { scroll: false });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("pauses when a modal opens or the document becomes hidden", async () => {
    const trigger = mountTour();
    mocks.allowed.mockResolvedValue(true);
    await act(async () => { fireEvent.click(trigger); });
    act(() => vi.advanceTimersByTime(500));
    const modal = document.createElement("dialog");
    trigger.after(modal);
    await act(async () => { modal.open = true; });
    expect(screen.getByText("Resume")).toBeDefined();
    await act(async () => { modal.open = false; });
    fireEvent.click(screen.getByText("Resume"));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByText("Resume")).toBeDefined();
    act(() => vi.advanceTimersByTime(20000));
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it("starts paused with reduced motion and supports manual navigation and exit", async () => {
    const trigger = mountTour();
    vi.mocked(matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    mocks.allowed.mockResolvedValue(true);
    await act(async () => { fireEvent.click(trigger); });
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByText("Resume")).toBeDefined();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "ArrowRight" });
    expect(screen.getByText("Step 2 of 7")).toBeDefined();
    fireEvent.click(screen.getByText("Exit Tour"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
