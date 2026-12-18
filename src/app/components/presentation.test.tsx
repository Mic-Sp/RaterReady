// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DemoBadge, OperatorSyntheticText as SyntheticText, SyntheticText as LearnerSyntheticText } from "./demo-badge";
import { WorkspaceSection } from "./workspace-section";
import { ResponseComparison } from "./response-comparison";
import { labelEvidenceSources, qualificationExamText } from "../../lib/assessment-presentation";
import { VerificationEvidence } from "./verification-evidence";

afterEach(cleanup);
describe("qualification terminology and synthetic presentation", () => {
  it("maps legacy human copy without doubling Generalist or changing internal routes/codes", () => {
    expect(qualificationExamText("Generalist capstone standard; capstone exam; capstone readiness.")).toBe("Generalist Qualification Exam standard; Generalist Qualification Exam; Generalist Qualification Exam readiness.");
    expect(qualificationExamText("/capstone/attempt demo-generalist-capstone-rubric")).toBe("/capstone/attempt demo-generalist-capstone-rubric");
  });

  it("renders known and fallback evidence under a single page disclosure", () => {
    const records = [
      { id: "demo-generalist-g2-record", text: "DEMO - SYNTHETIC: Count the blank forms in the blue drawer." },
      { id: "demo-unmapped-record", text: "Fictional reorder sheet." },
      { id: "another-record", text: "Fictional shift notes." },
    ];
    const sources = labelEvidenceSources(records);
    expect(sources.map(({ id, text }) => ({ id, text }))).toEqual(records);
    const { container } = render(<><DemoBadge /><VerificationEvidence sources={sources} /></>);
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.querySelector("strong")?.textContent))
      .toEqual(["Supply Desk Reference Card", "Reference Record 2", "Reference Record 3"]);
    expect(screen.getAllByText("DEMO - SYNTHETIC")).toHaveLength(1);
    expect(items.map((item) => item.querySelector("p")?.textContent)).toEqual([
      "Count the blank forms in the blue drawer.", "Fictional reorder sheet.", "Fictional shift notes.",
    ]);
    for (const { id } of records) expect(container.textContent).not.toContain(id);
  });

  it("renders a single readable, non-interactive badge with no redundant live announcement", () => {
    render(<DemoBadge />);
    const badge = screen.getByText("DEMO - SYNTHETIC");
    expect(badge.classList.contains("demo-badge")).toBe(true);
    expect(badge.getAttribute("data-synthetic-badge")).toBe("true");
    expect(badge.hasAttribute("role")).toBe(false);
    expect(badge.hasAttribute("aria-live")).toBe(false);
  });

  it("separates the leading marker and escapes markup while preserving inline markers", () => {
    const text = "DEMO - SYNTHETIC: capstone wording <script>alert(1)</script> DEMO - SYNTHETIC";
    const { container } = render(<p><SyntheticText>{text}</SyntheticText></p>);
    const label = container.querySelector(".synthetic-label-row");
    const body = container.querySelector(".synthetic-body");
    expect(label?.textContent).toBe("DEMO - SYNTHETIC");
    expect(label?.nextElementSibling).toBe(body);
    expect(body?.textContent).toBe("capstone wording <script>alert(1)</script> DEMO - SYNTHETIC");
    expect(body?.querySelector(".synthetic-label-row")).toBeNull();
    expect(container.querySelectorAll('[data-synthetic-badge="true"]')).toHaveLength(2);
    expect(container.querySelector("script")).toBeNull();
  });

  it("rebrands stored product/fixture text only when the presentation boundary opts in", () => {
    const { container } = render(<h1><SyntheticText rebrand>DEMO - SYNTHETIC: Generalist capstone blueprint</SyntheticText></h1>);
    expect(screen.getByRole("heading", { name: /DEMO - SYNTHETIC\s*Generalist Qualification Exam blueprint/ })).toBeDefined();
    expect(container.querySelector('[data-synthetic-badge="true"]')).not.toBeNull();
  });

  it.each([" - ", ": ", " / ", " "])("removes the leading separator %j without changing the body", (separator) => {
    const { container } = render(<p><SyntheticText>{`DEMO - SYNTHETIC${separator}Read the source: A - B.`}</SyntheticText></p>);
    expect(container.querySelector(".synthetic-body")?.textContent).toBe("Read the source: A - B.");
    expect(container.querySelector("[tabindex], [aria-live]")).toBeNull();
  });

  it("keeps standalone labels and a marker in the middle of a sentence inline", () => {
    const text = "This DEMO - SYNTHETIC: label appears in prose.";
    const { container } = render(<><p><SyntheticText>{text}</SyntheticText></p><SyntheticText>DEMO - SYNTHETIC</SyntheticText></>);
    expect(container.querySelector(".synthetic-block")).toBeNull();
    expect(container.querySelector("p")?.textContent).toBe(text);
    expect(screen.getAllByText("DEMO - SYNTHETIC")).toHaveLength(2);
  });

  it("preserves punctuation that begins the content instead of separating the marker", () => {
    const { container } = render(<SyntheticText>DEMO - SYNTHETIC /api returns -2.</SyntheticText>);
    expect(container.querySelector(".synthetic-body")?.textContent).toBe("/api returns -2.");
  });

  it("retains a plain synthetic disclosure without a learner badge", () => {
    const { container } = render(<p><LearnerSyntheticText>DEMO - SYNTHETIC: Practice &lt;example&gt;.</LearnerSyntheticText></p>);
    expect(screen.getByText("Synthetic example")).toBeDefined();
    expect(container.textContent).toContain("Practice <example>.");
    expect(container.querySelector("[data-synthetic-badge], example")).toBeNull();
  });

  it("labels Technical code once above the source and preserves indentation and escaping", () => {
    const code = '  const example = "<script>DEMO - SYNTHETIC";\n  return example;';
    const { container } = render(<ResponseComparison disclosedAbove technical responseA={`// DEMO - SYNTHETIC: simulated AI code/text output\r\n${code}`} responseB={code} />);
    const response = screen.getByRole("region", { name: "Response A" });
    expect(response.querySelector("code")?.textContent).toBe(code);
    expect(response.querySelectorAll(".demo-badge")).toHaveLength(0);
    expect(response.querySelector("header .simulation-label")?.textContent).toBe("Simulated AI output");
    expect(container.querySelector("script")).toBeNull();
  });

  it("provides distinct named task, evidence and response cards without changing reading order", () => {
    const { container } = render(<article>
      <WorkspaceSection headingId="task" title="Task Prompt" kind="task"><p>Context</p></WorkspaceSection>
      <WorkspaceSection headingId="evidence" title="Supplied Evidence" kind="evidence"><p>Source</p></WorkspaceSection>
      <ResponseComparison responseA="DEMO - SYNTHETIC: A" responseB="DEMO - SYNTHETIC: B" />
    </article>);
    expect([...container.querySelectorAll("[data-workspace-section]")].map((card) => card.getAttribute("data-workspace-section"))).toEqual(["task", "evidence", "response-a", "response-b"]);
    for (const card of container.querySelectorAll("[data-workspace-section]")) {
      expect(card.querySelector(":scope > .workspace-card-header")).not.toBeNull();
      expect(card.querySelector(":scope > .workspace-card-content")).not.toBeNull();
      expect(card.getAttribute("aria-labelledby")).toBeTruthy();
    }
    for (const response of container.querySelectorAll(".response-panel")) {
      expect(response.querySelectorAll(".demo-badge")).toHaveLength(1);
      expect(response.querySelector("header .synthetic-label-row")).not.toBeNull();
    }
    expect(screen.getByRole("region", { name: "Response A" }).querySelector(".response-copy")?.textContent).toBe("A");
  });
});

describe("response Markdown", () => {
  it("renders structured GFM under each labeled panel with a single synthetic disclosure", () => {
    const responseA = ["DEMO - SYNTHETIC: # Findings", "", "1. First", "   - **Detail**", "", "> Cited claim",
      "", "| Choice | Count |", "| --- | --- |", "| A | 24 |"].join("\n");
    const responseB = "DEMO - SYNTHETIC: ~~~js\n  const x = '<b>';\n~~~";
    render(<ResponseComparison responseA={responseA} responseB={responseB} />);
    const a = screen.getByRole("region", { name: "Response A" });
    expect(a.querySelector("h3")?.textContent).toBe("Findings");
    expect(a.querySelector("ol li ul li strong")?.textContent).toBe("Detail");
    expect(a.querySelector("blockquote")?.textContent).toContain("Cited claim");
    expect(a.querySelector("table tbody td:last-child")?.textContent).toBe("24");
    expect(a.querySelectorAll(".demo-badge")).toHaveLength(1);
    const b = screen.getByRole("region", { name: "Response B" });
    expect(b.querySelector("pre code")?.textContent).toBe("  const x = '<b>';\n");
    expect(b.querySelectorAll(".demo-badge")).toHaveLength(1);
  });

  it("shows raw HTML literally and blocks active content and external image requests", () => {
    const raw = '<script>alert(1)</script>\n\n<img src=x onerror="alert(2)">';
    const { container } = render(<ResponseComparison disclosedAbove responseA={raw}
      responseB="[unsafe](javascript:alert) ![example](https://example.com/image.png)" />);
    expect(container.querySelector("script, img, a, [onerror], .demo-badge")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.textContent).toContain('<img src=x onerror="alert(2)">');
    expect(container.textContent).toContain("unsafe");
  });
});
