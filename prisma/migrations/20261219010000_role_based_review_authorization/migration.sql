BEGIN;

-- Authorize the recorded reviewer by current role and account status. Preserve review and scoring invariants.
CREATE OR REPLACE FUNCTION raterready_guard_pilot_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."status" = 'FINALIZED' AND EXISTS (SELECT 1 FROM "AssessmentAttempt" WHERE "id" = NEW."attemptId" AND "submissionKey" IS NOT NULL) THEN
    IF NOT EXISTS (SELECT 1 FROM "User" WHERE "id" = NEW."ownerId"
      AND "role" = 'ADMIN_REVIEWER' AND "accountStatus" = 'ACTIVE' AND "deletedAt" IS NULL)
      OR (SELECT count(*) FROM "AiGradingJob" j JOIN "SubmissionResponse" s ON s."id" = j."responseId"
        WHERE s."attemptId" = NEW."attemptId" AND j."status" IN ('SUCCEEDED','FAILED','TIMED_OUT','INVALID_OUTPUT')) <> 6
      OR EXISTS (SELECT 1 FROM "AiGradingJob" j JOIN "SubmissionResponse" s ON s."id" = j."responseId"
        WHERE s."attemptId" = NEW."attemptId" AND j."status" IN ('QUEUED','RUNNING')) THEN
      RAISE EXCEPTION 'Pilot review requires an active admin reviewer and settled written grading jobs';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION raterready_written_review_complete(attempt_id TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM "ReviewCase" r JOIN "User" u ON u."id" = r."ownerId"
    WHERE r."attemptId" = attempt_id AND r."status" = 'FINALIZED'
      AND u."role" = 'ADMIN_REVIEWER' AND u."accountStatus" = 'ACTIVE' AND u."deletedAt" IS NULL
      AND r."ownerPreliminaryJson" IS NOT NULL AND r."ownerPreliminarySavedAt" IS NOT NULL
      AND r."finalScoresJson" IS NOT NULL AND length(trim(r."rationale")) > 0)
    AND (SELECT count(*) FROM "AiGradingJob" j JOIN "SubmissionResponse" s ON s."id" = j."responseId"
      WHERE s."attemptId" = attempt_id AND j."status" IN ('SUCCEEDED','FAILED','TIMED_OUT','INVALID_OUTPUT')) = 6
    AND NOT EXISTS (SELECT 1 FROM "AiGradingJob" j JOIN "SubmissionResponse" s ON s."id" = j."responseId"
      WHERE s."attemptId" = attempt_id AND j."status" IN ('QUEUED','RUNNING'));
$$;

CREATE OR REPLACE FUNCTION raterready_guard_assessment_appeal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "AssessmentAttempt" WHERE "id" = NEW."attemptId" FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM "AssessmentAttempt" a JOIN "ReviewCase" r ON r."attemptId" = a."id"
    WHERE a."id" = NEW."attemptId" AND a."mode" = 'CAPSTONE' AND a."track" = 'GENERALIST' AND a."status" = 'FINALIZED'
      AND a."isSyntheticFixture" = TRUE AND r."status" = 'FINALIZED') THEN
    RAISE EXCEPTION 'Appeals require a finalized reviewed synthetic Generalist capstone';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD."status" = 'RESOLVED' OR
      (NEW."id",NEW."publicReference",NEW."attemptId",NEW."reason",NEW."evidenceNote",NEW."submittedAt",NEW."beforeScoreJson") IS DISTINCT FROM
      (OLD."id",OLD."publicReference",OLD."attemptId",OLD."reason",OLD."evidenceNote",OLD."submittedAt",OLD."beforeScoreJson") THEN
      RAISE EXCEPTION 'Appeal evidence and resolved dispositions are immutable';
    END IF;
  END IF;
  IF NEW."status" = 'RESOLVED' AND NOT EXISTS (SELECT 1 FROM "User" WHERE "id" = NEW."resolvedById"
    AND "role" = 'ADMIN_REVIEWER' AND "accountStatus" = 'ACTIVE' AND "deletedAt" IS NULL) THEN
    RAISE EXCEPTION 'Appeal resolution requires an active admin reviewer';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
