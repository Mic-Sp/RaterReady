CREATE TYPE "FeedbackCategory" AS ENUM ('BUG', 'UX', 'AI_GRADING', 'IDEA');
CREATE TYPE "FeedbackStatus" AS ENUM ('OPEN', 'REVIEWED', 'RESOLVED');
CREATE TABLE "TesterFeedback" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "category" "FeedbackCategory" NOT NULL,
  "message" VARCHAR(2000) NOT NULL,
  "path" VARCHAR(200) NOT NULL,
  "browser" VARCHAR(32),
  "status" "FeedbackStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TesterFeedback_userId_createdAt_idx" ON "TesterFeedback"("userId", "createdAt");
CREATE INDEX "TesterFeedback_status_createdAt_idx" ON "TesterFeedback"("status", "createdAt");
