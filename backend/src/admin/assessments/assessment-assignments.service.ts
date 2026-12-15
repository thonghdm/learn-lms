import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssessmentAssignment } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, RbacService } from '../../rbac/rbac.service';
import { activeAcademicUser } from '../../team-center/team-scope.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssessmentAssignmentDto } from './assessment.dto';
import { requireAssessment } from './assessment.helpers';
import { assignmentScope } from './result-scope';

const stringIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];

@Injectable()
export class AssessmentAssignmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  private async view(db: Db, assignment: AssessmentAssignment) {
    const [targets, users] = await Promise.all([
      this.targets.labels(db, assignment),
      this.targets.users(db, assignment),
    ]);
    return { ...assignment, targets, matchedUserCount: users.length };
  }
  private async isAssignmentWithinScope(
    db: Db,
    assignment: Pick<
      AssessmentAssignment,
      'targetType' | 'orgUnitIds' | 'roleIds' | 'userIds'
    >,
    allowedSet: Set<string>,
  ) {
    const roleIds = stringIds(assignment.roleIds);
    if (roleIds.length > 0) return false;
    if (assignment.targetType === 'GROUP') {
      const orgUnitIds = stringIds(assignment.orgUnitIds);
      return (
        orgUnitIds.length > 0 && orgUnitIds.every((id) => allowedSet.has(id))
      );
    }
    const userIds = stringIds(assignment.userIds);
    if (!userIds.length) return false;
    const count = await db.user.count({
      where: {
        id: { in: userIds },
        ...activeAcademicUser,
        orgUnitId: { in: [...allowedSet] },
      },
    });
    return count === userIds.length;
  }
  private async filterScopedAssignments(
    db: Db,
    assignments: AssessmentAssignment[],
    allowedOrgUnitIds: string[],
  ) {
    if (!assignments.length) return [];
    const allowedSet = new Set(allowedOrgUnitIds);
    const individualUserIds = [
      ...new Set(
        assignments
          .filter(
            (a) =>
              a.targetType === 'INDIVIDUAL' && !stringIds(a.roleIds).length,
          )
          .flatMap((a) => stringIds(a.userIds)),
      ),
    ];
    const scopedUsers = individualUserIds.length
      ? await db.user.findMany({
          where: {
            id: { in: individualUserIds },
            ...activeAcademicUser,
            orgUnitId: { in: allowedOrgUnitIds },
          },
          select: { id: true },
        })
      : [];
    const scopedUserSet = new Set(scopedUsers.map((u) => u.id));
    return assignments.filter((assignment) => {
      if (stringIds(assignment.roleIds).length > 0) return false;
      if (assignment.targetType === 'GROUP') {
        const orgUnitIds = stringIds(assignment.orgUnitIds);
        return (
          orgUnitIds.length > 0 && orgUnitIds.every((id) => allowedSet.has(id))
        );
      }
      const userIds = stringIds(assignment.userIds);
      return userIds.length > 0 && userIds.every((id) => scopedUserSet.has(id));
    });
  }
  async options(actorId: string) {
    const scope = await assignmentScope(this.db, actorId, 'view');
    const [base, academicUsers] = await Promise.all([
      this.targets.audienceOptions(this.db),
      this.db.user.findMany({
        where: activeAcademicUser,
        select: { id: true },
      }),
    ]);
    const academicUserIds = new Set(academicUsers.map((u) => u.id));
    if (scope.isGlobal) {
      const users = base.users.filter((u) => academicUserIds.has(u.id));
      const unitCounts = new Map<string, number>();
      for (const user of users) {
        for (const unitId of user.orgUnitPathIds) {
          unitCounts.set(unitId, (unitCounts.get(unitId) ?? 0) + 1);
        }
      }
      return {
        ...base,
        orgUnits: base.orgUnits.map((u) => ({
          ...u,
          memberCount: unitCounts.get(u.id) ?? 0,
        })),
        users,
      };
    }
    const allowedSet = new Set(scope.allowedOrgUnitIds);
    const users = base.users.filter(
      (u) =>
        academicUserIds.has(u.id) &&
        u.orgUnitId !== null &&
        allowedSet.has(u.orgUnitId),
    );
    const unitCounts = new Map<string, number>();
    for (const user of users) {
      for (const unitId of user.orgUnitPathIds) {
        if (allowedSet.has(unitId)) {
          unitCounts.set(unitId, (unitCounts.get(unitId) ?? 0) + 1);
        }
      }
    }
    return {
      orgUnits: base.orgUnits
        .filter((u) => allowedSet.has(u.id))
        .map((u) => ({ ...u, memberCount: unitCounts.get(u.id) ?? 0 })),
      roles: [],
      users,
    };
  }
  async list(assessmentId: string, actorId: string) {
    const scope = await assignmentScope(this.db, actorId, 'view');
    await requireAssessment(this.db, assessmentId);
    const allAssignments = await this.db.assessmentAssignment.findMany({
      where: { assessmentId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const assignments = scope.isGlobal
      ? allAssignments
      : await this.filterScopedAssignments(
          this.db,
          allAssignments,
          scope.allowedOrgUnitIds,
        );
    const summaries = await this.targets.resolveListTargets(
      this.db,
      assignments,
    );
    return assignments.map((assignment) => {
      const summary = summaries.get(assignment.id);
      return {
        ...assignment,
        targets: summary?.targets ?? { orgUnits: [], roles: [], users: [] },
        matchedUserCount: summary?.matchedUserCount ?? 0,
      };
    });
  }
  async countByAssessment(assessmentIds: string[], actorId: string) {
    const counts = new Map<string, number>();
    if (!assessmentIds.length) return counts;
    let scope: Awaited<ReturnType<typeof assignmentScope>>;
    try {
      scope = await assignmentScope(this.db, actorId, 'view');
    } catch (error) {
      if (error instanceof ForbiddenException) return counts;
      throw error;
    }
    if (scope.isGlobal) {
      const grouped = await this.db.assessmentAssignment.groupBy({
        by: ['assessmentId'],
        where: { assessmentId: { in: assessmentIds } },
        _count: { _all: true },
      });
      for (const row of grouped) counts.set(row.assessmentId, row._count._all);
      return counts;
    }
    const allAssignments = await this.db.assessmentAssignment.findMany({
      where: { assessmentId: { in: assessmentIds } },
    });
    const scoped = await this.filterScopedAssignments(
      this.db,
      allAssignments,
      scope.allowedOrgUnitIds,
    );
    for (const assignment of scoped) {
      counts.set(
        assignment.assessmentId,
        (counts.get(assignment.assessmentId) ?? 0) + 1,
      );
    }
    return counts;
  }
  create(assessmentId: string, actorId: string, dto: AssessmentAssignmentDto) {
    return this.rbac.mutate(async (db) => {
      const scope = await assignmentScope(db, actorId, 'create');
      const assessment = await requireAssessment(db, assessmentId);
      const {
        targetType,
        orgUnitIds = [],
        roleIds = [],
        userIds = [],
        dueAt,
        note,
      } = dto;
      if (
        targetType === 'GROUP'
          ? userIds?.length
          : orgUnitIds?.length || roleIds?.length
      )
        throw new BadRequestException('Targets do not match assignment type');
      if (
        dueAt &&
        assessment.availableFrom &&
        new Date(dueAt) <= assessment.availableFrom
      )
        throw new BadRequestException(
          'Due date must be after assessment available time',
        );
      await this.targets.validate(db, dto);
      if (
        orgUnitIds.length &&
        (await db.orgUnit.count({
          where: { id: { in: orgUnitIds }, active: true },
        })) !== orgUnitIds.length
      )
        throw new BadRequestException('Inactive or invalid orgUnitIds');
      if (
        userIds.length &&
        (await db.user.count({
          where: { id: { in: userIds }, ...activeAcademicUser },
        })) !== userIds.length
      )
        throw new BadRequestException('Inactive or invalid userIds');
      if (!scope.isGlobal) {
        if (roleIds.length > 0) {
          throw new ForbiddenException(
            'Scoped administrators cannot assign by role',
          );
        }
        const allowedSet = new Set(scope.allowedOrgUnitIds);
        if (
          targetType === 'GROUP' &&
          (!orgUnitIds.length || orgUnitIds.some((id) => !allowedSet.has(id)))
        ) {
          throw new ForbiddenException(
            'Target organization unit is outside managed scope',
          );
        }
        if (
          targetType === 'INDIVIDUAL' &&
          (await db.user.count({
            where: {
              id: { in: userIds },
              ...activeAcademicUser,
              orgUnitId: { in: scope.allowedOrgUnitIds },
            },
          })) !== userIds.length
        ) {
          throw new ForbiddenException(
            'Target learner is outside managed scope',
          );
        }
      }
      const assignment = await db.assessmentAssignment.create({
        data: {
          assessmentId,
          createdById: actorId,
          targetType,
          orgUnitIds: orgUnitIds ?? [],
          roleIds: roleIds ?? [],
          userIds: userIds ?? [],
          dueAt: dueAt ? new Date(dueAt) : null,
          note,
        },
      });
      return this.view(db, assignment);
    });
  }
  remove(assessmentId: string, assignmentId: string, actorId: string) {
    return this.rbac.mutate(async (db) => {
      const scope = await assignmentScope(db, actorId, 'delete');
      await requireAssessment(db, assessmentId);
      const assignment = await db.assessmentAssignment.findFirst({
        where: { assessmentId, id: assignmentId },
      });
      if (!assignment)
        throw new NotFoundException('Assessment assignment not found');
      if (
        !scope.isGlobal &&
        !(await this.isAssignmentWithinScope(
          db,
          assignment,
          new Set(scope.allowedOrgUnitIds),
        ))
      ) {
        throw new ForbiddenException(
          'Cannot delete assignment outside managed scope',
        );
      }
      await db.assessmentAssignment.delete({ where: { id: assignment.id } });
      return { deleted: true };
    });
  }
}
