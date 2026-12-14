import { tourDestination } from "@/lib/tour-intent";

export const steps = [
  { title: "Your Learning Dashboard", url: tourDestination, anchor: "dashboard-next", fallback: ["#landing-heading"],
    text: "Your dashboard suggests a next step based on your progress. This sample learner is ready for their first lesson." },
  { title: "Upgrade a Prompt", url: "/learn/prompting-lab", anchor: "prompt-upgrades", fallback: ["#prompting-module"],
    text: "Try adding one constraint to a broad request. The preview shows how a small edit can guide the response." },
  { title: "See What Changed", url: "/learn/prompting-lab", anchor: "prompt-preview", fallback: ["#output-preview-title", "#prompt-change-title"],
    text: "Compare the highlighted instruction with the simulated answer. Did the response follow the new constraint?" },
  { title: "Learn the Rubric", url: "/learn/G1?level=FOUNDATIONS", anchor: "lesson-comparison", fallback: ["#objectives-heading", "#lesson-heading"],
    text: "Skill 1 turns the request into a checklist. Check each closing time against the source, then count the sentences." },
  { title: "Practice Without a Timer", url: "/practice", anchor: "practice-overview", fallback: ["#practice-list-heading"],
    text: "Practice as often as you like and use feedback to improve. The timed exam draws from a separate set of scenarios." },
  { title: "Use the Evaluation Method", url: "/practice", anchor: "practice-method", fallback: ["#practice-list-heading"],
    text: "Open this seven-step reference whenever you need it. Apply the same criteria to both answers and support your judgment with evidence." },
  { title: "Explore the Qualification Exam", url: "/capstone?tour=1", anchor: "exam-overview", fallback: ["#capstone-heading"],
    text: "After practice, review the policy before starting the timed exam. Human review finalizes your score. This preview leaves your attempts untouched." },
] as const;

const entryPages = new Set(["/dashboard", "/onboarding", "/welcome", "/learn", "/learn/prompting-lab", "/practice", "/capstone", "/opportunities"]);

/** Only explicitly safe destinations may leave their current screen to begin a tour. */
export function safeEntry(path: string) {
  return entryPages.has(path) || /^\/learn\/G[1-6]$/.test(path);
}

export type Playback = { index: number; paused: boolean; ready: boolean };
export type Command = "next" | "back" | "toggle" | "pause" | "ready" | "elapsed" | "exit" | "play" | "manual";

/** Ignore stale timer ticks and prevent skipping over a route that has not settled. */
export function playback(state: Playback | null, command: Command): Playback | null {
  if (command === "exit") return null;
  if (!state) return command === "play" || command === "manual"
    ? { index: 0, paused: command === "manual", ready: false } : null;
  switch (command) {
    case "toggle": return { ...state, paused: !state.paused };
    case "pause": return { ...state, paused: true };
    case "ready": return { ...state, ready: true };
    case "elapsed":
    case "next":
    case "back": {
      if (!state.ready || (command === "elapsed" && state.paused)) return state;
      const index = state.index + (command === "back" ? -1 : 1);
      if (index < 0) return state;
      return index === steps.length ? null : { index, paused: state.paused || command !== "elapsed", ready: false };
    }
    default: return state;
  }
}

/** Open only the method disclosure, preserving an already open reference on cleanup. */
export function previewMethod(target: HTMLElement) {
  if (!(target instanceof HTMLDetailsElement) || target.dataset.tour !== "practice-method") return;
  const open = target.open;
  target.open = true;
  return () => { target.open = open; };
}
