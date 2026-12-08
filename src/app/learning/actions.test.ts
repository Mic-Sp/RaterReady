import { beforeEach, describe, expect, it, vi } from "vitest";
import { chooseLevel, completeWelcomeCheckIn, beginSkillsCheck, skipSkillsCheck, markLessonComplete } from "./actions";
import { submitDiagnostic } from "../diagnostic/actions";

const mocks = vi.hoisted(() => ({ requireCandidate: vi.fn(), getLevelContinuation: vi.fn(), selectLearningLevel: vi.fn(), startDiagnostic: vi.fn(), skipDiagnostic: vi.fn(), completeLesson: vi.fn(), getCurriculumLessons: vi.fn(), saveDiagnostic: vi.fn(), redirect: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../../lib/auth", () => ({ requireCandidate: mocks.requireCandidate }));
vi.mock("../../lib/prisma", () => ({ prisma: "TEST_DB" }));
vi.mock("../../server/learning/service", async (original) => ({ ...await original<typeof import("../../server/learning/service")>(), ...mocks }));
vi.mock("../../server/learning/progression", () => ({ getLevelContinuation: mocks.getLevelContinuation }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireCandidate.mockResolvedValue({ id: "authenticated-candidate" });
  mocks.redirect.mockImplementation((path) => { throw new Error(`REDIRECT:${path}`); });
});

describe("candidate learning Server Action boundaries", () => {
  it("uses the guarded learner and explicit level rather than a posted identity or placement suggestion", async () => {
    const form = new FormData();
    form.set("level", "ADVANCED");
    form.set("candidateId", "another-user");
    form.set("suggestedLevel", "FOUNDATIONS");
    await expect(chooseLevel(form)).rejects.toThrow("REDIRECT:/dashboard");
    expect(mocks.selectLearningLevel).toHaveBeenCalledWith("TEST_DB", "authenticated-candidate", "ADVANCED", { firstChoiceOnly: false });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/welcome");
  });

  it("rejects an invalid level from a welcome choice before writing a profile", async () => {
    const form = new FormData(); form.set("level", "EXPERT");
    await expect(completeWelcomeCheckIn(form)).rejects.toThrow("REDIRECT:/onboarding?notice=invalid-level");
    expect(mocks.selectLearningLevel).not.toHaveBeenCalled();
  });

  it("redirects a stale welcome form to the dashboard without reopening placement", async () => {
    const form = new FormData(); form.set("level", "ADVANCED");
    mocks.selectLearningLevel.mockResolvedValueOnce(null);
    await expect(completeWelcomeCheckIn(form)).rejects.toThrow("REDIRECT:/dashboard");
    expect(mocks.selectLearningLevel).toHaveBeenCalledWith("TEST_DB", "authenticated-candidate", "ADVANCED", { firstChoiceOnly: true });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("allows skipping before answering anything without requesting an explanation", async () => {
    mocks.skipDiagnostic.mockResolvedValue({ onboardingCompletedAt: null });
    await expect(skipSkillsCheck()).rejects.toThrow("REDIRECT:/onboarding?notice=diagnostic-skipped");
    expect(mocks.skipDiagnostic).toHaveBeenCalledWith("TEST_DB", "authenticated-candidate");
  });

  it("drops posted scores and identities from diagnostic persistence", async () => {
    const form = new FormData();
    form.set("G1", "0"); form.set("revision", "0"); form.set("intent", "finish");
    form.set("finalScore", "100"); form.set("candidateId", "another-user");
    await expect(submitDiagnostic(form)).rejects.toThrow("REDIRECT:/diagnostic?notice=completed");
    expect(mocks.saveDiagnostic).toHaveBeenCalledWith("TEST_DB", "authenticated-candidate", { G1: "0" }, 0, true);
  });

  it("enforces candidate authorization before every mutation", async () => {
    mocks.requireCandidate.mockRejectedValue(new Error("Forbidden"));
    for (const action of [() => chooseLevel(new FormData()), () => completeWelcomeCheckIn(new FormData()), beginSkillsCheck, skipSkillsCheck, () => markLessonComplete(new FormData()), () => submitDiagnostic(new FormData())]) {
      await expect(action()).rejects.toThrow("Forbidden");
    }
    expect(mocks.selectLearningLevel).not.toHaveBeenCalled();
    expect(mocks.startDiagnostic).not.toHaveBeenCalled();
    expect(mocks.skipDiagnostic).not.toHaveBeenCalled();
    expect(mocks.completeLesson).not.toHaveBeenCalled();
    expect(mocks.saveDiagnostic).not.toHaveBeenCalled();
  });

  it("records only guarded reading progress, ignoring posted certification claims or self-check answers", async () => {
    mocks.completeLesson.mockResolvedValue({ level: "INTERMEDIATE", competency: "G4" });
    mocks.getCurriculumLessons.mockResolvedValue([{ competency: "G4" }, { competency: "G5" }, { competency: "G6" }]);
    const form = new FormData();
    form.set("level", "INTERMEDIATE"); form.set("competency", "G4");
    form.set("candidateId", "another-user"); form.set("passed", "true"); form.set("finalScore", "100"); form.set("selfCheck", "wrong");
    form.set("next", "https://example.invalid");
    await expect(markLessonComplete(form)).rejects.toThrow("REDIRECT:/learn/G5?level=INTERMEDIATE");
    expect(mocks.completeLesson).toHaveBeenCalledWith("TEST_DB", "authenticated-candidate", "INTERMEDIATE", "G4");
    expect(mocks.getCurriculumLessons).toHaveBeenCalledWith("TEST_DB", "INTERMEDIATE");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/dashboard");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/learn", "layout");
  });

  it("continues to the next same-level scenario after saving the last published lesson", async () => {
    mocks.completeLesson.mockResolvedValue({ level: "ADVANCED", competency: "G6" });
    mocks.getCurriculumLessons.mockResolvedValue([{ competency: "G5" }, { competency: "G6" }]);
    mocks.getLevelContinuation.mockResolvedValue({ kind: "practice", scenarioId: "advanced-next", level: "ADVANCED" });
    const form = new FormData();
    form.set("level", "ADVANCED"); form.set("competency", "G6");
    await expect(markLessonComplete(form)).rejects.toThrow("REDIRECT:/practice/advanced-next");
  });
});
