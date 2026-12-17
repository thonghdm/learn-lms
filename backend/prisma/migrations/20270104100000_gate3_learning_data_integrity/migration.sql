-- CreateEnum
CREATE TYPE "AssessmentSessionMode" AS ENUM ('TIMED', 'UNTIMED');

-- CreateEnum
CREATE TYPE "FrozenAssetStatus" AS ENUM ('STAGED', 'ACTIVE');

-- AlterTable
ALTER TABLE "Assessment" ADD COLUMN     "currentVersionId" TEXT;

-- AlterTable
ALTER TABLE "AssessmentAttempt" ADD COLUMN     "maxScoreExact" DECIMAL(12,4),
ADD COLUMN     "scoreExact" DECIMAL(12,4),
ADD COLUMN     "versionId" TEXT;

-- AlterTable
ALTER TABLE "AssessmentTimer" ADD COLUMN     "mode" "AssessmentSessionMode" NOT NULL DEFAULT 'TIMED',
ADD COLUMN     "versionId" TEXT;

-- CreateTable
CREATE TABLE "OperationIdempotency" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "responseJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationIdempotency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentVersion" (
    "id" TEXT NOT NULL,
    "assessmentId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "graded" BOOLEAN NOT NULL,
    "passScore" DECIMAL(12,4) NOT NULL,
    "totalPoints" DECIMAL(12,4) NOT NULL,
    "answerRevealRule" "AnswerRevealRule" NOT NULL,
    "timeLimitEnabled" BOOLEAN NOT NULL,
    "timeLimitMinutes" INTEGER,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "AssessmentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssessmentVersionQuestion" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "sourceQuestionId" TEXT,
    "order" INTEGER NOT NULL,
    "points" DECIMAL(12,4) NOT NULL,
    "type" "QuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "optionsJson" JSONB NOT NULL,
    "correctIndicesJson" JSONB NOT NULL,
    "explanation" TEXT,

    CONSTRAINT "AssessmentVersionQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FrozenAsset" (
    "id" TEXT NOT NULL,
    "assetHash" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "FrozenAssetStatus" NOT NULL DEFAULT 'STAGED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FrozenAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertificateSnapshot" (
    "id" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "snapshotVersion" INTEGER NOT NULL DEFAULT 1,
    "renderContractVersion" TEXT NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CertificateSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CertificateSnapshotAsset" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "frozenAssetId" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "CertificateSnapshotAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OperationIdempotency_expiresAt_idx" ON "OperationIdempotency"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "OperationIdempotency_scope_actorId_resourceId_idempotencyKe_key" ON "OperationIdempotency"("scope", "actorId", "resourceId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "AssessmentVersion_assessmentId_versionNumber_idx" ON "AssessmentVersion"("assessmentId", "versionNumber");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentVersion_assessmentId_versionNumber_key" ON "AssessmentVersion"("assessmentId", "versionNumber");

-- CreateIndex
CREATE INDEX "AssessmentVersionQuestion_versionId_idx" ON "AssessmentVersionQuestion"("versionId");

-- CreateIndex
CREATE UNIQUE INDEX "AssessmentVersionQuestion_versionId_order_key" ON "AssessmentVersionQuestion"("versionId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "FrozenAsset_assetHash_key" ON "FrozenAsset"("assetHash");

-- CreateIndex
CREATE INDEX "FrozenAsset_status_createdAt_idx" ON "FrozenAsset"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CertificateSnapshot_certificateId_key" ON "CertificateSnapshot"("certificateId");

-- CreateIndex
CREATE INDEX "CertificateSnapshotAsset_frozenAssetId_idx" ON "CertificateSnapshotAsset"("frozenAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "CertificateSnapshotAsset_snapshotId_frozenAssetId_role_key" ON "CertificateSnapshotAsset"("snapshotId", "frozenAssetId", "role");

-- CreateIndex
CREATE INDEX "AssessmentAttempt_versionId_idx" ON "AssessmentAttempt"("versionId");

-- CreateIndex
CREATE INDEX "AssessmentTimer_versionId_idx" ON "AssessmentTimer"("versionId");

-- AddForeignKey
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "AssessmentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentAttempt" ADD CONSTRAINT "AssessmentAttempt_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AssessmentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentTimer" ADD CONSTRAINT "AssessmentTimer_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AssessmentVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentVersion" ADD CONSTRAINT "AssessmentVersion_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssessmentVersionQuestion" ADD CONSTRAINT "AssessmentVersionQuestion_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AssessmentVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateSnapshot" ADD CONSTRAINT "CertificateSnapshot_certificateId_fkey" FOREIGN KEY ("certificateId") REFERENCES "Certificate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateSnapshotAsset" ADD CONSTRAINT "CertificateSnapshotAsset_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "CertificateSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CertificateSnapshotAsset" ADD CONSTRAINT "CertificateSnapshotAsset_frozenAssetId_fkey" FOREIGN KEY ("frozenAssetId") REFERENCES "FrozenAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "AssignmentChangePreview_organizationId_actorId_targetRuleId_cre" RENAME TO "AssignmentChangePreview_organizationId_actorId_targetRuleId_idx";

-- RenameIndex
ALTER INDEX "AssignmentChangePreviewItem_previewId_pairOutcome_userId_course" RENAME TO "AssignmentChangePreviewItem_previewId_pairOutcome_userId_co_idx";

-- RenameIndex
ALTER INDEX "AssignmentOperation_organizationId_status_nextRetryAt_createdAt" RENAME TO "AssignmentOperation_organizationId_status_nextRetryAt_creat_idx";

-- RenameIndex
ALTER INDEX "AssignmentReconciliationRequest_status_nextAttemptAt_createdAt_" RENAME TO "AssignmentReconciliationRequest_status_nextAttemptAt_create_idx";
