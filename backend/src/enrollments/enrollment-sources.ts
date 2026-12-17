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
    WITH RECURSIVE relevant_rules AS MATERIALIZED (
      SELECT r.*
      FROM "CourseAssignmentRule" r
      WHERE (
          r."policy" = 'AUTO_ENROLL'
          OR EXISTS (
            SELECT 1 FROM "AssignmentOperation" op
            WHERE op."ruleId" = r."id"
              AND op."organizationId" = 'default-academic'
              AND op."type" = 'EDIT_RULE'
              AND op."status" IN ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW')
              AND (op."proposedConfig"->>'policy') = 'AUTO_ENROLL'
          )
        )
        AND (r."courseId" = ANY(${uniqueCourseIds}::text[])
          OR r."programId" IN (
            SELECT l."programId" FROM "LearningProgramCourse" l
            JOIN "LearningProgram" p ON p.id = l."programId"
            WHERE p.status = 'PUBLISHED' AND l."courseId" = ANY(${uniqueCourseIds}::text[])
              AND NOT EXISTS (
                SELECT FROM "LearningProgramCourse" x JOIN "Course" c ON c.id = x."courseId"
                WHERE x."programId" = p.id AND c."organizationId" <> 'default-academic'
              )
          ))
    ),
    rule_courses AS MATERIALIZED (
      SELECT id, "courseId" FROM relevant_rules WHERE "courseId" IS NOT NULL
      UNION ALL
      SELECT r.id, l."courseId" FROM relevant_rules r
      JOIN "LearningProgramCourse" l ON l."programId" = r."programId"
    ),
    rule_org_units AS (
      SELECT id AS rule_id, jsonb_array_elements_text("orgUnitIds") AS unit_id
      FROM relevant_rules WHERE "targetType" = 'GROUP' AND jsonb_typeof("orgUnitIds") = 'array'
      UNION
      SELECT rou.rule_id, child.id FROM "OrgUnit" child
      JOIN rule_org_units rou ON child."parentId" = rou.unit_id
    ),
    audience AS MATERIALIZED (
      SELECT id AS rule_id, jsonb_array_elements_text("userIds") AS user_id
      FROM relevant_rules WHERE "targetType" = 'INDIVIDUAL' AND jsonb_typeof("userIds") = 'array'
      UNION
      SELECT rou.rule_id, u.id FROM rule_org_units rou JOIN "User" u ON u."orgUnitId" = rou.unit_id
      UNION
      SELECT roles.id, ur."userId" FROM (
        SELECT id, jsonb_array_elements_text("roleIds") AS role_id
        FROM relevant_rules WHERE "targetType" = 'GROUP' AND jsonb_typeof("roleIds") = 'array'
      ) roles JOIN "UserRole" ur ON ur."roleId" = roles.role_id
    ),
    active_edit_ops AS MATERIALIZED (
      SELECT op."id", op."ruleId", op."proposedConfig"
      FROM "AssignmentOperation" op
      WHERE op."organizationId" = 'default-academic'
        AND op."type" = 'EDIT_RULE'
        AND op."status" IN ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW')
        AND op."ruleId" IN (SELECT id FROM relevant_rules)
    ),
    edit_org_units AS (
      SELECT op."id" AS op_id, jsonb_array_elements_text(op."proposedConfig"->'orgUnitIds') AS unit_id
      FROM active_edit_ops op
      WHERE (op."proposedConfig"->>'targetType') = 'GROUP'
        AND jsonb_typeof(op."proposedConfig"->'orgUnitIds') = 'array'
      UNION
      SELECT eou.op_id, child.id FROM "OrgUnit" child
      JOIN edit_org_units eou ON child."parentId" = eou.unit_id
    ),
    edit_audience AS MATERIALIZED (
      SELECT op."id" AS op_id, jsonb_array_elements_text(op."proposedConfig"->'userIds') AS user_id
      FROM active_edit_ops op
      WHERE (op."proposedConfig"->>'targetType') = 'INDIVIDUAL'
        AND jsonb_typeof(op."proposedConfig"->'userIds') = 'array'
      UNION
      SELECT eou.op_id, u.id FROM edit_org_units eou JOIN "User" u ON u."orgUnitId" = eou.unit_id
      UNION
      SELECT roles.op_id, ur."userId" FROM (
        SELECT op."id" AS op_id, jsonb_array_elements_text(op."proposedConfig"->'roleIds') AS role_id
        FROM active_edit_ops op
        WHERE (op."proposedConfig"->>'targetType') = 'GROUP'
          AND jsonb_typeof(op."proposedConfig"->'roleIds') = 'array'
      ) roles JOIN "UserRole" ur ON ur."roleId" = roles.role_id
    ),
    target_enrollments AS (
      SELECT
        e."id",
        e."userId",
        c.status AS course_status,
        e."courseId",
        COALESCE(e."independentDueAt", CASE
          WHEN e."assignmentRuleId" IS NULL AND e."dueAt" IS NOT NULL
            AND NOT EXISTS (SELECT FROM "EnrollmentSource" s WHERE s."enrollmentId" = e.id
              AND s."sourceType" IN ('COURSE_ASSIGNMENT','PROGRAM_ASSIGNMENT'))
          THEN e."dueAt" END) AS "independentDueAt"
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
        MIN(
          CASE
            WHEN aoi."id" IS NOT NULL THEN (op."proposedConfig"->>'dueAt')::timestamptz
            ELSE r."dueAt"
          END
        ) AS min_due_at,
        (ARRAY_AGG(
          r."id"
          ORDER BY
            CASE
              WHEN aoi."id" IS NOT NULL THEN (op."proposedConfig"->>'dueAt')::timestamptz
              ELSE r."dueAt"
            END ASC NULLS LAST,
            r."createdAt" ASC,
            r."id" ASC
        ))[1] AS primary_rule_id
      FROM target_enrollments te
      INNER JOIN "User" u ON u."id" = te."userId"
      INNER JOIN "Membership" m ON m."userId" = u."id" AND m."organizationId" = 'default-academic' AND m."active" = TRUE
      JOIN rule_courses rc ON rc."courseId" = te."courseId"
      JOIN relevant_rules r ON r.id = rc.id
      LEFT JOIN audience a ON a.rule_id = r.id AND a.user_id = te."userId"
      LEFT JOIN "AssignmentOperation" op
        ON op."ruleId" = r."id"
       AND op."organizationId" = 'default-academic'
       AND op."status" IN ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW')
      LEFT JOIN "AssignmentOperationItem" aoi
        ON aoi."operationId" = op."id"
       AND aoi."userId" = te."userId"
       AND aoi."courseId" = te."courseId"
       AND (
         (op."type" = 'DEADLINE_RECONCILE' AND aoi."status" = 'APPLIED')
         OR (
           op."type" IN ('DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE', 'EDIT_RULE')
           AND aoi."status" IN ('APPLIED', 'RETAINED', 'PROTECTED')
         )
       )
      LEFT JOIN edit_audience ea
        ON ea.op_id = op."id"
       AND ea.user_id = te."userId"
      WHERE u.active AND te.course_status <> 'ARCHIVED'
        AND (
          op."id" IS NULL
          OR op."type" NOT IN ('DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE')
          OR aoi."id" IS NULL
        )
        AND (
          (
            op."id" IS NOT NULL
            AND op."type" = 'EDIT_RULE'
            AND aoi."id" IS NOT NULL
            AND (op."proposedConfig"->>'policy') = 'AUTO_ENROLL'
            AND ea.user_id IS NOT NULL
          )
          OR (
            (op."id" IS NULL OR op."type" <> 'EDIT_RULE' OR aoi."id" IS NULL)
            AND r."policy" = 'AUTO_ENROLL'
            AND a.user_id IS NOT NULL
          )
        )
      GROUP BY te."id"
    )
    UPDATE "Enrollment" e
    SET
      "independentDueAt" = te."independentDueAt",
      "dueAt" = LEAST(te."independentDueAt", ad.min_due_at),
      "assignmentRuleId" = COALESCE(ad.primary_rule_id, e."assignmentRuleId"),
      "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
    FROM target_enrollments te
    LEFT JOIN applicable_deadlines ad ON ad.enrollment_id = te."id"
    WHERE e."id" = te."id"
      AND (
        e."independentDueAt" IS DISTINCT FROM te."independentDueAt"
        OR e."dueAt" IS DISTINCT FROM LEAST(te."independentDueAt", ad.min_due_at)
        OR (ad.primary_rule_id IS NOT NULL AND e."assignmentRuleId" IS DISTINCT FROM ad.primary_rule_id)
      )
  `;
}
