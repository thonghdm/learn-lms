-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- AlterTable
ALTER TABLE "Enrollment" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Enrollment"
  ALTER COLUMN "status" TYPE "EnrollmentStatus"
  USING (
    CASE
      WHEN UPPER("status") = 'CANCELLED' THEN 'CANCELLED'::"EnrollmentStatus"
      ELSE 'ACTIVE'::"EnrollmentStatus"
    END
  );
ALTER TABLE "Enrollment" ALTER COLUMN "status" SET DEFAULT 'ACTIVE';

ALTER TABLE "Enrollment"
  ADD COLUMN "dueAt" TIMESTAMP(3),
  ADD COLUMN "assignmentRuleId" TEXT;

-- AddForeignKey
ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_assignmentRuleId_fkey"
  FOREIGN KEY ("assignmentRuleId") REFERENCES "CourseAssignmentRule"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "User_orgUnitId_idx" ON "User"("orgUnitId");
CREATE INDEX "Enrollment_courseId_status_idx" ON "Enrollment"("courseId", "status");
CREATE INDEX "Enrollment_dueAt_idx" ON "Enrollment"("dueAt");

-- Backfill dueAt and assignmentRuleId from AUTO_ENROLL rules with dueAt
WITH RECURSIVE rule_org_units AS (
  SELECT
    r."id" AS rule_id,
    ou."id" AS org_unit_id,
    ARRAY[ou."id"] AS path,
    1 AS depth
  FROM "CourseAssignmentRule" r
  CROSS JOIN LATERAL jsonb_array_elements_text(r."orgUnitIds") AS elem(unit_id)
  INNER JOIN "OrgUnit" ou ON ou."id" = elem.unit_id
  WHERE r."policy" = 'AUTO_ENROLL'
    AND r."dueAt" IS NOT NULL
    AND r."targetType" = 'GROUP'
    AND jsonb_typeof(r."orgUnitIds") = 'array'
    AND ou."active" = TRUE
  UNION
  SELECT
    rou.rule_id,
    child."id" AS org_unit_id,
    rou.path || child."id",
    rou.depth + 1
  FROM "OrgUnit" child
  INNER JOIN rule_org_units rou ON child."parentId" = rou.org_unit_id
  WHERE child."active" = TRUE
    AND rou.depth < 20
    AND NOT (child."id" = ANY(rou.path))
),
matched_rules AS (
  SELECT DISTINCT ON (e."id")
    e."id" AS enrollment_id,
    r."id" AS rule_id,
    r."dueAt" AS due_at
  FROM "Enrollment" e
  INNER JOIN "User" u ON u."id" = e."userId"
  INNER JOIN "CourseAssignmentRule" r
    ON r."policy" = 'AUTO_ENROLL'
    AND r."dueAt" IS NOT NULL
    AND (
      r."courseId" = e."courseId"
      OR (
        r."programId" IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM "LearningProgramCourse" lpc
          WHERE lpc."programId" = r."programId"
            AND lpc."courseId" = e."courseId"
        )
      )
    )
  WHERE e."dueAt" IS NULL
    AND (
      (
        r."targetType" = 'INDIVIDUAL'
        AND jsonb_typeof(r."userIds") = 'array'
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements_text(r."userIds") AS uid(val)
          WHERE uid.val = e."userId"
        )
      )
      OR (
        r."targetType" = 'GROUP'
        AND (
          (
            u."orgUnitId" IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM rule_org_units rou
              WHERE rou.rule_id = r."id"
                AND rou.org_unit_id = u."orgUnitId"
            )
          )
          OR (
            jsonb_typeof(r."roleIds") = 'array'
            AND EXISTS (
              SELECT 1
              FROM "UserRole" ur
              INNER JOIN jsonb_array_elements_text(r."roleIds") AS rid(val)
                ON rid.val = ur."roleId"
              WHERE ur."userId" = e."userId"
            )
          )
        )
      )
    )
  ORDER BY e."id", r."dueAt" ASC, r."createdAt" ASC
)
UPDATE "Enrollment" e
SET
  "dueAt" = mr.due_at,
  "assignmentRuleId" = mr.rule_id
FROM matched_rules mr
WHERE e."id" = mr.enrollment_id;
