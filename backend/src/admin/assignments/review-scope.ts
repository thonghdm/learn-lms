import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { roleInclude } from '../../rbac/rbac.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';

export async function reviewScope(
  db: Prisma.TransactionClient,
  actorId: string,
  action: 'view' | 'update',
): Promise<Prisma.EnrollmentRequestWhereInput> {
  const actor = await db.user.findUnique({
    where: { id: actorId },
    include: roleInclude,
  });
  if (!actor?.active) throw new ForbiddenException('Permission denied');
  const global = actor.userRoles.some(({ role }) => role.isSystemAdmin);
  const targets: Prisma.EnrollmentRequestWhereInput = {
    OR: [
      { programId: null, course: { organizationId: 'default-academic' } },
      {
        courseId: null,
        program: {
          courses: {
            none: { course: { organizationId: { not: 'default-academic' } } },
          },
        },
      },
      { courseId: null, programId: null, status: { not: 'PENDING' } },
    ],
  };
  if (global)
    return {
      ...targets,
      user: { memberships: activeAcademicUser.memberships },
    };
  if (
    !actor.canAccessConsole ||
    !actor.userRoles.some(
      ({ role }) => role.permissions?.['course_assignment']?.[action] === true,
    )
  )
    throw new ForbiddenException('Permission denied');
  const units = await managedOrgUnitIds(db, actorId);
  if (!units.length) throw new ForbiddenException('No managed units');
  return {
    ...targets,
    user: {
      memberships: activeAcademicUser.memberships,
      orgUnitId: { in: units },
    },
  };
}
