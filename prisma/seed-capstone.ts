import type { Prisma } from "@prisma/client";
import { capstoneBlueprint, capstoneRubric, capstoneScenarios, capstoneScoringPolicy, capstoneSlots, formBScenarios, reviewedBlueprintVersions } from "./capstone-fixtures";
import { DEMO_LABEL, fixtureDate } from "./fixtures";

/** Additive transaction-local seed: publish a complete definition once, then preserve all pinned content and attempts on reruns. */
export async function seedCapstone(tx: Prisma.TransactionClient): Promise<void> {
  const policy = await tx.scoringPolicy.upsert({ where: { code_version: { code: capstoneScoringPolicy.code, version: capstoneScoringPolicy.version } },
    create: capstoneScoringPolicy, update: {} });
  const rubric = await tx.rubric.upsert({ where: { code_version: { code: capstoneRubric.code, version: capstoneRubric.version } }, create: capstoneRubric, update: {} });
  // Bank is part of Scenario's unique key, so reject a cross-bank family even when its scenario ID differs.
  const allScenarios = [...capstoneScenarios, ...formBScenarios];
  const overlap = await tx.scenario.findFirst({ where: { bank: "PRACTICE",
    family: { code: { in: allScenarios.map((item) => item.familyCode) } } }, select: { id: true } });
  if (overlap) throw new Error("An exam family is already present in the practice bank.");
  const seeded = [];
  for (const { familyCode, expectedSentenceMin, expectedSentenceMax, lengthInstruction, ...content } of allScenarios) {
    const family = await tx.scenarioFamily.upsert({ where: { code: familyCode }, create: { code: familyCode }, update: {} });
    const scenario = await tx.scenario.upsert({ where: { familyId_version_bank: { familyId: family.id, version: content.version, bank: "CAPSTONE" } },
      create: { ...content, expectedSentenceMin, expectedSentenceMax, lengthInstruction, familyId: family.id, rubricId: rubric.id, bank: "CAPSTONE", track: "GENERALIST", status: "PUBLISHED", publishedAt: fixtureDate }, update: { expectedSentenceMin, expectedSentenceMax, lengthInstruction },
      select: { id: true, competencies: true } });
    seeded.push({ ...scenario, familyCode });
  }
  // New starts select the latest published version; existing attempts keep their original blueprint ID.
  const formAFamilies = new Set(capstoneScenarios.map((item) => item.familyCode));
  const formBFamilies = new Set(formBScenarios.map((item) => item.familyCode));
  for (const [form, version, families] of [
    ["A", reviewedBlueprintVersions.A, formAFamilies], ["B", reviewedBlueprintVersions.B, formBFamilies],
  ] as const) {
    const members = seeded.filter((item) => families.has(item.familyCode));
    const blueprint = await tx.capstoneBlueprint.upsert({ where: { code_form_version: { code: capstoneBlueprint.code, form, version } },
      create: { ...capstoneBlueprint, form, version, scoringPolicyId: policy.id }, update: {} });
    // Membership triggers reject changes after publication, including new inserts; reruns leave it untouched.
    if (blueprint.status === "DRAFT" && blueprint.publishedAt === null) {
      for (const slot of capstoneSlots) {
        await tx.capstoneBlueprintSlot.upsert({ where: { blueprintId_position: { blueprintId: blueprint.id, position: slot.position } },
          create: { ...slot, blueprintId: blueprint.id }, update: {} });
        for (const scenario of members.filter((item) => item.competencies.includes(slot.competency))) {
          await tx.capstoneScenarioPool.upsert({ where: { blueprintId_position_scenarioId: { blueprintId: blueprint.id, position: slot.position, scenarioId: scenario.id } },
            create: { blueprintId: blueprint.id, position: slot.position, scenarioId: scenario.id }, update: {} });
        }
      }
      await tx.capstoneBlueprint.update({ where: { id: blueprint.id }, data: { status: "PUBLISHED", publishedAt: fixtureDate } });
    }
    await tx.auditEvent.createMany({ data: [{
      eventKey: `generalist-capstone-form-${form.toLowerCase()}-v${version}`, action: "SYNTHETIC_CAPSTONE_BLUEPRINT_INSTALLED",
      targetType: "SEED_VERSION", targetId: `generalist-capstone-form-${form.toLowerCase()}-v${version}`,
      metadataJson: { demoLabel: DEMO_LABEL, scenarioCount: members.length, slotCount: 6, writtenPromptCount: 3, scoringPolicyVersion: policy.version },
    }], skipDuplicates: true });
  }
}
