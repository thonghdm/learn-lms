-- CreateEnum
CREATE TYPE "AssignmentOperationType" AS ENUM ('DEADLINE_RECONCILE');

-- CreateEnum
CREATE TYPE "AssignmentOperationSource" AS ENUM ('ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "AssignmentOperationStatus" AS ENUM ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AssignmentOperationItemStatus" AS ENUM ('PENDING', 'PROCESSING', 'RETRY_PENDING', 'APPLIED', 'RETAINED', 'PROTECTED', 'SKIPPED', 'FAILED');

-- CreateEnum
CREATE TYPE "AssignmentReconciliationStatus" AS ENUM ('PENDING', 'PROCESSING', 'RETRY_PENDING', 'COMPLETED', 'FAILED', 'SUPERSEDED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "lastHrMutationAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AssignmentOperation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
    "type" "AssignmentOperationType" NOT NULL,
    "source" "AssignmentOperationSource" NOT NULL DEFAULT 'ADMIN',
    "ruleId" TEXT,
    "ruleRevision" INTEGER,
    "appliedRevision" INTEGER,
    "actorId" TEXT,
    "idempotencyKey" TEXT,
    "payloadHash" TEXT NOT NULL,
    "proposedConfig" JSONB NOT NULL,
    "beforeState" JSONB,
    "status" "AssignmentOperationStatus" NOT NULL DEFAULT 'PENDING',
    "manifestSealed" BOOLEAN NOT NULL DEFAULT false,
    "totalItems" INTEGER NOT NULL DEFAULT 0,
    "appliedCount" INTEGER NOT NULL DEFAULT 0,
    "retainedCount" INTEGER NOT NULL DEFAULT 0,
    "protectedCount" INTEGER NOT NULL DEFAULT 0,
    "skippedCount" INTEGER NOT NULL DEFAULT 0,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "checkpointCursor" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRetryAt" TIMESTAMP(3),
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "fenceToken" INTEGER NOT NULL DEFAULT 0,
    "failureCode" TEXT,
    "failureMessage" TEXT,
    "failureDetails" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssignmentOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentOperationItem" (
    "id" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "enrollmentId" TEXT,
    "status" "AssignmentOperationItemStatus" NOT NULL DEFAULT 'PENDING',
    "reasonCode" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMP(3),
    "lastFenceToken" INTEGER NOT NULL DEFAULT 0,
    "previousDueAt" TIMESTAMP(3),
    "nextDueAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssignmentOperationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssignmentReconciliationRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
    "userId" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "triggerSource" TEXT NOT NULL DEFAULT 'HR_MUTATION',
    "triggerRefId" TEXT,
    "eventTimestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "AssignmentReconciliationStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 8,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseOwner" TEXT,
    "leaseExpiresAt" TIMESTAMP(3),
    "fenceToken" INTEGER NOT NULL DEFAULT 0,
    "reconciledCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssignmentReconciliationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssignmentOperation_organizationId_status_nextRetryAt_createdAt_idx" ON "AssignmentOperation"("organizationId", "status", "nextRetryAt", "createdAt");

-- CreateIndex
CREATE INDEX "AssignmentOperation_ruleId_status_idx" ON "AssignmentOperation"("ruleId", "status");

-- CreateIndex
CREATE INDEX "AssignmentOperation_leaseExpiresAt_idx" ON "AssignmentOperation"("leaseExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentOperation_active_rule_reservation_idx"
  ON "AssignmentOperation"("organizationId", "ruleId")
  WHERE "ruleId" IS NOT NULL
    AND "status" IN ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW');

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentOperation_idempotency_idx"
  ON "AssignmentOperation"("organizationId", "actorId", "idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentOperationItem_operationId_userId_courseId_key" ON "AssignmentOperationItem"("operationId", "userId", "courseId");

-- CreateIndex
CREATE INDEX "AssignmentOperationItem_operationId_status_nextRetryAt_id_idx" ON "AssignmentOperationItem"("operationId", "status", "nextRetryAt", "id");

-- CreateIndex
CREATE INDEX "AssignmentOperationItem_enrollmentId_idx" ON "AssignmentOperationItem"("enrollmentId");

-- CreateIndex
CREATE INDEX "AssignmentReconciliationRequest_status_nextAttemptAt_createdAt_idx" ON "AssignmentReconciliationRequest"("status", "nextAttemptAt", "createdAt");

-- CreateIndex
CREATE INDEX "AssignmentReconciliationRequest_userId_status_idx" ON "AssignmentReconciliationRequest"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AssignmentReconciliationRequest_pending_user_idx"
  ON "AssignmentReconciliationRequest"("organizationId", "userId")
  WHERE "status" IN ('PENDING', 'RETRY_PENDING');

-- AddForeignKey
ALTER TABLE "AssignmentOperation" ADD CONSTRAINT "AssignmentOperation_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "CourseAssignmentRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentOperation" ADD CONSTRAINT "AssignmentOperation_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssignmentOperationItem" ADD CONSTRAINT "AssignmentOperationItem_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "AssignmentOperation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
