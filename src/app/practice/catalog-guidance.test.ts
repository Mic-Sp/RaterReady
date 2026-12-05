import { describe, expect, it } from "vitest";
import { nextUnpracticedScenario } from "../../lib/learning-progression";
import { practiceBank } from "../../../prisma/practice-bank";
import { buildPracticeCatalog } from "./catalog-guidance";

const scenarios = practiceBank.map(({ familyCode, title, difficulty, competencies }) => ({
  id: familyCode, family: { code: familyCode }, title, difficulty, competencies,
}));
const emptyActivity = {
  submittedScenarioIds: new Set<string>(), openDrafts: new Set<string>(),
};

describe("practice catalog guidance", () => {
  it("orders all 18 exercises by difficulty and gives each one a different authored practice goal", () => {
    const cards = buildPracticeCatalog([...scenarios].reverse(), emptyActivity);
    expect(cards.map(({ difficulty }) => difficulty)).toEqual([
      ...Array(6).fill("FOUNDATIONS"), ...Array(6).fill("INTERMEDIATE"), ...Array(6).fill("ADVANCED"),
    ]);
    const order = ["G1", "G2", "G3", "G4", "G5", "G6"];
    expect(cards.map(({ competencies }) => competencies[0])).toEqual([...order, ...order, ...order]);
    expect(new Set(cards.map(({ summary }) => summary)).size).toBe(18);
    expect(cards.every(({ summary }) => !summary.startsWith("Compare two responses to the “"))).toBe(true);
    expect(nextUnpracticedScenario(cards, "FOUNDATIONS", new Set())?.id).toBe("demo-generalist-g1");
  });

  it("distinguishes past practice from an open retry and never falls back to another difficulty", () => {
    const submittedScenarioIds = new Set(["demo-generalist-g1", "demo-pass-zone"]);
    const cards = buildPracticeCatalog(scenarios, { submittedScenarioIds, openDrafts: new Set(["demo-generalist-g1", "demo-generalist-g2"]) });
    expect(cards.find(({ id }) => id === "demo-generalist-g1")?.status).toBe("Retry");
    expect(cards.find(({ id }) => id === "demo-pass-zone")?.status).toBe("Practiced");
    expect(nextUnpracticedScenario(cards, "FOUNDATIONS", submittedScenarioIds)).toMatchObject({ id: "demo-generalist-g2" });
    const foundations = new Set(cards.filter((card) => card.difficulty === "FOUNDATIONS").map(({ id }) => id));
    expect(nextUnpracticedScenario(cards, "FOUNDATIONS", foundations)).toBeUndefined();
    expect(nextUnpracticedScenario(cards, "ADVANCED", foundations)?.difficulty).toBe("ADVANCED");
  });
});
