import type { Prisma } from "@prisma/client";
import { fixtureDate } from "./fixtures";
import { practiceBank } from "./practice-bank";

/** Supply the synthetic Marcus demo with the baseline Form A practice without rewriting existing submissions or progress. */
export async function seedDemoPractice(tx: Prisma.TransactionClient, candidateId: string) {
  for (const fixture of practiceBank.filter(({ difficulty }) => difficulty !== "ADVANCED")) {
    const scenario = await tx.scenario.findFirstOrThrow({ where: {
      family: { code: fixture.familyCode }, version: fixture.version, bank: "PRACTICE", track: "GENERALIST", isSyntheticFixture: true,
    }, select: { id: true, familyId: true } });
    const completed = await tx.submissionResponse.findFirst({ where: {
      scenario: { familyId: scenario.familyId, difficulty: fixture.difficulty, bank: "PRACTICE", track: "GENERALIST", isSyntheticFixture: true },
      attempt: { candidateId, mode: "PRACTICE", track: "GENERALIST", status: { in: ["SUBMITTED", "FINALIZED"] } },
    }, select: { id: true } });
    if (completed) continue;
    // Backdate synthetic practice to the fixture date so rerunning seed cannot satisfy Form B remediation.
    await tx.assessmentAttempt.create({ data: {
      candidateId, mode: "PRACTICE", track: "GENERALIST", level: fixture.difficulty,
      status: "SUBMITTED", startedAt: fixtureDate, submittedAt: fixtureDate, deterministicScore: 95,
      responses: { create: { scenarioId: scenario.id, position: 1, selectionsJson: fixture.answerKeyJson,
        writtenJustification: fixture.expertExplanation } },
    } });
    await tx.practiceProgress.upsert({ where: { candidateId_competency_level: {
      candidateId, competency: fixture.competencies[0], level: fixture.difficulty,
    } }, create: { candidateId, competency: fixture.competencies[0], level: fixture.difficulty }, update: { submissionCount: { increment: 1 } } });
  }
}
