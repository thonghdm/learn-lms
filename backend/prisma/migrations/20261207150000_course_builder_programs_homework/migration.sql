-- CreateEnum
CREATE TYPE "CourseDeliveryMode" AS ENUM ('ONLINE', 'OFFLINE');

-- CreateEnum
CREATE TYPE "CourseEnrollmentMode" AS ENUM ('PUBLIC', 'ASSIGNED_ONLY', 'APPROVAL_REQUIRED');

-- CreateEnum
CREATE TYPE "CourseCreationMethod" AS ENUM ('MANUAL', 'AI');

-- CreateEnum
CREATE TYPE "AssignmentTargetType" AS ENUM ('GROUP', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "AssignmentPolicy" AS ENUM ('AUTO_ENROLL', 'SELF_ENROLL', 'APPROVAL_REQUIRED');

-- CreateEnum
CREATE TYPE "EnrollmentRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AiFeatureType" AS ENUM ('COURSE_WIZARD', 'QUESTION_GEN', 'VECTORIZE', 'STUDY_COACH');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "certificateTemplateId" TEXT,
ADD COLUMN     "creationMethod" "CourseCreationMethod" NOT NULL DEFAULT 'MANUAL',
ADD COLUMN     "deliveryMode" "CourseDeliveryMode" NOT NULL DEFAULT 'ONLINE',
ADD COLUMN     "enrollmentMode" "CourseEnrollmentMode" NOT NULL DEFAULT 'PUBLIC',
ADD COLUMN     "homeworkAllowResubmitBeforeReview" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "homeworkDueAt" TIMESTAMP(3),
ADD COLUMN     "homeworkEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "homeworkGraderIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "homeworkPrompt" TEXT,
ADD COLUMN     "homeworkRequiredForCompletion" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "homeworkResubmitDays" INTEGER NOT NULL DEFAULT 7,
ADD COLUMN     "learnerDisplayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "primaryLanguage" TEXT NOT NULL DEFAULT 'vi',
ADD COLUMN     "publishedAt" TIMESTAMP(3),
ADD COLUMN     "surveyTemplateId" TEXT;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "attachmentMediaIds" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "glossaryJson" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "minReadMinutes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "primaryMediaId" TEXT,
ADD COLUMN     "vectorizedAt" TIMESTAMP(3),
ADD COLUMN     "videoCompletionPercent" INTEGER NOT NULL DEFAULT 100;

-- CreateTable
CREATE TABLE "LearningProgram" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "coverUrl" TEXT,
    "status" "CourseStatus" NOT NULL DEFAULT 'DRAFT',
    "enrollmentMode" "CourseEnrollmentMode" NOT NULL DEFAULT 'PUBLIC',
    "certificateTemplateId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningProgram_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningProgramCourse" (
    "programId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LearningProgramCourse_pkey" PRIMARY KEY ("programId","courseId")
);

-- CreateTable
CREATE TABLE "CourseAssignmentRule" (
    "id" TEXT NOT NULL,
    "courseId" TEXT,
    "programId" TEXT,
    "targetType" "AssignmentTargetType" NOT NULL,
    "orgUnitIds" JSONB NOT NULL DEFAULT '[]',
    "roleIds" JSONB NOT NULL DEFAULT '[]',
    "userIds" JSONB NOT NULL DEFAULT '[]',
    "policy" "AssignmentPolicy" NOT NULL DEFAULT 'AUTO_ENROLL',
    "dueAt" TIMESTAMP(3),
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseAssignmentRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnrollmentRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT,
    "programId" TEXT,
    "status" "EnrollmentRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnrollmentRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "courseId" TEXT,
    "feature" "AiFeatureType" NOT NULL,
    "model" TEXT NOT NULL,
    "promptTokens" INTEGER NOT NULL DEFAULT 0,
    "completionTokens" INTEGER NOT NULL DEFAULT 0,
    "totalTokens" INTEGER NOT NULL DEFAULT 0,
    "points" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiUsageLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LearningProgram_code_key" ON "LearningProgram"("code");

-- CreateIndex
CREATE INDEX "LearningProgramCourse_courseId_idx" ON "LearningProgramCourse"("courseId");

-- CreateIndex
CREATE INDEX "CourseAssignmentRule_courseId_idx" ON "CourseAssignmentRule"("courseId");

-- CreateIndex
CREATE INDEX "CourseAssignmentRule_programId_idx" ON "CourseAssignmentRule"("programId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_status_createdAt_idx" ON "EnrollmentRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_courseId_idx" ON "EnrollmentRequest"("courseId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_programId_idx" ON "EnrollmentRequest"("programId");

-- CreateIndex
CREATE INDEX "AiUsageLog_courseId_createdAt_idx" ON "AiUsageLog"("courseId", "createdAt");

-- AddForeignKey
ALTER TABLE "LearningProgramCourse" ADD CONSTRAINT "LearningProgramCourse_programId_fkey" FOREIGN KEY ("programId") REFERENCES "LearningProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningProgramCourse" ADD CONSTRAINT "LearningProgramCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAssignmentRule" ADD CONSTRAINT "CourseAssignmentRule_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseAssignmentRule" ADD CONSTRAINT "CourseAssignmentRule_programId_fkey" FOREIGN KEY ("programId") REFERENCES "LearningProgram"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_programId_fkey" FOREIGN KEY ("programId") REFERENCES "LearningProgram"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUsageLog" ADD CONSTRAINT "AiUsageLog_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
