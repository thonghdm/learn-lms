import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Db } from '../../rbac/rbac.service';
import { academicCourse } from '../courses/course-builder.helpers';
export interface Targets {
  orgUnitIds?: unknown;
  roleIds?: unknown;
  userIds?: unknown;
}
const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];
@Injectable()
export class EnrollmentTargetsService {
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
