ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMPTZ(3),
  ADD CONSTRAINT "user_erasure_state" CHECK (
    "deletedAt" IS NULL OR (
      "role" = 'CANDIDATE' AND "accountCode" <> 'admin-michael' AND "accountStatus" = 'REVOKED'
      AND "name" = 'Deleted account' AND "passwordHash" IS NULL AND "email" IS NULL
      AND "emailVerifiedAt" IS NULL AND "closedAlphaConsentAcceptedAt" IS NULL AND "closedAlphaConsentVersion" IS NULL
    )
  );
