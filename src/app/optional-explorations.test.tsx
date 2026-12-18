// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WorkflowLabPage from "./workflow-lab/page";
import TechnicalPreviewPage from "./technical-preview/page";
import TechnicalExercisePage from "./technical-preview/[scenarioId]/page";
import { technicalPreviewScenarios } from "../../prisma/technical-fixtures";
import { technicalPreviewCompetencies } from "../lib/technical-preview-content";

const mocks = vi.hoisted(() => ({
  guard: vi.fn(), list: vi.fn(), load: vi.fn(), notFound: vi.fn(),
  db: { candidateProfile: { findUniqueOrThrow: async () => ({ workflowLabProgress: "NOT_STARTED" }) } },
}));
vi.mock("server-only", () => ({}));
vi.mock("../server/auth/page-access", () => ({ requirePageRole: mocks.guard }));
vi.mock("../lib/prisma", () => ({ prisma: mocks.db }));
vi.mock("./workflow-lab/actions", () => ({ recordWorkflowLabProgress: async () => "IN_PROGRESS" }));
vi.mock("../server/practice/workspace", () => ({ listPracticeScenarios: mocks.list, loadPracticeWorkspace: mocks.load }));
vi.mock("./practice/workspace", () => ({ PracticeWorkspace: () => null }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, useSearchParams: () => new URLSearchParams() }));

beforeEach(() => { vi.resetAllMocks(); mocks.guard.mockResolvedValue({ id: "guarded-learner" }); mocks.list.mockResolvedValue([]); });
afterEach(cleanup);

describe("optional exploration boundaries and semantics", () => {
  it("frames the lab as optional setup with one active example and a collapsed lesson reference", async () => {
    const { container } = render(await WorkflowLabPage());
    expect(screen.getByText(/Optional five-minute setup guide/)).toBeDefined();
    const setup = screen.getByRole("region", { name: "Set Up Your Workspace" });
    const steps = within(setup).getByRole("navigation", { name: "Setup steps" });
    expect(within(steps).getAllByRole("button")).toHaveLength(5);
    const panel = within(setup).getByRole("region", { name: "Arrange Your Comparison Windows" });
    expect(within(setup).queryByRole("region", { name: "Set Up Tabs and Zoom" })).toBeNull();
    expect(within(panel).getByText("Why this matters.")).toBeDefined();
    expect(within(panel).getByText("Synthetic practice material")).toBeDefined();
    expect(within(panel).getByText("Rushed setup")).toBeDefined();
    expect(within(panel).getByText("Ready workspace")).toBeDefined();
    expect(screen.getByRole("link", { name: "Try these habits in Generalist practice" }).getAttribute("href")).toBe("/practice");
    expect(screen.getByRole("link", { name: "Return to Dashboard" }).getAttribute("href")).toBe("/dashboard");
    const reference = screen.getByText("Reference: The Seven-Step Evaluation Method (taught in the lessons)");
    expect(container.querySelector("article")?.lastElementChild).toBe(reference.closest("details"));
    expect(reference.closest("details")?.open).toBe(false);
    await userEvent.setup().click(reference);
    expect(screen.getByRole("link", { name: "Open the Generalist lessons" }).getAttribute("href")).toBe("/learn");
  });

  it("keeps the setup checks client-only and preserves optional and assessment rules disclosures", async () => {
    render(await WorkflowLabPage());
    expect(screen.getByText(/Optional five-minute setup guide/).textContent).toContain("never graded");
    expect(screen.getByRole("complementary", { name: "Follow the Assessment’s Own Rules" }).textContent).toContain("third-party assessment or employer");
    await userEvent.setup().click(screen.getByRole("radio", { name: "One window is easier to read" }));
    expect(screen.getByText("1 of 5 complete")).toBeDefined();
    expect(screen.getByRole("region", { name: "Set Up Your Workspace" }).querySelector("form")).toBeNull();
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.load).not.toHaveBeenCalled();
  });

  it("fixes the preview catalog/workspace track before loading any learner-facing metadata", async () => {
    render(await TechnicalPreviewPage());
    expect(screen.getByRole("complementary").textContent).toContain("do not grant a Technical credential or Generalist exam credit");
    expect(mocks.list).toHaveBeenCalledWith(mocks.db, {}, "TECHNICAL_PREVIEW");
    mocks.load.mockResolvedValue({ scenario: { id: "preview-id" }, draft: null });
    await TechnicalExercisePage({ params: Promise.resolve({ scenarioId: "preview-id" }) });
    expect(mocks.load).toHaveBeenCalledWith(mocks.db, "guarded-learner", "preview-id", "TECHNICAL_PREVIEW");
  });

  it("renders scenario families in Technical curriculum order with distinct summaries and no Generalist references", async () => {
    mocks.list.mockResolvedValue(technicalPreviewScenarios.map(({ familyCode, title, difficulty, competencies, version }) => ({
      id: familyCode, family: { code: familyCode }, title, difficulty, competencies, version,
    })).sort((a, b) => a.title.localeCompare(b.title)));
    const { container } = render(await TechnicalPreviewPage());
    const cards = within(screen.getByRole("article", { name: "Technical Preview" })).getAllByRole("article");
    expect(cards.map((card) => card.querySelector(".competency-tag")?.textContent)).toEqual([
      "Technical Skill 1 · Foundations", "Technical Skill 2 · Foundations", "Technical Skill 3 · Intermediate Practice", "Technical Skill 4 · Intermediate Practice", "Technical Skill 5 · Advanced Calibration", "Technical Skill 6 · Advanced Calibration",
    ]);
    const options = within(screen.getByLabelText("Technical Competency")).getAllByRole<HTMLOptionElement>("option");
    expect(options.map(({ value }) => value)).toEqual(["", "T1", "T2", "T3", "T4", "T5", "T6"]);
    for (const [index, { familyCode, summary }] of technicalPreviewCompetencies.entries()) {
      expect(within(cards[index]).getByText(summary, { exact: true })).toBeDefined();
      expect(within(cards[index]).getByRole("link", { name: "Open Scenario" }).getAttribute("href")).toBe(`/technical-preview/${familyCode}`);
    }
    expect(container.textContent).not.toMatch(/\b[GT][1-6]\b/);
  });

  it("denies unauthorized roles before any catalog, draft or exercise lookup", async () => {
    mocks.guard.mockRejectedValue(new Error("Forbidden"));
    for (const page of [WorkflowLabPage, TechnicalPreviewPage, () => TechnicalExercisePage({ params: Promise.resolve({ scenarioId: "private" }) })]) {
      await expect(page()).rejects.toThrow("Forbidden");
    }
    expect(mocks.guard).toHaveBeenCalledWith("CANDIDATE");
    expect(mocks.list).not.toHaveBeenCalled(); expect(mocks.load).not.toHaveBeenCalled();
  });
});
