import { mechanicalTraps } from "./mechanical-traps";
import { validateSentenceRange } from "../src/lib/sentence-count";
import { practiceShowcase } from "./practice-showcase";
import { practiceBank } from "./practice-bank";
import { capstoneScenarios, formBScenarios } from "./capstone-fixtures";
import { describe, expect, it } from "vitest";
import { DEMO_LABEL, demoAccounts, generalistRubric, opportunityListings, practiceScenarios } from "./fixtures";
import { expandedPracticeScenarios, practiceRubric } from "./practice-fixtures";
import { generalistPracticeCompetencies } from "../src/lib/generalist-competencies";
import { technicalPreviewScenarios, technicalRubric } from "./technical-fixtures";

describe("Stage A synthetic fixtures", () => {
  it("configures a positive, ordered sentence range and guidance for every seeded scenario", () => {
    const scenarios = [...practiceScenarios, ...expandedPracticeScenarios, ...practiceBank, practiceShowcase,
      ...technicalPreviewScenarios, ...capstoneScenarios, ...formBScenarios, ...mechanicalTraps];
    for (const { familyCode, expectedSentenceMin: min, expectedSentenceMax: max, lengthInstruction } of scenarios) {
      expect(Number.isInteger(min) && min > 0, familyCode).toBe(true);
      expect(Number.isInteger(max) && max >= min, familyCode).toBe(true);
      expect(lengthInstruction.trim(), familyCode).not.toBe("");
    }
  });

  it("seeds eight distinct optional trap families with supported keys and in-range rationales", () => {
    expect(mechanicalTraps).toHaveLength(8);
    const core = new Set(practiceBank.map(({ familyCode }) => familyCode));
    expect(new Set(mechanicalTraps.map(({ familyCode }) => familyCode)).size).toBe(8);
    for (const trap of mechanicalTraps) {
      expect(core.has(trap.familyCode)).toBe(false);
      expect(trap.answerKeyJson.verifiedSourceIds).toEqual(trap.evidenceJson.sources.map(({ id }) => id));
      expect(Object.keys(trap.answerKeyJson.rubricSelections).sort()).toEqual(["accuracy", "instructionFollowing", "safety"]);
      expect(validateSentenceRange(trap.expertExplanation, trap.expectedSentenceMin, trap.expectedSentenceMax).valid, trap.familyCode).toBe(true);
    }
  });

  it("covers every level of each practice competency and four disjoint exam families per slot", () => {
    const practice = new Set(practiceBank.map((item) => item.familyCode));
    const exam = new Set(capstoneScenarios.map((item) => item.familyCode));
    expect(practice.size).toBe(18);
    expect(exam.size).toBe(24);
    expect([...exam].some((id) => practice.has(id))).toBe(false);
    for (const code of Object.keys(generalistPracticeCompetencies)) {
      const lessons = practiceBank.filter((item) => item.competencies[0] === code);
      expect(lessons.map((item) => item.difficulty).sort()).toEqual(["ADVANCED", "FOUNDATIONS", "INTERMEDIATE"]);
      expect(capstoneScenarios.filter((item) => item.competencies[0] === code)).toHaveLength(4);
    }
    expect(formBScenarios.map((item) => item.competencies[0])).toEqual(Object.keys(generalistPracticeCompetencies));
    const allContent = [...practiceBank, ...capstoneScenarios, ...formBScenarios];
    for (const field of ["familyCode", "prompt", "responseA", "responseB"] as const) {
      const original = new Set([...practiceBank, ...capstoneScenarios].map((item) => item[field]));
      const retake = formBScenarios.map((item) => item[field]);
      expect(new Set(retake).size).toBe(6);
      expect(retake.some((text) => original.has(text))).toBe(false);
    }
    expect(formBScenarios.every((s) => s.difficulty === "ADVANCED")).toBe(true);
    for (const item of allContent) {
      for (const text of [item.prompt, item.responseA, item.responseB, item.expertExplanation, ...item.evidenceJson.sources.map((s) => s.text)]) {
        expect(text).toMatch(/^DEMO - SYNTHETIC/);
      }
      expect(item.answerKeyJson.verifiedSourceIds).toEqual(item.evidenceJson.sources.map((s) => s.id));
    }
  });

  it("contains exactly the two approved candidates and sole owner reviewer", () => {
    expect(demoAccounts.map(({ accountCode }) => accountCode)).toEqual(["demo-marcus", "demo-elena", "admin-michael"]);
    expect(demoAccounts[0]).toMatchObject({ level: "FOUNDATIONS", track: "GENERALIST", role: "CANDIDATE" });
    expect(demoAccounts[1]).toMatchObject({ level: "ADVANCED", track: "TECHNICAL_PREVIEW", role: "CANDIDATE" });
    expect(demoAccounts[2]).toMatchObject({ name: "Michael Anthony Sprague", role: "ADMIN_REVIEWER" });
  });

  it("provides distinct scenario families and marked synthetic A/B content", () => {
    expect(new Set(practiceScenarios.map(({ familyCode }) => familyCode)).size).toBe(2);
    for (const scenario of practiceScenarios) {
      for (const text of [scenario.title, scenario.prompt, scenario.responseA, scenario.responseB, scenario.expertExplanation]) {
        expect(text).toContain(DEMO_LABEL);
      }
      expect(scenario.allowedAlternativesJson.length).toBeGreaterThan(0);
      expect(scenario.allowedAlternativesJson[0]).toMatchObject({ approvedByAccountCode: "admin-michael", isSyntheticFixture: true, demoLabel: DEMO_LABEL });
      expect(scenario.allowedAlternativesJson[0].judgment).not.toBe(scenario.answerKeyJson.judgment);
    }
  });

  it("pins the 40/30/25/5 scoring distribution and written criterion bounds", () => {
    expect(generalistRubric.criteriaJson.deterministicWeights).toEqual({ evaluationJudgment: 40, rubricApplication: 30, factualVerification: 25 });
    expect(generalistRubric.criteriaJson.writtenWeight).toBe(5);
    expect(generalistRubric.criteriaJson.written.alignment.max).toBe(2);
    expect(generalistRubric.criteriaJson.written.evidence.max).toBe(2);
    expect(generalistRubric.criteriaJson.written.clarity.max).toBe(1);
  });

  it("labels external links as informational with explicit limitations", () => {
    expect(opportunityListings).toHaveLength(2);
    for (const listing of opportunityListings) {
      expect(new URL(listing.url).protocol).toBe("https:");
      expect(listing.linkType).toBe("PUBLIC_INFORMATION");
      expect(listing.title).toContain(DEMO_LABEL);
      expect(listing.limitationsNote).toContain("No guaranteed work");
    }
  });

  it("adds one synthetic practice family for every requested internal Generalist competency", () => {
    expect(expandedPracticeScenarios).toHaveLength(6);
    expect(new Set(expandedPracticeScenarios.flatMap((item) => item.competencies))).toEqual(new Set(["G1", "G2", "G3", "G4", "G5", "G6"]));
    expect(practiceRubric.version).toBe(2);
    for (const scenario of expandedPracticeScenarios) {
      expect(scenario.title).toContain(generalistPracticeCompetencies[scenario.competencies[0]]);
      for (const text of [scenario.prompt, scenario.responseA, scenario.responseB, scenario.expertExplanation]) expect(text).toContain(DEMO_LABEL);
    }
    expect(expandedPracticeScenarios.some((item) => item.answerKeyJson.judgment === "TIE")).toBe(true);
    expect(expandedPracticeScenarios.some((item) => item.allowedAlternativesJson.some((key) => key.judgment === "TIE"))).toBe(true);
  });

  it("provides six distinct original synthetic coding exercises with a separate pinned rubric and approved tie", () => {
    expect(technicalPreviewScenarios).toHaveLength(6);
    expect(new Set(technicalPreviewScenarios.map((item) => item.familyCode)).size).toBe(6);
    expect(technicalRubric.code).not.toBe(practiceRubric.code);
    expect(technicalRubric.criteriaJson.deterministicWeights).toEqual(practiceRubric.criteriaJson.deterministicWeights);
    for (const item of technicalPreviewScenarios) {
      for (const text of [item.title, item.prompt, item.responseA, item.responseB, item.expertExplanation]) expect(text).toContain(DEMO_LABEL);
      expect(item.responseA).toContain("simulated AI code/text output");
      expect(item.responseB).toContain("simulated AI code/text output");
    }
    expect(technicalPreviewScenarios[4].allowedAlternativesJson[0]).toMatchObject({ judgment: "TIE", approvedByAccountCode: "admin-michael", isSyntheticFixture: true });
  });
});
