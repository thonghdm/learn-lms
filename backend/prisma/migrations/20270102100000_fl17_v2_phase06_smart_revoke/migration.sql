ALTER TYPE "AssignmentOperationType" ADD VALUE IF NOT EXISTS 'DELETE_RULE_KEEP_ENROLLMENTS';
ALTER TYPE "AssignmentOperationType" ADD VALUE IF NOT EXISTS 'DELETE_RULE_REVOKE_ELIGIBLE';

ALTER TABLE "AssignmentOperation"
  ADD COLUMN "targetRuleId" TEXT,
  ADD COLUMN "previewId" TEXT,
  ADD COLUMN "previewHash" TEXT,
  ADD COLUMN "actionMode" TEXT,
  ADD COLUMN "offlineSeatConsent" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "AssignmentOperation_previewId_idx" ON "AssignmentOperation"("previewId");

ALTER TABLE "AssignmentOperationItem"
  ADD COLUMN "actionTaken" TEXT,
  ADD COLUMN "offlineSeatsReleased" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "AssignmentChangePreview"
  ADD COLUMN "operationId" TEXT;

CREATE INDEX "AssignmentChangePreview_operationId_idx" ON "AssignmentChangePreview"("operationId");
