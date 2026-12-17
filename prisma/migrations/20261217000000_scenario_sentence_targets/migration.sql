BEGIN;

-- AlterTable
ALTER TABLE "Scenario" ADD COLUMN     "expectedSentenceMax" INTEGER,
ADD COLUMN     "expectedSentenceMin" INTEGER,
ADD COLUMN     "lengthInstruction" TEXT;

ALTER TABLE "Scenario" ADD CONSTRAINT "Scenario_sentence_range_check" CHECK (
  ("expectedSentenceMin" IS NULL AND "expectedSentenceMax" IS NULL)
  OR ("expectedSentenceMin" IS NOT NULL AND "expectedSentenceMax" IS NOT NULL
    AND "expectedSentenceMin" > 0 AND "expectedSentenceMax" >= "expectedSentenceMin")
);

CREATE OR REPLACE FUNCTION raterready_guard_pinned_capstone_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pinned BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'Scenario' THEN
    -- Allow the seed to populate new guidance once without changing any existing pin.
    IF TG_OP = 'UPDATE' THEN
      IF OLD."expectedSentenceMin" IS NULL AND OLD."expectedSentenceMax" IS NULL AND OLD."lengthInstruction" IS NULL
        AND NEW."expectedSentenceMin" IS NOT NULL AND NEW."expectedSentenceMax" IS NOT NULL AND NEW."lengthInstruction" IS NOT NULL
        AND (to_jsonb(NEW) - ARRAY['expectedSentenceMin', 'expectedSentenceMax', 'lengthInstruction'])
          = (to_jsonb(OLD) - ARRAY['expectedSentenceMin', 'expectedSentenceMax', 'lengthInstruction'])
      THEN RETURN NEW; END IF;
    END IF;
    SELECT EXISTS (SELECT 1 FROM "CapstoneScenarioPool" pool JOIN "CapstoneBlueprint" b ON b."id" = pool."blueprintId"
      WHERE pool."scenarioId" = OLD."id" AND b."publishedAt" IS NOT NULL) INTO pinned;
  ELSE
    SELECT EXISTS (SELECT 1 FROM "CapstoneScenarioPool" pool JOIN "Scenario" s ON s."id" = pool."scenarioId"
      JOIN "CapstoneBlueprint" b ON b."id" = pool."blueprintId"
      WHERE s."rubricId" = OLD."id" AND b."publishedAt" IS NOT NULL) INTO pinned;
  END IF;
  IF pinned THEN RAISE EXCEPTION 'Pinned capstone content is immutable'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

COMMIT;
