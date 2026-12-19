BEGIN;

ALTER TABLE "User"
  DROP CONSTRAINT "google_identity_live_candidate",
  ADD CONSTRAINT "google_identity_live_candidate" CHECK (
    "googleSubject" IS NULL OR (
      "role" IN ('CANDIDATE', 'ADMIN_REVIEWER') AND NOT "isSyntheticFixture" AND "deletedAt" IS NULL
    )
  );

COMMIT;
