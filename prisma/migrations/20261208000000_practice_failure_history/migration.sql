ALTER TABLE "AssessmentAttempt" ADD COLUMN "practiceFailureCount" INTEGER;

-- Preserve legacy failure history independently of later status changes.
UPDATE "AssessmentAttempt"
SET "practiceFailureCount" = GREATEST(1, "revision")
WHERE "mode" = 'PRACTICE' AND "status" = 'NEEDS_REVISION' AND "submittedAt" IS NOT NULL;

ALTER TABLE "AssessmentAttempt"
ADD CONSTRAINT "assessment_attempt_practice_failure_count"
CHECK ("practiceFailureCount" IS NULL OR ("mode" = 'PRACTICE' AND "practiceFailureCount" >= 0));
