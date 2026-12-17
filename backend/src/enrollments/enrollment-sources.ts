import { EnrollmentSourceType, Prisma } from '@prisma/client';

export const ADMIN_MANUAL_REACTIVATION_MESSAGE =
  'Enrollment was cancelled by an administrator and requires explicit reactivation';

export const NON_ADMIN_MANUAL_CANCELLED: Prisma.EnrollmentWhereInput = {
  status: 'CANCELLED',
  OR: [
    { cancellationReason: null },
    { cancellationReason: { not: 'ADMIN_MANUAL' } },
  ],
};

export interface RecordEnrollmentSourcesInput {
  userIds: string[];
  courseIds: string[];
  sourceType: EnrollmentSourceType;
  sourceKey: string;
  assignmentRuleId?: string | null;
  programId?: string | null;
  enrollmentRequestId?: string | null;
  grantedById?: string | null;
}

export function ruleSourceMeta(rule: {
  id: string;
  programId?: string | null;
}): {
  sourceType: EnrollmentSourceType;
  sourceKey: string;
  assignmentRuleId: string;
  programId: string | null;
} {
  if (rule.programId) {
    return {
      sourceType: EnrollmentSourceType.PROGRAM_ASSIGNMENT,
      sourceKey: `PROGRAM_ASSIGNMENT:${rule.id}`,
      assignmentRuleId: rule.id,
      programId: rule.programId,
    };
  }
  return {
    sourceType: EnrollmentSourceType.COURSE_ASSIGNMENT,
    sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
    assignmentRuleId: rule.id,
    programId: null,
  };
}

export async function recordEnrollmentSourcesBatch(
  db: Prisma.TransactionClient,
  input: RecordEnrollmentSourcesInput,
): Promise<number> {
  const userIds = [...new Set(input.userIds)].sort();
  const courseIds = [...new Set(input.courseIds)].sort();
  if (!userIds.length || !courseIds.length) return 0;

  return db.$executeRaw`
    INSERT INTO "EnrollmentSource" (
      "id",
      "enrollmentId",
      "organizationId",
      "sourceType",
      "status",
      "sourceKey",
      "assignmentRuleId",
      "programId",
      "enrollmentRequestId",
      "grantedById",
      "grantedAt",
      "createdAt",
      "updatedAt"
    )
    SELECT
      gen_random_uuid()::text,
      e."id",
      'default-academic',
      ${input.sourceType}::"EnrollmentSourceType",
      'ACTIVE'::"EnrollmentSourceStatus",
      ${input.sourceKey},
      ${input.assignmentRuleId ?? null}::text,
      ${input.programId ?? null}::text,
      ${input.enrollmentRequestId ?? null}::text,
      ${input.grantedById ?? null}::text,
      timezone('UTC', CURRENT_TIMESTAMP),
      timezone('UTC', CURRENT_TIMESTAMP),
      timezone('UTC', CURRENT_TIMESTAMP)
    FROM "Enrollment" e
    INNER JOIN "Course" c ON c."id" = e."courseId"
    WHERE e."userId" = ANY(${userIds}::text[])
      AND e."courseId" = ANY(${courseIds}::text[])
      AND e."status" = 'ACTIVE'
      AND c."organizationId" = 'default-academic'
    ORDER BY e."id" ASC
    ON CONFLICT ("enrollmentId", "sourceKey") DO UPDATE SET
      "status" = 'ACTIVE'::"EnrollmentSourceStatus",
      "assignmentRuleId" = COALESCE(EXCLUDED."assignmentRuleId", "EnrollmentSource"."assignmentRuleId"),
      "programId" = COALESCE(EXCLUDED."programId", "EnrollmentSource"."programId"),
      "enrollmentRequestId" = COALESCE(EXCLUDED."enrollmentRequestId", "EnrollmentSource"."enrollmentRequestId"),
      "grantedById" = COALESCE(EXCLUDED."grantedById", "EnrollmentSource"."grantedById"),
      "revokedAt" = NULL,
      "revokedById" = NULL,
      "revokeReason" = NULL,
      "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
  `;
}

export async function recalculateEnrollmentDeadlinesForCourses(
  db: Prisma.TransactionClient,
  courseIds: string[],
  userIds?: string[],
): Promise<number> {
  const uniqueCourseIds = [...new Set(courseIds)].sort();
  if (!uniqueCourseIds.length) return 0;
  const uniqueUserIds = userIds ? [...new Set(userIds)].sort() : null;
  if (uniqueUserIds && !uniqueUserIds.length) return 0;

  return db.$executeRaw`
    WITH RECURSIVE rule_org_units AS (
      SELECT
        r."id" AS rule_id,
        ou."id" AS org_unit_id,
        ARRAY[ou."id"] AS path
      FROM "CourseAssignmentRule" r
      CROSS JOIN LATERAL jsonb_array_elements_text(r."orgUnitIds") AS elem(unit_id)
      INNER JOIN "OrgUnit" ou ON ou."id" = elem.unit_id
      WHERE r."policy" = 'AUTO_ENROLL'
        AND r."targetType" = 'GROUP'
        AND jsonb_typeof(r."orgUnitIds") = 'array'
        AND ou."active" = TRUE
      UNION
      SELECT
        rou.rule_id,
        child."id" AS org_unit_id,
        rou.path || child."id"
      FROM "OrgUnit" child
      INNER JOIN rule_org_units rou ON child."parentId" = rou.org_unit_id
      WHERE child."active" = TRUE
        AND NOT (child."id" = ANY(rou.path))
    ),
    target_enrollments AS (
      SELECT
        e."id",
        e."userId",
        e."courseId",
        (
          e."assignmentRuleId" IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM "EnrollmentSource" es
            WHERE es."enrollmentId" = e."id"
              AND es."sourceType" IN ('COURSE_ASSIGNMENT', 'PROGRAM_ASSIGNMENT')
          )
        ) AS has_assignment_origin
      FROM "Enrollment" e
      INNER JOIN "Course" c ON c."id" = e."courseId"
      WHERE e."courseId" = ANY(${uniqueCourseIds}::text[])
        AND (${uniqueUserIds}::text[] IS NULL OR e."userId" = ANY(${uniqueUserIds}::text[]))
        AND e."status" = 'ACTIVE'
        AND c."organizationId" = 'default-academic'
    ),
    applicable_deadlines AS (
      SELECT
        te."id" AS enrollment_id,
        MIN(r."dueAt") AS min_due_at,
        (ARRAY_AGG(r."id" ORDER BY r."dueAt" ASC NULLS LAST, r."createdAt" ASC, r."id" ASC))[1] AS primary_rule_id
      FROM target_enrollments te
      INNER JOIN "User" u ON u."id" = te."userId"
      INNER JOIN "Membership" m ON m."userId" = u."id" AND m."organizationId" = 'default-academic' AND m."active" = TRUE
      INNER JOIN "CourseAssignmentRule" r ON r."policy" = 'AUTO_ENROLL'
      LEFT JOIN "Course" rc ON rc."id" = r."courseId"
      LEFT JOIN "LearningProgram" rp ON rp."id" = r."programId"
      WHERE u."active" = TRUE
        AND (
          (r."courseId" = te."courseId" AND rc."organizationId" = 'default-academic' AND rc."status" <> 'ARCHIVED')
          OR (
            r."programId" IS NOT NULL
            AND rp."status" = 'PUBLISHED'
            AND EXISTS (
              SELECT 1 FROM "LearningProgramCourse" lpc
              INNER JOIN "Course" pc ON pc."id" = lpc."courseId"
              WHERE lpc."programId" = r."programId"
                AND lpc."courseId" = te."courseId"
                AND pc."organizationId" = 'default-academic'
                AND pc."status" <> 'ARCHIVED'
            )
          )
        )
        AND (
          (
            r."targetType" = 'INDIVIDUAL'
            AND jsonb_typeof(r."userIds") = 'array'
            AND EXISTS (
              SELECT 1 FROM jsonb_array_elements_text(r."userIds") AS uid(val)
              WHERE uid.val = te."userId"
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
                  SELECT 1 FROM "UserRole" ur
                  INNER JOIN jsonb_array_elements_text(r."roleIds") AS rid(val)
                    ON rid.val = ur."roleId"
                  WHERE ur."userId" = te."userId"
                )
              )
            )
          )
        )
      GROUP BY te."id"
    )
    UPDATE "Enrollment" e
    SET
      "dueAt" = CASE
        WHEN te.has_assignment_origin THEN ad.min_due_at
        WHEN ad.min_due_at IS NOT NULL THEN LEAST(e."dueAt", ad.min_due_at)
        ELSE e."dueAt"
      END,
      "assignmentRuleId" = COALESCE(ad.primary_rule_id, e."assignmentRuleId"),
      "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
    FROM target_enrollments te
    LEFT JOIN applicable_deadlines ad ON ad.enrollment_id = te."id"
    WHERE e."id" = te."id"
      AND (
        e."dueAt" IS DISTINCT FROM (
          CASE
            WHEN te.has_assignment_origin THEN ad.min_due_at
            WHEN ad.min_due_at IS NOT NULL THEN LEAST(e."dueAt", ad.min_due_at)
            ELSE e."dueAt"
          END
        )
        OR (ad.primary_rule_id IS NOT NULL AND e."assignmentRuleId" IS DISTINCT FROM ad.primary_rule_id)
      )
  `;
}
