ALTER TABLE "User" ADD COLUMN "googleSubject" TEXT;
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");
ALTER TABLE "User" ADD CONSTRAINT "google_identity_live_candidate" CHECK (
  "googleSubject" IS NULL OR ("role" = 'CANDIDATE' AND NOT "isSyntheticFixture" AND "deletedAt" IS NULL)
);
