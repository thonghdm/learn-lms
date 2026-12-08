import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AssignmentTargetType } from '@prisma/client';
import { Db } from '../../rbac/rbac.service';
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
    const programsById = new Map(programs.map((program) => [program.id, program]));
    return selection.programIds.map((programId) => ({
      courseId: null,
      programId,
      courseIds:
        programsById
          .get(programId)
          ?.courses.map(({ courseId }) => courseId) ?? [],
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
      (target.targetType === 'GROUP' && !orgUnitIds.length && !roleIds.length) ||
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
    const orgUnitIds = [...new Set(rules.flatMap((rule) => ids(rule.orgUnitIds)))];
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
  async enroll(db: Db, users: { id: string }[], courses: string[]) {
    let enrolledCount = 0;
    for (const user of users)
      for (const courseId of courses) {
        await db.enrollment.upsert({
          where: { userId_courseId: { userId: user.id, courseId } },
          create: { userId: user.id, courseId, status: 'active' },
          update: { status: 'active' },
        });
        enrolledCount++;
      }
    return enrolledCount;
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
