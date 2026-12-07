-- Existing published definitions and their pinned attempts belong to Form A.
BEGIN;
CREATE TYPE "ExamForm" AS ENUM ('A', 'B');
ALTER TABLE "CapstoneBlueprint" ADD COLUMN "form" "ExamForm" NOT NULL DEFAULT 'A';
CREATE UNIQUE INDEX "CapstoneBlueprint_code_form_version_key" ON "CapstoneBlueprint" ("code", "form", "version");
DROP INDEX "CapstoneBlueprint_code_version_key";
COMMIT;
