import { describe, expect, it } from "vitest";
import { practiceBank } from "../../../prisma/practice-bank";
import { capstonePracticeProgress } from "./capstone-practice";

const catalog = practiceBank.map(({ familyCode, ...item }) => ({ ...item, family: { code: familyCode } }));
const at = (level: string) => catalog.filter(item => item.difficulty === level);
const foundations = at("FOUNDATIONS");
const intermediate = at("INTERMEDIATE");
const advanced = at("ADVANCED");
const completedAt = new Date("2026-11-20");

describe("Form A practice depth", () => {
  it.each([null, { status: "COMPLETED", suggestedLevel: "FOUNDATIONS", completedAt } as const,
    { status: "SKIPPED", suggestedLevel: "INTERMEDIATE", completedAt } as const,
    { status: "COMPLETED", suggestedLevel: "INTERMEDIATE", completedAt: null } as const])(
    "requires both baseline levels with placement %j", diagnostic => {
      const incomplete = capstonePracticeProgress(catalog, [...intermediate, ...advanced], diagnostic);
      expect(incomplete).toMatchObject({ practiced: 12, total: 18, required: 12, completed: 6 });
      expect(incomplete.missing).toEqual(foundations.map(item => ({ competency: item.competencies[0], level: "FOUNDATIONS" })));
      expect(capstonePracticeProgress(catalog, [...foundations, ...intermediate], diagnostic)).toMatchObject({
        practiced: 12, required: 12, completed: 12, missing: [],
      });
    },
  );

  it.each(["INTERMEDIATE", "ADVANCED"] as const)("accepts Intermediate and Advanced practice across all six skills for %s placement", suggestedLevel => {
    const placement = { status: "COMPLETED", suggestedLevel, completedAt } as const;
    expect(capstonePracticeProgress(catalog, foundations, placement)).toMatchObject({ practiced: 6, completed: 0, required: 6 });
    const mixed = [...intermediate.slice(0, 3), ...advanced.slice(3)];
    expect(capstonePracticeProgress(catalog, mixed, placement)).toMatchObject({ practiced: 6, completed: 6, required: 6, missing: [] });
    expect(capstonePracticeProgress(catalog, [...mixed.slice(0, 5), advanced[0]], placement)).toMatchObject({
      practiced: 6, completed: 5, required: 6, missing: [{ competency: "G6", level: "INTERMEDIATE" }],
    });
  });

  it("deduplicates retries and keeps legacy credit only at the matching catalog level", () => {
    const exercise = intermediate[0];
    const attempts = [exercise, exercise, { ...exercise, difficulty: "FOUNDATIONS" as const }];
    expect(capstonePracticeProgress(catalog, attempts, null)).toMatchObject({ practiced: 1, completed: 1 });
  });
});
