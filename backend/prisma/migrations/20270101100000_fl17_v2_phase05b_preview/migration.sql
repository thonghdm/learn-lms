CREATE TYPE "AssignmentPreviewActionType" AS ENUM ('EDIT', 'DELETE');

CREATE TABLE "AssignmentChangePreview" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
  "actorId" TEXT NOT NULL,
  "ruleId" TEXT,
  "targetRuleId" TEXT NOT NULL,
  "actionType" "AssignmentPreviewActionType" NOT NULL,
  "ruleRevision" INTEGER NOT NULL,
  "previewHash" TEXT NOT NULL,
  "proposedPayloadHash" TEXT NOT NULL,
  "proposedPayload" JSONB NOT NULL,
  "beforeSnapshot" JSONB NOT NULL,
  "summaryJson" JSONB NOT NULL,
  "totalPairs" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "validatedAt" TIMESTAMP(3),
  "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AssignmentChangePreview_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssignmentChangePreviewItem" (
  "id" TEXT NOT NULL,
  "previewId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "pairOutcome" TEXT NOT NULL,
  "primaryProtectionCategory" TEXT,
  "protectionReasons" JSONB NOT NULL DEFAULT '[]',
  "validOtherSources" JSONB NOT NULL DEFAULT '[]',
  "currentDueAt" TIMESTAMP(3),
  "proposedDueAt" TIMESTAMP(3),
  "effectiveDeadlineChanged" BOOLEAN NOT NULL DEFAULT false,
  "pendingRequestIds" JSONB NOT NULL DEFAULT '[]',
  "offlineSessionIds" JSONB NOT NULL DEFAULT '[]',

  CONSTRAINT "AssignmentChangePreviewItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AssignmentChangePreview_organizationId_actorId_targetRuleId_createdAt_idx"
  ON "AssignmentChangePreview"("organizationId", "actorId", "targetRuleId", "createdAt");
CREATE INDEX "AssignmentChangePreview_expiresAt_idx"
  ON "AssignmentChangePreview"("expiresAt");
CREATE INDEX "AssignmentChangePreview_previewHash_idx"
  ON "AssignmentChangePreview"("previewHash");

CREATE UNIQUE INDEX "AssignmentChangePreviewItem_previewId_userId_courseId_key"
  ON "AssignmentChangePreviewItem"("previewId", "userId", "courseId");
CREATE INDEX "AssignmentChangePreviewItem_previewId_pairOutcome_userId_courseId_idx"
  ON "AssignmentChangePreviewItem"("previewId", "pairOutcome", "userId", "courseId");

ALTER TABLE "AssignmentChangePreview"
  ADD CONSTRAINT "AssignmentChangePreview_ruleId_fkey"
  FOREIGN KEY ("ruleId") REFERENCES "CourseAssignmentRule"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AssignmentChangePreviewItem"
  ADD CONSTRAINT "AssignmentChangePreviewItem_previewId_fkey"
  FOREIGN KEY ("previewId") REFERENCES "AssignmentChangePreview"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
