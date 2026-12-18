// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { curriculumLessons } from "../../../prisma/curriculum-lessons";
import { LessonReader } from "./lesson-reader";

vi.mock("../learning/actions", () => ({ markLessonComplete: vi.fn() }));
afterEach(cleanup);
const lessons = curriculumLessons.filter((item) => item.level === "FOUNDATIONS").map(({ content, ...key }) => ({ ...key, ...content }));

describe("accessible curriculum reader boundaries", () => {
  it("labels the worked example separately from genuine instruction and maps related practice explicitly", () => {
    render(<LessonReader lesson={lessons[4]} lessons={lessons} completed={false} completedCount={2}
      relatedScenarios={[{ id: "published-example", title: "DEMO - SYNTHETIC: comparison", difficulty: "INTERMEDIATE" }]} />);
    const example = screen.getByRole("region", { name: "Worked Comparison" });
    expect(within(example).getByText(/A fictional task with simulated responses/)).toBeDefined();
    expect(within(screen.getByRole("region", { name: "Learning Objectives" })).queryByText("DEMO - SYNTHETIC")).toBeNull();
    const practice = screen.getByRole("region", { name: "Related Generalist Practice" });
    expect(within(practice).getAllByText("Synthetic practice material")).toHaveLength(1);
    expect(within(practice).getByRole("link", { name: `Practice Skill ${lessons[4].relatedPractice[0].slice(1)}` }).getAttribute("href")).toBe(`/practice?competency=${lessons[4].relatedPractice[0]}&level=${lessons[4].level}`);
    expect(screen.getByRole("link", { name: /Open practice: comparison/ }).getAttribute("href")).toBe("/practice/published-example");
    expect(screen.getByRole("progressbar", { name: "Lessons completed at this level" }).getAttribute("value")).toBe("2");
    expect(screen.getByText(/It doesn’t affect your exam score/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Complete & continue" })).toBeDefined();
    expect(document.querySelectorAll('input:not([type="hidden"]),textarea,select')).toHaveLength(0);
  });

  it("reveals the full walkthrough neutrally or with revisable rubric feedback", async () => {
    const lesson = lessons[0];
    render(<LessonReader lesson={lesson} lessons={lessons} completed={false} completedCount={0} />);
    const user = userEvent.setup();
    const card = within(screen.getByRole("region", { name: "Worked Comparison" }));
    const choices = ["Prefer Response A", "Prefer Response B", "Valid Tie"].map((name) => card.getByRole("button", { name }));
    const reveal = card.getByRole("button", { name: "Reveal walkthrough" });
    expect(card.queryByRole("heading", { name: "Reason Through the Comparison" })).toBeNull();
    for (const reason of lesson.example.reasoning) expect(card.queryByText(reason)).toBeNull();
    await user.click(reveal);
    for (const reason of lesson.example.reasoning) expect(card.getByText(reason)).toBeDefined();
    for (const choice of choices) expect(choice.getAttribute("aria-pressed")).toBe("false");
    await user.click(choices[1]);
    expect(card.getByText("Not quite — check the rubric").parentElement?.textContent).toContain("Prefer Response A");
    expect(choices[1].getAttribute("aria-pressed")).toBe("true");
    await user.click(choices[0]);
    expect(card.getByText("Aligned with rubric")).toBeDefined();
    expect(choices[0].getAttribute("aria-pressed")).toBe("true");
    expect(choices[1].getAttribute("aria-pressed")).toBe("false");
    await user.click(reveal);
    expect(card.queryByText("Aligned with rubric")).toBeNull();
    for (const choice of choices) expect(choice.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Complete & continue" }).hasAttribute("disabled")).toBe(false);
  });

  it("lets users reveal or skip the self-check without enabling a completion gate", async () => {
    render(<LessonReader lesson={lessons[0]} lessons={lessons} completed={false} completedCount={0} />);
    const user = userEvent.setup();
    const summary = screen.getByText("Reveal self-check explanation");
    // jsdom does not implement native summary keyboard activation; real-browser tests cover Enter/Space.
    await user.click(summary);
    expect(summary.closest("details")?.open).toBe(true);
    await user.click(summary);
    expect(summary.closest("details")?.open).toBe(false);
    const complete = screen.getByRole("button", { name: "Complete & continue" });
    expect(complete.hasAttribute("disabled")).toBe(false);
    expect(complete.closest("form")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /^Previous lesson:/ })).toBeNull();
    const next = screen.getByRole("link", { name: "Skip to next lesson" });
    expect(next.getAttribute("href")).toBe("/learn/G2?level=FOUNDATIONS");
    expect(next.closest("form")).toBeNull();
    expect(screen.getByRole("link", { name: "Return to Dashboard" }).getAttribute("href")).toBe("/dashboard");
    expect(screen.getByText("Background").closest("details")?.open).toBe(false);
  });

  it("offers dashboard completion on the final unread lesson", () => {
    render(<LessonReader lesson={lessons[5]} lessons={lessons} completed={false} completedCount={2} />);
    expect(screen.getByRole("button", { name: "Complete & continue" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Skip to next lesson" })).toBeNull();
  });

  it("makes the next lesson the primary link on a completed lesson", () => {
    render(<LessonReader lesson={lessons[0]} lessons={lessons} completed completedCount={1} />);
    expect(screen.getByText("Completed")).toBeDefined();
    const progress = within(screen.getByRole("region", { name: "Your Reading Progress" }));
    expect(progress.queryByRole("button")).toBeNull();
    const next = progress.getByRole("link", { name: "Next lesson" });
    expect(next.getAttribute("href")).toBe("/learn/G2?level=FOUNDATIONS");
    expect(next.classList.contains("primary-button")).toBe(true);
  });

  it("keeps completed lessons readable and the final lesson navigation bounded", async () => {
    render(<LessonReader lesson={lessons[5]} lessons={lessons} completed completedCount={1} />);
    expect(screen.queryByRole("button", { name: /^Complete &/ })).toBeNull();
    expect(screen.getByText("Completed")).toBeDefined();
    expect(screen.queryByRole("link", { name: "Next lesson" })).toBeNull();
    const dashboard = screen.getByRole("link", { name: "Return to Dashboard" });
    expect(dashboard.getAttribute("href")).toBe("/dashboard");
    expect(dashboard.classList.contains("primary-button")).toBe(true);
    expect(screen.getByRole("link", { name: /^Previous lesson:/ }).getAttribute("href")).toBe("/learn/G5?level=FOUNDATIONS");
    const footer = screen.getByText("Lesson navigation and reference", { exact: true });
    expect(footer.closest("details")?.open).toBe(false);
    await userEvent.setup().click(footer);
    expect(footer.closest("details")?.open).toBe(true);
    expect(within(screen.getByRole("navigation", { name: "Lessons in this level" })).getByRole("link", { current: "page" }).textContent).toBe(lessons[5].title);
  });
});
