-- CreateEnum
CREATE TYPE "CourseStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "Course"
ADD COLUMN "code" TEXT,
ADD COLUMN "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT';

-- Preserve existing public catalog courses as PUBLISHED.
UPDATE "Course" SET "status" = 'PUBLISHED' WHERE "isPublic" = true;

-- CreateIndex
CREATE UNIQUE INDEX "Course_code_key" ON "Course"("code");

-- CreateIndex
CREATE INDEX "Course_organizationId_status_updatedAt_idx" ON "Course"("organizationId", "status", "updatedAt");
