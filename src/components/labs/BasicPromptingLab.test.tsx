// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { promptingModules } from "@/data/basicPromptingLab";
import { BasicPromptingLab } from "./BasicPromptingLab";
import { PromptingLabRecommendation } from "./PromptingLabRecommendation";
import { setPromptingLabRecommended } from "./prompting-lab-progress";

const storageKey = "raterready_prompt_lab_v1";
const learner = "prompting-hydration-learner";
const titles = [
  "Clarity and Specificity",
  "Context and Constraints",
  "Output Formatting",
  "Grounding and Fact Safety",
];

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(storageKey);
  setPromptingLabRecommended(learner, false);
  vi.restoreAllMocks();
});

function moduleNavigation() {
  return within(screen.getByRole("navigation", { name: "Prompting Modules" }));
}

describe("Basic Prompting Lab", () => {
  it("navigates all four modules with Title Case headings and a return link", async () => {
    const user = userEvent.setup();
    render(<BasicPromptingLab />);

    const navigation = moduleNavigation();
    expect(navigation.getAllByRole("button")).toHaveLength(4);
    expect(screen.getByRole("heading", { name: titles[0], level: 3 })).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Next Module" }));
    expect(document.activeElement).toBe(navigation.getByRole("button", { name: /^Context and Constraints/ }));

    for (const title of titles) {
      await user.click(navigation.getByRole("button", { name: new RegExp(`^${title}`) }));
      const panel = within(screen.getByRole("region", { name: title }));
      expect(panel.getByRole("heading", { name: title, level: 3 })).toBeDefined();
      expect(panel.getByRole("heading", { name: "Quick Check" })).toBeDefined();
      expect(panel.getByRole("heading", { name: "Why It Matters for Raters" })).toBeDefined();
      expect(navigation.getByRole("button", { current: "step" }).textContent).toContain(title);
    }

    expect(screen.getByRole("link", { name: "Back to Learn" }).getAttribute("href")).toBe("/learn");
    expect(screen.queryByRole("link", { name: "Start Rubric Practice" })).toBeNull();
  });

  it.each(promptingModules)("updates the prompt, output and callouts for $title", async (lesson) => {
    const user = userEvent.setup();
    render(<BasicPromptingLab />);
    await user.click(moduleNavigation().getByRole("button", { name: new RegExp(`^${lesson.title}`) }));
    const mode = within(screen.getByRole("group", { name: "Compare Mode" }));
    const weak = mode.getByRole<HTMLInputElement>("radio", { name: "Weak Prompt" });
    const structured = mode.getByRole<HTMLInputElement>("radio", { name: "Structured Prompt" });
    const pills = within(screen.getByRole("group", { name: "Prompt Upgrades" }));
    const prompt = within(screen.getByRole("region", { name: "Prompt Preview" }));
    const output = within(screen.getByRole("region", { name: "AI Output Preview" }));
    const callout = within(screen.getByRole("complementary", { name: "What Changed and Why" }));

    function expectOutput(expected: string | readonly string[]) {
      if (typeof expected === "string") {
        expect(output.getByText(expected)).toBeDefined();
        expect(output.queryByRole("list")).toBeNull();
      } else {
        expect(output.getAllByRole("listitem").map(item => item.textContent)).toEqual(expected);
      }
    }

    expect(weak.checked).toBe(true);
    expect(prompt.getByText(lesson.prompt)).toBeDefined();
    expect(output.getByText("Synthetic practice material")).toBeDefined();
    expectOutput(lesson.outputs[0]);

    await user.click(structured);
    expect(structured.checked).toBe(true);
    expectOutput(lesson.outputs[7]);
    for (const [index, upgrade] of lesson.upgrades.entries()) {
      const pill = pills.getByRole<HTMLInputElement>("checkbox", { name: upgrade.label });
      expect(pill.checked).toBe(true);
      expect(prompt.getByText(upgrade.addition).tagName).toBe("STRONG");
      expect(callout.getByText(upgrade.improvement)).toBeDefined();

      await user.click(pill);
      expect(pill.checked).toBe(false);
      expect(prompt.queryByText(upgrade.addition)).toBeNull();
      expect(callout.queryByText(upgrade.improvement)).toBeNull();
      expectOutput(lesson.outputs[7 - 2 ** index]);
      await user.click(pill);
      expectOutput(lesson.outputs[7]);
    }

    await user.click(weak);
    expect(weak.checked).toBe(true);
    expectOutput(lesson.outputs[0]);
    expect(callout.getByText(lesson.baselineObservation)).toBeDefined();

    const firstUpgrade = lesson.upgrades[0];
    await user.click(pills.getByRole("checkbox", { name: firstUpgrade.label }));
    expect(structured.checked).toBe(true);
    expect(prompt.getByText(firstUpgrade.addition)).toBeDefined();
    expectOutput(lesson.outputs[1]);
  });

  it("gives immediate feedback, saves each completed module once and opens rubric practice", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<BasicPromptingLab />);
    const firstCheck = within(screen.getByRole("region", { name: "Quick Check" }));

    await user.click(firstCheck.getByRole("radio", { name: "A History of Book Swaps" }));
    expect(firstCheck.getByRole("status").textContent).toContain("A new visitor also needs an invitation");
    expect(screen.getByText("1 of 4 Modules Completed")).toBeDefined();
    expect(window.localStorage.getItem(storageKey)).toBe('["clarity"]');
    expect(moduleNavigation().getByRole("button", { name: /^Clarity and Specificity.*Completed$/ })).toBeDefined();

    await user.click(firstCheck.getByRole("radio", { name: "A Welcome With a Simple Next Step" }));
    expect(firstCheck.getByRole("status").textContent).toContain("serves both the purpose and the audience");
    expect(screen.getByText("1 of 4 Modules Completed")).toBeDefined();
    expect(window.localStorage.getItem(storageKey)).toBe('["clarity"]');

    unmount();
    render(<BasicPromptingLab />);
    expect(screen.getByText("1 of 4 Modules Completed")).toBeDefined();
    for (const lesson of promptingModules.slice(1)) {
      await user.click(moduleNavigation().getByRole("button", { name: lesson.title }));
      await user.click(screen.getByRole("radio", { name: lesson.answers[0].label }));
    }

    expect(screen.getByText("4 of 4 Modules Completed")).toBeDefined();
    expect(screen.getByRole("link", { name: "Start Rubric Practice" }).getAttribute("href")).toBe("/practice");

    await user.click(screen.getByRole("button", { name: "Reset Progress" }));
    expect(window.localStorage.getItem(storageKey)).toBeNull();
    expect(screen.getByText("0 of 4 Modules Completed")).toBeDefined();
    expect(screen.getByRole("heading", { name: titles[0], level: 3 })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Start Rubric Practice" })).toBeNull();
  });

  it("hydrates the server markup and then restores browser progress and the recommendation without warnings", () => {
    window.localStorage.setItem(storageKey, '["clarity","grounding"]');
    setPromptingLabRecommended(learner, true);
    const container = document.createElement("div");
    const view = <><PromptingLabRecommendation userId={learner} /><BasicPromptingLab /></>;
    container.innerHTML = renderToString(view);
    document.body.append(container);
    const markup = within(container);
    const firstHeading = markup.getByRole("heading", { name: titles[0], level: 3 });
    expect(markup.getByText("0 of 4 Modules Completed")).toBeDefined();
    expect(markup.queryByText("Recommended")).toBeNull();

    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(view, { container, hydrate: true, onRecoverableError });

    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
    expect(markup.getByRole("heading", { name: titles[0], level: 3 })).toBe(firstHeading);
    expect(markup.getByText("2 of 4 Modules Completed")).toBeDefined();
    expect(markup.getByText("Recommended")).toBeDefined();
    expect(moduleNavigation().getAllByRole("button", { name: /Completed$/ })).toHaveLength(2);
  });
});
