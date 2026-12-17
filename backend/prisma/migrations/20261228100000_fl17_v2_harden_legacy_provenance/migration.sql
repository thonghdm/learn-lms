-- Corrective migration for FL-17 V2 R1-01:
-- Pre-V2 ACTIVE enrollments with assignmentRuleId may have originated from
-- self-enrollment or approval before a mandatory rule was attached.
-- Preserve known assignment rule references while adding LEGACY_UNKNOWN
-- so uncertain historical provenance is never treated as automatically revocable.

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
  timezone('UTC', CURRENT_TIMESTAMP),
  timezone('UTC', CURRENT_TIMESTAMP)
FROM "Enrollment" e
INNER JOIN "Course" c ON c."id" = e."courseId"
WHERE e."status" = 'ACTIVE'
  AND c."organizationId" = 'default-academic'
  AND EXISTS (
    SELECT 1
    FROM "EnrollmentSource" es
    WHERE es."enrollmentId" = e."id"
      AND es."sourceType" IN ('COURSE_ASSIGNMENT', 'PROGRAM_ASSIGNMENT')
      AND es."grantedAt" = e."createdAt"
      AND es."grantedAt" < es."createdAt"
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "EnrollmentSource" es2
    WHERE es2."enrollmentId" = e."id"
      AND es2."sourceType" IN (
        'SELF_ENROLLMENT',
        'APPROVAL_REQUEST',
        'ADMIN_MANUAL',
        'LEGACY_UNKNOWN'
      )
  )
ON CONFLICT ("enrollmentId", "sourceKey") DO NOTHING;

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
  timezone('UTC', CURRENT_TIMESTAMP),
  timezone('UTC', CURRENT_TIMESTAMP)
FROM "Enrollment" e
INNER JOIN "Course" c ON c."id" = e."courseId"
WHERE e."status" = 'ACTIVE'
  AND c."organizationId" = 'default-academic'
  AND NOT EXISTS (
    SELECT 1 FROM "EnrollmentSource" es WHERE es."enrollmentId" = e."id"
  )
ON CONFLICT ("enrollmentId", "sourceKey") DO NOTHING;
