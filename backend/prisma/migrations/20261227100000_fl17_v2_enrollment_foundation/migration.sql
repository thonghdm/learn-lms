-- CreateEnum
CREATE TYPE "EnrollmentSourceType" AS ENUM (
  'COURSE_ASSIGNMENT',
  'PROGRAM_ASSIGNMENT',
  'SELF_ENROLLMENT',
  'APPROVAL_REQUEST',
  'ADMIN_MANUAL',
  'MANUAL_RETENTION',
  'LEGACY_UNKNOWN'
);

-- CreateEnum
CREATE TYPE "EnrollmentSourceStatus" AS ENUM ('ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "EnrollmentCancellationReason" AS ENUM (
  'LEARNER_SELF',
  'ADMIN_MANUAL',
  'SMART_REVOKE',
  'LEGACY_UNKNOWN'
);

-- AlterTable
ALTER TABLE "CourseAssignmentRule"
  ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Enrollment"
  ADD COLUMN "cancellationReason" "EnrollmentCancellationReason",
  ADD COLUMN "cancelledAt" TIMESTAMP(3),
  ADD COLUMN "cancelledById" TEXT;

-- CreateTable
CREATE TABLE "EnrollmentSource" (
  "id" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL DEFAULT 'default-academic',
  "sourceType" "EnrollmentSourceType" NOT NULL,
  "status" "EnrollmentSourceStatus" NOT NULL DEFAULT 'ACTIVE',
  "sourceKey" TEXT NOT NULL,
  "assignmentRuleId" TEXT,
  "programId" TEXT,
  "enrollmentRequestId" TEXT,
  "grantedById" TEXT,
  "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "revokedById" TEXT,
  "revokedAt" TIMESTAMP(3),
  "revokeReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EnrollmentSource_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EnrollmentSource_enrollmentId_sourceKey_key" ON "EnrollmentSource"("enrollmentId", "sourceKey");

-- CreateIndex
CREATE INDEX "EnrollmentSource_organizationId_enrollmentId_status_idx" ON "EnrollmentSource"("organizationId", "enrollmentId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentSource_assignmentRuleId_status_idx" ON "EnrollmentSource"("assignmentRuleId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentSource_programId_status_idx" ON "EnrollmentSource"("programId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentSource_enrollmentRequestId_idx" ON "EnrollmentSource"("enrollmentRequestId");

-- AddForeignKey
ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_cancelledById_fkey"
  FOREIGN KEY ("cancelledById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentSource"
  ADD CONSTRAINT "EnrollmentSource_enrollmentId_fkey"
  FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentSource"
  ADD CONSTRAINT "EnrollmentSource_assignmentRuleId_fkey"
  FOREIGN KEY ("assignmentRuleId") REFERENCES "CourseAssignmentRule"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentSource"
  ADD CONSTRAINT "EnrollmentSource_programId_fkey"
  FOREIGN KEY ("programId") REFERENCES "LearningProgram"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnrollmentSource"
  ADD CONSTRAINT "EnrollmentSource_enrollmentRequestId_fkey"
  FOREIGN KEY ("enrollmentRequestId") REFERENCES "EnrollmentRequest"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Conservative backfill: mark pre-V2 cancelled enrollments with unknown reason
UPDATE "Enrollment"
SET "cancellationReason" = 'LEGACY_UNKNOWN'::"EnrollmentCancellationReason"
WHERE "status" = 'CANCELLED'
  AND "cancellationReason" IS NULL;

-- Conservative backfill: record proven assignment rule link where present
INSERT INTO "EnrollmentSource" (
  "id",
  "enrollmentId",
  "organizationId",
  "sourceType",
  "status",
  "sourceKey",
  "assignmentRuleId",
  "programId",
  "grantedById",
  "grantedAt",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  e."id",
  c."organizationId",
  CASE
    WHEN r."programId" IS NOT NULL THEN 'PROGRAM_ASSIGNMENT'::"EnrollmentSourceType"
    ELSE 'COURSE_ASSIGNMENT'::"EnrollmentSourceType"
  END,
  CASE
    WHEN e."status" = 'ACTIVE' THEN 'ACTIVE'::"EnrollmentSourceStatus"
    ELSE 'REVOKED'::"EnrollmentSourceStatus"
  END,
  CASE
    WHEN r."programId" IS NOT NULL THEN 'PROGRAM_ASSIGNMENT:' || r."id"
    ELSE 'COURSE_ASSIGNMENT:' || r."id"
  END,
  r."id",
  r."programId",
  r."createdById",
  e."createdAt",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Enrollment" e
INNER JOIN "Course" c ON c."id" = e."courseId"
INNER JOIN "CourseAssignmentRule" r ON r."id" = e."assignmentRuleId"
WHERE e."assignmentRuleId" IS NOT NULL
  AND r."policy" = 'AUTO_ENROLL'
  AND c."organizationId" = 'default-academic'
ON CONFLICT ("enrollmentId", "sourceKey") DO NOTHING;

-- Conservative backfill: mark remaining active enrollments with unknown legacy provenance
INSERT INTO "EnrollmentSource" (
  "id",
  "enrollmentId",
  "organizationId",
  "sourceType",
  "status",
  "sourceKey",
  "grantedAt",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  e."id",
  c."organizationId",
  'LEGACY_UNKNOWN'::"EnrollmentSourceType",
  'ACTIVE'::"EnrollmentSourceStatus",
  'LEGACY_UNKNOWN',
  e."createdAt",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Enrollment" e
INNER JOIN "Course" c ON c."id" = e."courseId"
WHERE e."status" = 'ACTIVE'
  AND c."organizationId" = 'default-academic'
  AND NOT EXISTS (
    SELECT 1 FROM "EnrollmentSource" es WHERE es."enrollmentId" = e."id"
  )
ON CONFLICT ("enrollmentId", "sourceKey") DO NOTHING;
