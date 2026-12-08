CREATE TYPE "WorkflowLabProgress" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED');

ALTER TABLE "CandidateProfile"
ADD COLUMN "workflowLabRecommended" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "workflowLabProgress" "WorkflowLabProgress" NOT NULL DEFAULT 'NOT_STARTED';
