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

export async function isMandatoryCourse(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
) {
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
  const rule = await db.courseAssignmentRule.findFirst({
    where: {
      policy: 'AUTO_ENROLL',
      AND: [
        {
          OR: [{ courseId }, { program: { courses: { some: { courseId } } } }],
        },
        {
          OR: [
            { userIds: { array_contains: [userId] } },
            ...user.userRoles.map(({ roleId }) => ({
              roleIds: { array_contains: [roleId] },
            })),
            ...ancestors.map((id) => ({
              orgUnitIds: { array_contains: [id] },
            })),
          ],
        },
      ],
    },
    select: { id: true },
  });
  return Boolean(rule);
}
