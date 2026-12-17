ALTER TYPE "AssignmentOperationType" ADD VALUE IF NOT EXISTS 'EDIT_RULE';

ALTER TABLE "AssignmentOperation"
ADD COLUMN IF NOT EXISTS "consentedOfflineSeats" JSONB;

ALTER TABLE "AssignmentOperationItem"
ADD COLUMN IF NOT EXISTS "pairOutcome" TEXT,
ADD COLUMN IF NOT EXISTS "pendingRequestsResolved" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "AssignmentPreviewSlot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
    "actorId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssignmentPreviewSlot_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AssignmentPreviewSlot_organizationId_expiresAt_idx"
ON "AssignmentPreviewSlot"("organizationId", "expiresAt");

CREATE INDEX IF NOT EXISTS "AssignmentPreviewSlot_actorId_expiresAt_idx"
ON "AssignmentPreviewSlot"("actorId", "expiresAt");
