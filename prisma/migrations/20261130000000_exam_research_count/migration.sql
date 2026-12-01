-- Server-admitted searches across all documents for one attempt. No query or URL is retained.
ALTER TABLE "AssessmentAttempt" ADD COLUMN "researchQueryCount" INTEGER NOT NULL DEFAULT 0
  CHECK ("researchQueryCount" >= 0);
