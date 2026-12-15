import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AssignmentTargetType } from '@prisma/client';
import { ancestorIdsFor } from '../../enrollments/mandatory-course';
import { PrismaService } from '../../prisma/prisma.service';
import { Db } from '../../rbac/rbac.service';
import { activeAcademicMembership } from '../../team-center/team-scope.service';
import { academicCourse } from '../courses/course-builder.helpers';
export interface Targets {
  targetType?: AssignmentTargetType;
  orgUnitIds?: unknown;
  roleIds?: unknown;
  userIds?: unknown;
}
export interface AssignmentSelection {
  courseIds: string[];
  programIds: string[];
}
export interface AssignmentContent {
  courseId: string | null;
  programId: string | null;
  courseIds: string[];
}
const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];
@Injectable()
export class EnrollmentTargetsService {
  private readonly logger = new Logger(EnrollmentTargetsService.name);

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async reconcileAutoEnrollForUser(userId: string): Promise<number> {
    if (!this.prisma) return 0;
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        active: true,
        orgUnitId: true,
        userRoles: { select: { roleId: true } },
        memberships: { where: activeAcademicMembership, select: { id: true } },
      },
    });
    if (!user || !user.active || !user.memberships.length) return 0;
    const units = user.orgUnitId
      ? await this.prisma.orgUnit.findMany({
          select: { id: true, parentId: true },
        })
      : [];
    const ancestors = ancestorIdsFor(
      user.orgUnitId,
      new Map(units.map((unit) => [unit.id, unit])),
    );
    const rules = await this.prisma.courseAssignmentRule.findMany({
      where: {
        policy: 'AUTO_ENROLL',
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
      select: {
        id: true,
        courseId: true,
        programId: true,
        dueAt: true,
        course: { select: { id: true, organizationId: true, status: true } },
        program: {
          select: {
            id: true,
            status: true,
            courses: {
              select: {
                courseId: true,
                course: { select: { organizationId: true, status: true } },
              },
            },
          },
        },
      },
    });
    if (!rules.length) return 0;
    return this.prisma.$transaction(async (tx) => {
      let total = 0;
      for (const rule of rules) {
        const eligibleCourseIds =
          rule.courseId && rule.course
            ? rule.course.organizationId === 'default-academic' &&
              rule.course.status === 'PUBLISHED'
              ? [rule.course.id]
              : []
            : rule.programId &&
                rule.program &&
                rule.program.status === 'PUBLISHED'
              ? rule.program.courses
                  .filter(
                    ({ course }) =>
                      course.organizationId === 'default-academic' &&
                      course.status === 'PUBLISHED',
                  )
                  .map(({ courseId }) => courseId)
              : [];
        if (eligibleCourseIds.length) {
          total += await this.enroll(tx, [{ id: userId }], eligibleCourseIds, {
            dueAt: rule.dueAt,
            assignmentRuleId: rule.id,
          });
        }
      }
      return total;
    });
  }

  async reconcileAutoEnrollForUsers(
    userIds: Iterable<string>,
  ): Promise<{ reconciled: number; failedUserIds: string[] }> {
    const uniqueIds = [...new Set(userIds)];
    let reconciled = 0;
    const failedUserIds: string[] = [];
    for (const userId of uniqueIds) {
      try {
        reconciled += await this.reconcileAutoEnrollForUser(userId);
      } catch (error) {
        failedUserIds.push(userId);
        this.logger.error(
          `Failed to reconcile AUTO_ENROLL assignments for user ${userId}`,
          error,
        );
      }
    }
    return { reconciled, failedUserIds };
  }
  async resolveContent(
    db: Db,
    selection: AssignmentSelection,
  ): Promise<AssignmentContent[]> {
    if (selection.courseIds.length) {
      const courses = await db.course.findMany({
        where: {
          id: { in: selection.courseIds },
          organizationId: 'default-academic',
        },
        select: { id: true },
      });
      if (courses.length !== selection.courseIds.length)
        throw new NotFoundException('Course not found');
      return selection.courseIds.map((courseId) => ({
        courseId,
        programId: null,
        courseIds: [courseId],
      }));
    }
    const programs = await db.learningProgram.findMany({
      where: { id: { in: selection.programIds } },
      select: {
        id: true,
        courses: {
          select: {
            courseId: true,
            course: { select: { organizationId: true } },
          },
        },
      },
    });
    if (
      programs.length !== selection.programIds.length ||
      programs.some((program) =>
        program.courses.some(
          ({ course }) => course.organizationId !== 'default-academic',
        ),
      )
    )
      throw new NotFoundException('Program not found');
    const programsById = new Map(
      programs.map((program) => [program.id, program]),
    );
    return selection.programIds.map((programId) => ({
      courseId: null,
      programId,
      courseIds:
        programsById.get(programId)?.courses.map(({ courseId }) => courseId) ??
        [],
    }));
  }
  async courses(db: Db, courseId?: string | null, programId?: string | null) {
    if (!!courseId === !!programId)
      throw new BadRequestException(
        'Exactly one courseId or programId is required',
      );
    if (courseId) {
      await academicCourse(db, courseId);
      return [courseId];
    }
    const program = await db.learningProgram.findUnique({
      where: { id: programId! },
      include: { courses: { include: { course: true } } },
    });
    if (
      !program ||
      program.courses.some(
        (c) => c.course.organizationId !== 'default-academic',
      )
    )
      throw new NotFoundException('Program not found');
    return program.courses.map((c) => c.courseId);
  }
  async validate(db: Db, target: Targets) {
    const orgUnitIds = ids(target.orgUnitIds),
      roleIds = ids(target.roleIds),
      userIds = ids(target.userIds);
    if (
      (target.targetType === 'GROUP' &&
        !orgUnitIds.length &&
        !roleIds.length) ||
      (target.targetType === 'INDIVIDUAL' && !userIds.length)
    )
      throw new BadRequestException('Assignment target is required');
    if (!orgUnitIds.length && !roleIds.length && !userIds.length)
      throw new BadRequestException(
        'At least one assignment target is required',
      );
    const [units, roles, users] = await Promise.all([
      db.orgUnit.count({ where: { id: { in: orgUnitIds } } }),
      db.role.count({ where: { id: { in: roleIds } } }),
      db.user.count({ where: { id: { in: userIds } } }),
    ]);
    if (
      units !== orgUnitIds.length ||
      roles !== roleIds.length ||
      users !== userIds.length
    )
      throw new BadRequestException('Invalid assignment targets');
  }
  async users(db: Db, target: Targets) {
    const units = await db.orgUnit.findMany({
      select: { id: true, parentId: true },
    });
    const expanded = new Set(ids(target.orgUnitIds));
    let changed = true;
    while (changed) {
      changed = false;
      for (const unit of units)
        if (
          unit.parentId &&
          expanded.has(unit.parentId) &&
          !expanded.has(unit.id)
        ) {
          expanded.add(unit.id);
          changed = true;
        }
    }
    return db.user.findMany({
      where: {
        active: true,
        OR: [
          { id: { in: ids(target.userIds) } },
          { orgUnitId: { in: [...expanded] } },
          { userRoles: { some: { roleId: { in: ids(target.roleIds) } } } },
        ],
      },
      select: { id: true },
    });
  }
  async resolveListTargets(
    db: Db,
    rules: readonly (Targets & { id: string })[],
  ) {
    if (!rules.length) return new Map();
    const orgUnitIds = [
      ...new Set(rules.flatMap((rule) => ids(rule.orgUnitIds))),
    ];
    const roleIds = [...new Set(rules.flatMap((rule) => ids(rule.roleIds)))];
    const userIds = [...new Set(rules.flatMap((rule) => ids(rule.userIds)))];
    const [allUnits, roles, users] = await Promise.all([
      db.orgUnit.findMany({
        select: { id: true, parentId: true, nameI18n: true },
        orderBy: { id: 'asc' },
      }),
      db.role.findMany({
        where: { id: { in: roleIds } },
        select: { id: true, nameI18n: true },
        orderBy: { id: 'asc' },
      }),
      db.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, username: true, firstName: true, lastName: true },
        orderBy: { id: 'asc' },
      }),
    ]);
    const unitById = new Map(allUnits.map((unit) => [unit.id, unit]));
    const childrenByParent = new Map<string, string[]>();
    for (const unit of allUnits) {
      if (!unit.parentId) continue;
      const children = childrenByParent.get(unit.parentId) ?? [];
      children.push(unit.id);
      childrenByParent.set(unit.parentId, children);
    }
    const candidateUnits = new Set(orgUnitIds);
    const pendingCandidateUnits = [...orgUnitIds];
    while (pendingCandidateUnits.length) {
      const parentId = pendingCandidateUnits.pop()!;
      for (const childId of childrenByParent.get(parentId) ?? [])
        if (!candidateUnits.has(childId)) {
          candidateUnits.add(childId);
          pendingCandidateUnits.push(childId);
        }
    }
    const candidates = await db.user.findMany({
      where: {
        active: true,
        OR: [
          { id: { in: userIds } },
          { orgUnitId: { in: [...candidateUnits] } },
          { userRoles: { some: { roleId: { in: roleIds } } } },
        ],
      },
      select: {
        id: true,
        orgUnitId: true,
        userRoles: { select: { roleId: true } },
      },
      orderBy: { id: 'asc' },
    });
    const rolesById = new Map(roles.map((role) => [role.id, role]));
    const usersById = new Map(users.map((user) => [user.id, user]));
    const results = new Map();
    for (const rule of rules) {
      const selectedUnits = ids(rule.orgUnitIds);
      const selectedRoles = ids(rule.roleIds);
      const selectedUsers = ids(rule.userIds);
      const expandedUnits = new Set(selectedUnits);
      const pendingUnits = [...selectedUnits];
      while (pendingUnits.length) {
        const parentId = pendingUnits.pop()!;
        for (const childId of childrenByParent.get(parentId) ?? [])
          if (!expandedUnits.has(childId)) {
            expandedUnits.add(childId);
            pendingUnits.push(childId);
          }
      }
      const roleSet = new Set(selectedRoles);
      const userSet = new Set(selectedUsers);
      const matchedUsers = candidates.filter(
        (user) =>
          userSet.has(user.id) ||
          (user.orgUnitId !== null && expandedUnits.has(user.orgUnitId)) ||
          user.userRoles.some(({ roleId }) => roleSet.has(roleId)),
      );
      results.set(rule.id, {
        targets: {
          orgUnits: selectedUnits.flatMap((id) => {
            const unit = unitById.get(id);
            return unit ? [{ id: unit.id, nameI18n: unit.nameI18n }] : [];
          }),
          roles: selectedRoles.flatMap((id) => {
            const role = rolesById.get(id);
            return role ? [{ id: role.id, nameI18n: role.nameI18n }] : [];
          }),
          users: selectedUsers.flatMap((id) => {
            const user = usersById.get(id);
            return user ? [user] : [];
          }),
        },
        matchedUserCount: matchedUsers.length,
      });
    }
    return results;
  }
  async enroll(
    db: Db,
    users: { id: string }[],
    courses: string[],
    options?: { dueAt?: Date | null; assignmentRuleId?: string | null },
  ) {
    if (!users.length || !courses.length) return 0;
    const userIds = users.map((u) => u.id);
    const existingList = await db.enrollment.findMany({
      where: {
        userId: { in: userIds },
        courseId: { in: courses },
      },
      select: {
        id: true,
        userId: true,
        courseId: true,
        dueAt: true,
        assignmentRuleId: true,
      },
    });
    const existingMap = new Map(
      existingList.map((e) => [`${e.userId}:${e.courseId}`, e]),
    );
    const nextDueAt = options?.dueAt ?? null;
    const nextRuleId = options?.assignmentRuleId ?? null;
    const orderedCourseIds = [...courses].sort();
    let enrolledCount = 0;
    for (const user of users) {
      for (const courseId of orderedCourseIds) {
        let existing = existingMap.get(`${user.id}:${courseId}`);
        if (!existing) {
          const inserted = await db.enrollment.createMany({
            data: {
              userId: user.id,
              courseId,
              status: 'ACTIVE',
              dueAt: nextDueAt,
              assignmentRuleId: nextRuleId,
            },
            skipDuplicates: true,
          });
          if (!inserted.count) {
            existing = await db.enrollment.findUniqueOrThrow({
              where: { userId_courseId: { userId: user.id, courseId } },
            });
          }
        }
        if (existing) {
          let resolvedDueAt = existing.dueAt;
          let resolvedRuleId = existing.assignmentRuleId;
          if (
            nextDueAt &&
            (!existing.dueAt || nextDueAt.getTime() < existing.dueAt.getTime())
          ) {
            resolvedDueAt = nextDueAt;
            resolvedRuleId = nextRuleId ?? existing.assignmentRuleId;
          } else if (!resolvedRuleId && nextRuleId) {
            resolvedRuleId = nextRuleId;
          }
          await db.enrollment.update({
            where: { id: existing.id },
            data: {
              status: 'ACTIVE',
              dueAt: resolvedDueAt,
              assignmentRuleId: resolvedRuleId,
            },
          });
        }
        enrolledCount++;
      }
    }
    return enrolledCount;
  }

  async findEarliestDueRuleForUser(
    db: Db,
    userId: string,
    courseIds: string[],
    programId?: string | null,
  ): Promise<{ dueAt: Date; assignmentRuleId: string } | null> {
    if (!courseIds.length && !programId) return null;
    const [user, rules, units] = await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          orgUnitId: true,
          userRoles: { select: { roleId: true } },
        },
      }),
      db.courseAssignmentRule.findMany({
        where: {
          dueAt: { not: null },
          OR: [
            ...(courseIds.length ? [{ courseId: { in: courseIds } }] : []),
            ...(programId ? [{ programId }] : []),
          ],
        },
        orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          targetType: true,
          orgUnitIds: true,
          roleIds: true,
          userIds: true,
          dueAt: true,
        },
      }),
      db.orgUnit.findMany({ select: { id: true, parentId: true } }),
    ]);
    if (!user || !rules.length) return null;
    const childrenMap = new Map<string, string[]>();
    for (const unit of units) {
      if (!unit.parentId) continue;
      const list = childrenMap.get(unit.parentId) ?? [];
      list.push(unit.id);
      childrenMap.set(unit.parentId, list);
    }
    const userRoleSet = new Set(user.userRoles.map((r) => r.roleId));
    for (const rule of rules) {
      if (!rule.dueAt) continue;
      if (rule.targetType === 'INDIVIDUAL') {
        if (ids(rule.userIds).includes(user.id)) {
          return { dueAt: rule.dueAt, assignmentRuleId: rule.id };
        }
        continue;
      }
      const roleMatch = ids(rule.roleIds).some((rid) => userRoleSet.has(rid));
      if (roleMatch) {
        return { dueAt: rule.dueAt, assignmentRuleId: rule.id };
      }
      if (user.orgUnitId) {
        const expanded = new Set(ids(rule.orgUnitIds));
        const queue = [...expanded];
        while (queue.length) {
          const curr = queue.shift()!;
          for (const childId of childrenMap.get(curr) ?? []) {
            if (!expanded.has(childId)) {
              expanded.add(childId);
              queue.push(childId);
            }
          }
        }
        if (expanded.has(user.orgUnitId)) {
          return { dueAt: rule.dueAt, assignmentRuleId: rule.id };
        }
      }
    }
    return null;
  }
  async audienceOptions(db: Db) {
    const [allUnits, orgUnitCounts, roles, roleCounts, users] =
      await Promise.all([
        db.orgUnit.findMany({
          select: {
            id: true,
            code: true,
            nameI18n: true,
            parentId: true,
            active: true,
            sortOrder: true,
          },
        }),
        db.user.groupBy({
          by: ['orgUnitId'],
          where: { active: true, orgUnitId: { not: null } },
          _count: { _all: true },
        }),
        db.role.findMany({
          select: { id: true, code: true, nameI18n: true, level: true },
          orderBy: [{ level: 'asc' }, { code: 'asc' }],
        }),
        db.userRole.groupBy({
          by: ['roleId'],
          where: { user: { active: true } },
          _count: { _all: true },
        }),
        db.user.findMany({
          where: { active: true },
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            orgUnitId: true,
            userRoles: { select: { roleId: true } },
          },
          orderBy: [
            { lastName: 'asc' },
            { firstName: 'asc' },
            { username: 'asc' },
          ],
        }),
      ]);
    const unitById = new Map(allUnits.map((unit) => [unit.id, unit]));
    const subtreeCounts = new Map(allUnits.map((unit) => [unit.id, 0]));
    for (const group of orgUnitCounts) {
      if (!group.orgUnitId) continue;
      let unit = unitById.get(group.orgUnitId);
      const visited = new Set<string>();
      while (unit && !visited.has(unit.id)) {
        visited.add(unit.id);
        subtreeCounts.set(
          unit.id,
          (subtreeCounts.get(unit.id) ?? 0) + group._count._all,
        );
        unit = unit.parentId ? unitById.get(unit.parentId) : undefined;
      }
    }
    const activeRoles = new Map(
      roleCounts.map(({ roleId, _count }) => [roleId, _count._all]),
    );
    const orgUnits = allUnits
      .filter(({ active }) => active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
      .map(({ id, code, nameI18n, parentId }) => ({
        id,
        code,
        nameI18n,
        parentId,
        memberCount: subtreeCounts.get(id) ?? 0,
      }));
    return {
      orgUnits,
      roles: roles.map((role) => ({
        ...role,
        memberCount: activeRoles.get(role.id) ?? 0,
      })),
      users: users.map(({ userRoles, ...user }) => {
        const orgUnitPathIds: string[] = [];
        let unit = user.orgUnitId ? unitById.get(user.orgUnitId) : undefined;
        const visited = new Set<string>();
        while (unit && !visited.has(unit.id)) {
          visited.add(unit.id);
          orgUnitPathIds.push(unit.id);
          unit = unit.parentId ? unitById.get(unit.parentId) : undefined;
        }
        return {
          ...user,
          orgUnitPathIds,
          roleIds: userRoles.map(({ roleId }) => roleId).sort(),
        };
      }),
    };
  }
  async labels(db: Db, target: Targets) {
    const [orgUnits, roles, users] = await Promise.all([
      db.orgUnit.findMany({
        where: { id: { in: ids(target.orgUnitIds) } },
        select: { id: true, nameI18n: true },
      }),
      db.role.findMany({
        where: { id: { in: ids(target.roleIds) } },
        select: { id: true, nameI18n: true },
      }),
      db.user.findMany({
        where: { id: { in: ids(target.userIds) } },
        select: { id: true, username: true, firstName: true, lastName: true },
      }),
    ]);
    return { orgUnits, roles, users };
  }
}
