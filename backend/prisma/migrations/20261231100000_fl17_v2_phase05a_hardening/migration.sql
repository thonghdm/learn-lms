-- AlterTable
ALTER TABLE "AssignmentOperation" ADD COLUMN "authorizedById" TEXT;

-- CreateIndex
CREATE INDEX "AssignmentOperationItem_userId_courseId_status_idx"
  ON "AssignmentOperationItem"("userId", "courseId", "status");
