ALTER TABLE "CapstoneIntegritySession"
  ADD COLUMN "tabSwitchCount" INTEGER NOT NULL DEFAULT 0 CHECK ("tabSwitchCount" >= 0),
  ADD COLUMN "idleMs" INTEGER NOT NULL DEFAULT 0 CHECK ("idleMs" >= 0);
