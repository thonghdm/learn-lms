import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Db, hasPermission, roleInclude } from '../rbac/rbac.service';
import {
  ACADEMIC_ORGANIZATION_ID,
  activeAcademicUser,
  managedOrgUnitIds,
} from '../team-center/team-scope.service';

export const MIN_ANONYMOUS_COHORT = 5;

export interface FeedbackPrivacyMeta {
  minimumCohortSize: number;
  anonymousSuppressed: boolean;
  listAnonymousSuppressed?: boolean;
  distributionSuppressed?: boolean;
  templateBreakdownSuppressed?: boolean;
  reason: 'COHORT_TOO_SMALL' | null;
}

export interface FeedbackScope {
  allowedOrgUnitIds?: string[];
}

export function isAnonymousCohortEligible(
  distinctAnonymousCount: number,
): boolean {
  return (
    distinctAnonymousCount === 0 ||
    distinctAnonymousCount >= MIN_ANONYMOUS_COHORT
  );
}

export function isAnonymousCohortSuppressed(
  distinctAnonymousCount: number,
): boolean {
  return (
    distinctAnonymousCount > 0 &&
    distinctAnonymousCount < MIN_ANONYMOUS_COHORT
  );
}

export async function feedbackScope(
  db: Db,
  actorId: string,
  module: 'course' | 'dashboard',
): Promise<FeedbackScope> {
  const actor = await db.user.findFirst({
    where: { id: actorId, ...activeAcademicUser },
    include: roleInclude,
  });
  if (!actor) {
    throw new ForbiddenException('Active academic membership required');
  }
  if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) {
    return {};
  }
  if (!actor.canAccessConsole || !hasPermission(actor, module, 'view')) {
    throw new ForbiddenException('Permission denied');
  }
  const allowedOrgUnitIds = await managedOrgUnitIds(db, actorId);
  if (!allowedOrgUnitIds.length) {
    throw new ForbiddenException('No managed units');
  }
  return { allowedOrgUnitIds };
}

export function scopedFeedbackUserWhere(
  scope?: FeedbackScope,
): Prisma.UserWhereInput {
  if (scope?.allowedOrgUnitIds) {
    return {
      ...activeAcademicUser,
      orgUnitId: { in: scope.allowedOrgUnitIds },
    };
  }
  return {
    memberships: { some: { organizationId: ACADEMIC_ORGANIZATION_ID } },
  };
}
