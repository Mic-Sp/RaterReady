CREATE TABLE "CapstoneIntegritySession" (
  "attemptId" TEXT NOT NULL REFERENCES "AssessmentAttempt"("id") ON DELETE CASCADE,
  "documentId" UUID NOT NULL,
  "focusLossCount" INTEGER NOT NULL CHECK ("focusLossCount" >= 0),
  "awayMs" INTEGER NOT NULL CHECK ("awayMs" >= 0),
  "blockedPasteCount" INTEGER NOT NULL CHECK ("blockedPasteCount" >= 0),
  "captureShortcutCount" INTEGER NOT NULL CHECK ("captureShortcutCount" >= 0),
  PRIMARY KEY ("attemptId", "documentId")
);
