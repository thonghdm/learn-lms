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
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { orgUnitId: true, userRoles: { select: { roleId: true } } },
  });
  const units = user.orgUnitId
    ? await db.orgUnit.findMany({ select: { id: true, parentId: true } })
    : [];
  const ancestors = ancestorIdsFor(
    user.orgUnitId,
    new Map(units.map((unit) => [unit.id, unit])),
  );
  return {
    OR: [
      { userIds: { array_contains: [userId] } },
      ...user.userRoles.map(({ roleId }) => ({
        roleIds: { array_contains: [roleId] },
      })),
      ...ancestors.map((id) => ({
        orgUnitIds: { array_contains: [id] },
      })),
    ],
  };
}

export async function mandatoryCourseIds(
  db: Prisma.TransactionClient,
  userId: string,
  courseIds: string[],
  audience?: Prisma.CourseAssignmentRuleWhereInput,
) {
  if (!courseIds.length) return new Set<string>();
  const courseId = { in: courseIds };
  const rules = await db.courseAssignmentRule.findMany({
    where: {
      policy: 'AUTO_ENROLL',
      AND: [
        {
          OR: [{ courseId }, { program: { courses: { some: { courseId } } } }],
        },
        audience ?? await assignmentAudience(db, userId),
      ],
    },
    select: {
      courseId: true,
      program: { select: { courses: { where: { courseId }, select: { courseId: true } } } },
    },
  });
  const ids = new Set<string>();
  for (const rule of rules) {
    if (rule.courseId) ids.add(rule.courseId);
    for (const course of rule.program?.courses ?? []) ids.add(course.courseId);
  }
  return ids;
}

export async function isMandatoryCourse(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
) {
  return (await mandatoryCourseIds(db, userId, [courseId])).has(courseId);
}
