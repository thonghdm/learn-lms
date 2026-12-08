CREATE TYPE "HomeworkAssignmentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "HomeworkSubmissionStatus" AS ENUM ('SUBMITTED', 'RETURNED', 'APPROVED', 'FAILED');
CREATE TYPE "HomeworkSubmissionAttemptStatus" AS ENUM ('SUBMITTED', 'RETURNED', 'APPROVED', 'FAILED', 'SUPERSEDED');
CREATE TYPE "HomeworkFileDeletionStatus" AS ENUM ('PENDING', 'PROCESSING', 'FAILED', 'COMPLETED');

CREATE TABLE "HomeworkAssignment" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "lessonId" TEXT,
    "assignmentKey" TEXT,
    "title" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "status" "HomeworkAssignmentStatus" NOT NULL DEFAULT 'DRAFT',
    "dueAt" TIMESTAMP(3),
    "requiredForCompletion" BOOLEAN NOT NULL DEFAULT false,
    "allowResubmitBeforeReview" BOOLEAN NOT NULL DEFAULT true,
    "resubmitDays" INTEGER NOT NULL DEFAULT 7,
    "graderIds" JSONB NOT NULL DEFAULT '[]',
    "maxAttempts" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeworkAssignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HomeworkAssignmentAttachment" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageDriver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploaderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HomeworkAssignmentAttachment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HomeworkSubmission" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "currentStatus" "HomeworkSubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "currentAttemptNumber" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "additionalAttemptsGranted" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeworkSubmission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HomeworkSubmissionAttempt" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "HomeworkSubmissionAttemptStatus" NOT NULL,
    "storageDriver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "learnerNote" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resubmitDueAt" TIMESTAMP(3),
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeworkSubmissionAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "HomeworkFileDeletion" (
    "id" TEXT NOT NULL,
    "storageDriver" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "status" "HomeworkFileDeletionStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HomeworkFileDeletion_pkey" PRIMARY KEY ("id")
);

INSERT INTO "HomeworkAssignment" (
    "id",
    "courseId",
    "assignmentKey",
    "title",
    "prompt",
    "status",
    "dueAt",
    "requiredForCompletion",
    "allowResubmitBeforeReview",
    "resubmitDays",
    "graderIds",
    "maxAttempts",
    "sortOrder",
    "createdAt",
    "updatedAt"
)
SELECT
    gen_random_uuid()::TEXT,
    c."id",
    'legacy-default',
    c."title",
    COALESCE(c."homeworkPrompt", ''),
    CASE WHEN c."homeworkEnabled" THEN 'PUBLISHED'::"HomeworkAssignmentStatus" ELSE 'DRAFT'::"HomeworkAssignmentStatus" END,
    c."homeworkDueAt",
    c."homeworkRequiredForCompletion",
    c."homeworkAllowResubmitBeforeReview",
    c."homeworkResubmitDays",
    c."homeworkGraderIds",
    NULL,
    0,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM "Course" c;

CREATE UNIQUE INDEX "HomeworkAssignment_courseId_assignmentKey_key" ON "HomeworkAssignment"("courseId", "assignmentKey");
CREATE INDEX "HomeworkAssignment_courseId_status_sortOrder_idx" ON "HomeworkAssignment"("courseId", "status", "sortOrder");
CREATE INDEX "HomeworkAssignment_lessonId_status_idx" ON "HomeworkAssignment"("lessonId", "status");
CREATE INDEX "HomeworkAssignmentAttachment_assignmentId_createdAt_idx" ON "HomeworkAssignmentAttachment"("assignmentId", "createdAt");
CREATE UNIQUE INDEX "HomeworkSubmission_assignmentId_userId_key" ON "HomeworkSubmission"("assignmentId", "userId");
CREATE INDEX "HomeworkSubmission_assignmentId_currentStatus_idx" ON "HomeworkSubmission"("assignmentId", "currentStatus");
CREATE INDEX "HomeworkSubmission_userId_idx" ON "HomeworkSubmission"("userId");
CREATE UNIQUE INDEX "HomeworkSubmissionAttempt_submissionId_attemptNumber_key" ON "HomeworkSubmissionAttempt"("submissionId", "attemptNumber");
CREATE INDEX "HomeworkSubmissionAttempt_submissionId_status_idx" ON "HomeworkSubmissionAttempt"("submissionId", "status");
CREATE INDEX "HomeworkFileDeletion_status_nextAttemptAt_idx" ON "HomeworkFileDeletion"("status", "nextAttemptAt");
CREATE INDEX "HomeworkFileDeletion_ownerType_ownerId_idx" ON "HomeworkFileDeletion"("ownerType", "ownerId");

ALTER TABLE "HomeworkAssignment" ADD CONSTRAINT "HomeworkAssignment_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomeworkAssignment" ADD CONSTRAINT "HomeworkAssignment_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HomeworkAssignmentAttachment" ADD CONSTRAINT "HomeworkAssignmentAttachment_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "HomeworkAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomeworkAssignmentAttachment" ADD CONSTRAINT "HomeworkAssignmentAttachment_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HomeworkSubmission" ADD CONSTRAINT "HomeworkSubmission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "HomeworkAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomeworkSubmission" ADD CONSTRAINT "HomeworkSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomeworkSubmissionAttempt" ADD CONSTRAINT "HomeworkSubmissionAttempt_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "HomeworkSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HomeworkSubmissionAttempt" ADD CONSTRAINT "HomeworkSubmissionAttempt_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
