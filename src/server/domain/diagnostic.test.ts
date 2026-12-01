import { describe, expect, it, vi } from "vitest";
import { diagnosticAnswersSchema, evaluateDiagnostic, type DiagnosticAnswers } from "./diagnostic";
import { nextLesson } from "../learning/service";
import { diagnosticTasks } from "../../lib/learning-content";

vi.mock("server-only", () => ({}));

const aligned = { G1: "2", G2: "1", G3: "3", G4: "0", G5: "2", G6: "1" } as const;
const distractors = { G1: "3", G2: "2", G3: "0", G4: "1", G5: "0", G6: "0" } as const;

describe("advisory diagnostic boundaries", () => {
  it("offers four distinct synthetic selections per competency with exactly one aligned option", () => {
    expect(diagnosticTasks.map(({ competency }) => competency)).toEqual(Object.keys(aligned));
    for (const { competency, prompt, options } of diagnosticTasks) {
      expect(prompt).toMatch(/^DEMO - SYNTHETIC: /);
      expect(new Set(options).size).toBe(4);
      for (const index of options.keys()) {
        const answers = diagnosticAnswersSchema.parse({ [competency]: String(index) });
        expect(evaluateDiagnostic(answers).items.find((item) => item.competency === competency)?.outcome)
          .toBe(String(index) === aligned[competency] ? "Shown in this task" : "Worth exploring");
      }
    }
  });

  it("reports unobserved competencies without inventing a placement or certification result", () => {
    const result = evaluateDiagnostic({});
    expect(result.suggestedLevel).toBeNull();
    expect(result.items).toHaveLength(6);
    expect(result.items.every((item) => item.outcome === "Not observed")).toBe(true);
    expect(result).not.toHaveProperty("passed");
    expect(result).not.toHaveProperty("finalScore");
  });

  it("gives competency-specific feedback and an advisory advanced suggestion for the full synthetic sample", () => {
    const result = evaluateDiagnostic(aligned);
    expect(result.answeredCount).toBe(6);
    expect(result.suggestedLevel).toBe("ADVANCED");
    expect(result.items.every((item) => item.outcome === "Shown in this task")).toBe(true);
  });

  it("suggests practice while leaving unanswered areas unobserved", () => {
    const result = evaluateDiagnostic({ G1: "1", G2: "1", G3: "3", G4: "0", G5: "2" });
    expect(result.suggestedLevel).toBe("INTERMEDIATE");
    expect(result.items[0].outcome).toBe("Worth exploring");
    expect(result.items[5].outcome).toBe("Not observed");
    expect(evaluateDiagnostic({ G1: "1" }).suggestedLevel).toBe("FOUNDATIONS");
  });

  it("varies actionable guidance by competency for aligned, focus and unanswered samples", () => {
    for (const answers of [{}, aligned, distractors]) {
      expect(new Set(evaluateDiagnostic(answers).items.map((item) => item.message)).size).toBe(6);
    }
    const focus = evaluateDiagnostic(distractors);
    expect(focus.items[2].message).toContain("tie");
    expect(focus.items[3].message).toContain("calculation");
    expect(focus.items[4].message).toContain("evidence");
    expect(focus.items[5].message).toContain("instructions");
  });

  it.each([[0, "FOUNDATIONS"], [1, "FOUNDATIONS"], [2, "FOUNDATIONS"], [3, "FOUNDATIONS"],
    [4, "INTERMEDIATE"], [5, "INTERMEDIATE"], [6, "ADVANCED"]] as const)(
    "recommends the expected level for %s aligned choices out of six", (count, level) => {
      const answers: DiagnosticAnswers = { ...distractors, ...Object.fromEntries(Object.entries(aligned).slice(0, count)) };
      expect(evaluateDiagnostic(answers).suggestedLevel).toBe(level);
    },
  );

  it("accepts bounded selection IDs only, not arbitrary prose, client scores or personal narratives", () => {
    expect(diagnosticAnswersSchema.safeParse({ G3: "3" }).success).toBe(true);
    expect(diagnosticAnswersSchema.safeParse({ G3: "4" }).success).toBe(false);
    expect(diagnosticAnswersSchema.safeParse({ G1: "my story" }).success).toBe(false);
    expect(diagnosticAnswersSchema.safeParse({ G1: "0", finalScore: 100 }).success).toBe(false);
    expect(diagnosticAnswersSchema.safeParse({ reasonForSkipping: "personal history" }).success).toBe(false);
  });

  it("resumes at the next unfinished lesson for that level independently of earlier completions", () => {
    const progress = [{ competency: "G1" as const, level: "FOUNDATIONS" }];
    expect(nextLesson(progress, "FOUNDATIONS")).toBe("G2");
    expect(nextLesson(progress, "ADVANCED")).toBe("G1");
    expect(progress).toHaveLength(1);
  });
});
