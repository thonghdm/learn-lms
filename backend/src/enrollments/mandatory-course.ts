import { activeAcademicUser } from '../team-center/team-scope.service';
import { resolveEffectiveAppliedRulePairState } from '../admin/assignments/effective-rule-state';
import type { Prisma } from '@prisma/client';

export function ancestorIdsFor(
  orgUnitId: string | null,
  unitsById: Map<string, { id: string; parentId: string | null }>,
) {
  const ids: string[] = [];
  const visited = new Set<string>();
  let current = orgUnitId ? unitsById.get(orgUnitId) : undefined;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    ids.push(current.id);
    current = current.parentId ? unitsById.get(current.parentId) : undefined;
  }
  return ids;
}

export async function assignmentAudience(
  db: Prisma.TransactionClient,
  userId: string,
): Promise<Prisma.CourseAssignmentRuleWhereInput> {
  const user = await db.user.findFirst({
    where: { id: userId, ...activeAcademicUser },
    select: { orgUnitId: true, userRoles: { select: { roleId: true } } },
  });
  if (!user) return { id: { in: [] } };
  const units = user.orgUnitId
    ? await db.orgUnit.findMany({ select: { id: true, parentId: true } })
    : [];
  const ancestors = ancestorIdsFor(
    user.orgUnitId,
    new Map(units.map((unit) => [unit.id, unit])),
  );
  return courseAudience(
    userId,
    user.userRoles.map(({ roleId }) => roleId),
    ancestors,
  );
}

export function courseAudience(
  userId: string,
  roles: string[],
  ancestors: string[],
): Prisma.CourseAssignmentRuleWhereInput {
  return {
    OR: [
      { targetType: 'INDIVIDUAL', userIds: { array_contains: [userId] } },
      ...roles.map((id) => ({
        targetType: 'GROUP' as const,
        roleIds: { array_contains: [id] },
      })),
      ...ancestors.map((id) => ({
        targetType: 'GROUP' as const,
        orgUnitIds: { array_contains: [id] },
      })),
    ],
  };
}

export const academicRules = {
  OR: [
    { programId: null, course: { organizationId: 'default-academic' } },
    {
      courseId: null,
      program: {
        courses: { every: { course: { organizationId: 'default-academic' } } },
      },
    },
  ],
} satisfies Prisma.CourseAssignmentRuleWhereInput;

export const applicableRules = {
  AND: [
    academicRules,
    {
      OR: [
        { course: { status: { not: 'ARCHIVED' } } },
        { program: { status: 'PUBLISHED' } },
      ],
    },
  ],
} satisfies Prisma.CourseAssignmentRuleWhereInput;

export async function mandatoryDeadlines(
  db: Prisma.TransactionClient,
  userId: string,
  courseIds: string[],
  audience?: Prisma.CourseAssignmentRuleWhereInput,
) {
  const deadlines = new Map<string, Date | null>();
  if (!courseIds.length) return deadlines;
  const courseId = { in: courseIds };
  const candidateRules = await db.courseAssignmentRule.findMany({
    where: {
      policy: 'AUTO_ENROLL',
      AND: [
        applicableRules,
        {
          OR: [{ courseId }, { program: { courses: { some: { courseId } } } }],
        },
        audience ?? (await assignmentAudience(db, userId)),
      ],
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const candidateIds = candidateRules.map((r) => r.id);
  if (candidateIds.length > 0) {
    await db.$queryRaw`
      SELECT "id" FROM "CourseAssignmentRule"
      WHERE "id" = ANY(${candidateIds}::text[])
      ORDER BY "id" ASC
      FOR SHARE
    `;
  }
  const rules =
    candidateIds.length > 0
      ? await db.courseAssignmentRule.findMany({
          where: { id: { in: candidateIds } },
          select: {
            id: true,
            dueAt: true,
            courseId: true,
            program: {
              select: {
                courses: {
                  where: { courseId, course: { status: { not: 'ARCHIVED' } } },
                  select: { courseId: true },
                },
              },
            },
          },
        })
      : [];
  const ruleIds = rules.map((r) => r.id);
  const appliedOverrides = new Map<string, Date | null>();
  const withdrawnPairs = new Set<string>();
  const activeAppliedEditItems = await db.assignmentOperationItem.findMany({
    where: {
      userId,
      courseId,
      status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
      operation: {
        organizationId: 'default-academic',
        status: {
          in: [
            'PENDING',
            'READY',
            'PROCESSING',
            'RETRY_PENDING',
            'NEEDS_REVIEW',
          ],
        },
        ...(ruleIds.length > 0
          ? {
              OR: [{ ruleId: { in: ruleIds } }, { type: 'EDIT_RULE' }],
            }
          : { type: 'EDIT_RULE' }),
      },
    },
    select: {
      courseId: true,
      status: true,
      operation: {
        select: {
          type: true,
          ruleId: true,
          proposedConfig: true,
        },
      },
    },
  });

  const hasEditItems = activeAppliedEditItems.some(
    (item) => item.operation.type === 'EDIT_RULE',
  );
  let editUserOrgUnitId: string | null = null;
  let editUserRoleIds: string[] = [];
  let editUnitsById = new Map<string, { id: string; parentId: string | null }>();
  if (hasEditItems) {
    const [user, units] = await Promise.all([
      db.user.findFirst({
        where: { id: userId, ...activeAcademicUser },
        select: { orgUnitId: true, userRoles: { select: { roleId: true } } },
      }),
      db.orgUnit.findMany({ select: { id: true, parentId: true } }),
    ]);
    editUserOrgUnitId = user?.orgUnitId ?? null;
    editUserRoleIds = user?.userRoles.map((r) => r.roleId) ?? [];
    editUnitsById = new Map(units.map((u) => [u.id, u]));
  }

  for (const item of activeAppliedEditItems) {
    if (!item.operation.ruleId) continue;
    const key = `${item.operation.ruleId}:${item.courseId}`;
    const effective = resolveEffectiveAppliedRulePairState({
      operationType: item.operation.type,
      itemStatus: item.status,
      proposedConfig: item.operation.proposedConfig,
      userId,
      userOrgUnitId: editUserOrgUnitId,
      userRoleIds: editUserRoleIds,
      unitsById: editUnitsById,
    });
    if (effective.withdrawnFromAutoEnroll) {
      withdrawnPairs.add(key);
    } else if (effective.overrideDueAt.hasOverride) {
      appliedOverrides.set(key, effective.overrideDueAt.dueAt);
      if (!ruleIds.includes(item.operation.ruleId)) {
        const previous = deadlines.get(item.courseId);
        const effDueAt = effective.overrideDueAt.dueAt;
        if (
          !deadlines.has(item.courseId) ||
          (effDueAt && (!previous || effDueAt < previous))
        ) {
          deadlines.set(item.courseId, effDueAt);
        }
      }
    }
  }
  for (const rule of rules) {
    const members = rule.courseId
      ? [rule.courseId]
      : (rule.program?.courses.map((c) => c.courseId) ?? []);
    for (const id of members) {
      const key = `${rule.id}:${id}`;
      if (withdrawnPairs.has(key)) continue;
      const effectiveDueAt = appliedOverrides.has(key)
        ? (appliedOverrides.get(key) ?? null)
        : rule.dueAt;
      const previous = deadlines.get(id);
      if (!deadlines.has(id) || (effectiveDueAt && (!previous || effectiveDueAt < previous)))
        deadlines.set(id, effectiveDueAt);
    }
  }
  return deadlines;
}

export async function mandatoryCourseIds(
  db: Prisma.TransactionClient,
  userId: string,
  courseIds: string[],
  audience?: Prisma.CourseAssignmentRuleWhereInput,
) {
  return new Set(
    (await mandatoryDeadlines(db, userId, courseIds, audience)).keys(),
  );
}

export async function isMandatoryCourse(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
) {
  return (await mandatoryCourseIds(db, userId, [courseId])).has(courseId);
}
