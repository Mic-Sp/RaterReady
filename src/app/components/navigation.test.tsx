// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthenticatedNavigation } from "./authenticated-navigation";
import { EvaluationReference } from "./evaluation-reference";
import { RubricGuide } from "./rubric-guide";
import { setPromptingLabRecommended } from "@/components/labs/prompting-lab-progress";
import { publishWorkflowLabProgress } from "../workflow-lab/learner-progress";
import type { AuthIdentity } from "../../server/auth/accounts";

const mocks = vi.hoisted(() => ({ pathname: "/practice/synthetic-scenario", signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("../actions/session", () => ({ submitSignOut: mocks.signOut }));
const candidate: AuthIdentity = { id: "demo", accountCode: "demo-marcus", name: "Marcus Vance", role: "CANDIDATE", sessionVersion: 0, isSyntheticFixture: true, emailVerifiedAt: "2026-11-20T00:00:00.000Z", demoLabel: "DEMO - SYNTHETIC" };
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  mocks.pathname = "/practice/synthetic-scenario";
});

describe("shared authenticated navigation", () => {
  it("exposes all candidate destinations, identity and one sign-out control", async () => {
    render(<AuthenticatedNavigation user={candidate} />);
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    const [core] = within(nav).getAllByRole("list");
    expect(within(core).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Dashboard", "/dashboard"], ["Learn", "/learn"], ["Practice", "/practice"], ["Exam", "/capstone"], ["Opportunities", "/opportunities"],
    ]);
    expect(within(nav).getByRole("link", { name: "Practice", current: "location" })).toBeDefined();
    expect(screen.getByText(candidate.name)).toBeDefined();
    expect(screen.getByText("Candidate")).toBeDefined();
    expect(screen.getByText("Open Beta")).toBeDefined();
    expect(screen.queryByText("DEMO - SYNTHETIC")).toBeNull();
    const user = userEvent.setup();
    const labs = within(nav).getByText("Interactive Labs", { exact: true });
    expect(labs.closest("details")?.open).toBe(false);
    await user.click(labs);
    expect(labs.closest("details")?.open).toBe(true);
    const optional = within(nav).getByRole("list", { name: "Interactive Labs" });
    expect(within(optional).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Basic Prompting Lab", "/learn/prompting-lab"], ["Workflow Skills Lab", "/workflow-lab"], ["Technical Preview", "/technical-preview"],
    ]);
    await user.click(screen.getByRole("button", { name: "Sign Out" }));
    expect(mocks.signOut).toHaveBeenCalled();
  });

  it("marks Basic Prompting Lab as the current page in Interactive Labs", async () => {
    mocks.pathname = "/learn/prompting-lab";
    render(<AuthenticatedNavigation user={candidate} />);
    await userEvent.setup().click(screen.getByText("Interactive Labs", { exact: true }));
    const labs = within(screen.getByRole("list", { name: "Interactive Labs" }));
    expect(labs.getByRole("link", { name: "Basic Prompting Lab", current: "page" }).getAttribute("href")).toBe("/learn/prompting-lab");
    expect(labs.getByRole("link", { name: "Workflow Skills Lab" }).hasAttribute("aria-current")).toBe(false);
  });

  it("clears only the Workflow Skills Lab pill when its completion is published", async () => {
    setPromptingLabRecommended(candidate.id, true);
    render(<AuthenticatedNavigation user={candidate} workflowLab={{ recommended: true, savedProgress: "IN_PROGRESS" }} />);
    await userEvent.setup().click(screen.getByText("Interactive Labs", { exact: true }));
    const labs = within(screen.getByRole("list", { name: "Interactive Labs" }));
    const workflow = labs.getByRole("link", { name: "Workflow Skills Lab", description: "Recommended" });
    const prompting = labs.getByRole("link", { name: "Basic Prompting Lab", description: "Recommended" });
    expect(within(workflow).getByText("Recommended").className).toBe(within(prompting).getByText("Recommended").className);

    act(() => publishWorkflowLabProgress(candidate.id, "COMPLETED"));

    expect(within(workflow).queryByText("Recommended")).toBeNull();
    expect(within(prompting).getByText("Recommended")).toBeDefined();
  });

  it("keeps learning links out of reviewer navigation and provides account settings", () => {
    mocks.pathname = "/admin/reviews/demo";
    const { rerender } = render(<AuthenticatedNavigation user={{ ...candidate, role: "ADMIN_REVIEWER", name: "Michael Anthony Sprague" }} />);
    expect(within(screen.getByRole("navigation")).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Your Account" }).getAttribute("href")).toBe("/account");
    expect(screen.getByRole("link", { name: "Reviewer Console", current: "location" }).getAttribute("href")).toBe("/admin");
    expect(screen.getByText("Admin reviewer")).toBeDefined();
    mocks.pathname = "/practice";
    rerender(<AuthenticatedNavigation user={candidate} />);
    expect(screen.getByRole("link", { name: "Practice", current: "page" })).toBeDefined();
    expect(screen.queryByRole("link", { name: "Reviewer Console" })).toBeNull();
  });
});

describe("rubric and criteria reference", () => {
  it("explains weights, priorities and each criterion with synthetic examples", () => {
    render(<RubricGuide />);
    const guide = screen.getByRole("region", { name: "Understanding Rubrics & Evaluation Criteria" });
    for (const criterion of ["Factual accuracy", "Instruction following", "Safety & stated policy"]) expect(within(guide).getByText(criterion)).toBeDefined();
    expect(guide.textContent).toContain("Weights describe how much");
    expect(guide.textContent).toContain("Priorities describe which requirements take precedence");
    expect(guide.textContent).toContain("harmful, unsafe or policy-violating");
    expect(guide.textContent).toContain("guidelines supplied for that task");
    expect(guide.textContent).toContain("The examples below are fictional teaching examples");
    expect(guide.querySelector("[data-synthetic-badge]")).toBeNull();
    expect(guide.textContent).toContain("does not represent an employer’s assessment policy");
  });

  it("opens the Practice guide on demand without a forced walkthrough", async () => {
    render(<EvaluationReference includeRubricGuide />);
    const summary = screen.getByText("Seven-Step Independent Evaluation Method");
    // jsdom does not implement native summary keyboard activation; the browser suite exercises Enter.
    await userEvent.setup().click(summary);
    expect(summary.closest("details")?.open).toBe(true);
    expect(screen.getByRole("region", { name: "Understanding Rubrics & Evaluation Criteria" })).toBeDefined();
  });

  it("keeps the existing method-only reference available to other callers", () => {
    render(<EvaluationReference />);
    expect(screen.queryByText("Safety & stated policy")).toBeNull();
  });
});
