import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import { AssignmentsQueryDto, CreateAssignmentDto } from './assignment.dto';
import { EnrollmentTargetsService } from './enrollment-targets.service';
const include = {
  course: { select: { id: true, title: true, code: true } },
  program: { select: { id: true, title: true, code: true } },
} as const;
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  async options(type: 'course' | 'program' = 'course') {
    const [allUnits, orgUnitCounts, roles, roleCounts, users, content] =
      await Promise.all([
        this.db.orgUnit.findMany({
          select: {
            id: true,
            code: true,
            nameI18n: true,
            parentId: true,
            active: true,
            sortOrder: true,
          },
        }),
        this.db.user.groupBy({
          by: ['orgUnitId'],
          where: { active: true, orgUnitId: { not: null } },
          _count: { _all: true },
        }),
        this.db.role.findMany({
          select: { id: true, code: true, nameI18n: true, level: true },
          orderBy: [{ level: 'asc' }, { code: 'asc' }],
        }),
        this.db.userRole.groupBy({
          by: ['roleId'],
          where: { user: { active: true } },
          _count: { _all: true },
        }),
        this.db.user.findMany({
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
        type === 'course'
          ? this.db.course
              .findMany({
                where: { organizationId: academic, status: 'PUBLISHED' },
                select: {
                  id: true,
                  code: true,
                  title: true,
                  imageUrl: true,
                  status: true,
                  _count: { select: { lessons: true } },
                  courseTags: {
                    select: {
                      tag: { select: { id: true, nameI18n: true } },
                    },
                  },
                },
                orderBy: [{ title: 'asc' }, { id: 'asc' }],
              })
              .then((courses) =>
                courses.map(({ imageUrl, _count, courseTags, ...course }) => ({
                  ...course,
                  coverUrl: imageUrl,
                  lessonCount: _count.lessons,
                  tags: courseTags.map(({ tag }) => tag),
                })),
              )
          : this.db.learningProgram
              .findMany({
                where: {
                  courses: {
                    every: { course: { organizationId: academic } },
                  },
                },
                select: {
                  id: true,
                  code: true,
                  title: true,
                  coverUrl: true,
                  status: true,
                  enrollmentMode: true,
                  _count: { select: { courses: true } },
                },
                orderBy: [{ title: 'asc' }, { id: 'asc' }],
              })
              .then((programs) =>
                programs.map(({ _count, ...program }) => ({
                  ...program,
                  courseCount: _count.courses,
                })),
              ),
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
    const common = {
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
    return type === 'course'
      ? { ...common, courses: content }
      : { ...common, programs: content };
  }
  async list(query: AssignmentsQueryDto) {
    const { page = 1, pageSize = 10, search, type } = query;
    const where: Prisma.CourseAssignmentRuleWhereInput = {
      OR: [
        { course: { organizationId: 'default-academic' } },
        { programId: { not: null } },
      ],
      ...(type === 'course'
        ? { courseId: { not: null } }
        : type === 'program'
          ? { programId: { not: null } }
          : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  {
                    course: {
                      title: { contains: search, mode: 'insensitive' },
                    },
                  },
                  {
                    program: {
                      title: { contains: search, mode: 'insensitive' },
                    },
                  },
                  { note: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };
    const [rules, total] = await Promise.all([
      this.db.courseAssignmentRule.findMany({
        where,
        include,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.courseAssignmentRule.count({ where }),
    ]);
    const targetSummaries = await this.targets.resolveListTargets(
      this.db,
      rules,
    );
    const items = rules.map((rule) => {
      const summary = targetSummaries.get(rule.id);
      if (!summary)
        throw new Error(`Missing target summary for assignment ${rule.id}`);
      return { ...rule, ...summary };
    });
    return { items, pagination: pagination(page, pageSize, total) };
  }
  create(actorId: string, dto: CreateAssignmentDto) {
    return this.rbac.mutate(async (db) => {
      if (
        (dto.courseId !== undefined && dto.courseIds !== undefined) ||
        (dto.programId !== undefined && dto.programIds !== undefined)
      )
        throw new BadRequestException(
          'Use either a singular or plural content field',
        );
      const courseIds = dto.courseIds ?? (dto.courseId ? [dto.courseId] : []);
      const programIds =
        dto.programIds ?? (dto.programId ? [dto.programId] : []);
      if (!!courseIds.length === !!programIds.length)
        throw new BadRequestException(
          'Select one or more courses or programs',
        );
      const content = await this.targets.resolveContent(db, {
        courseIds,
        programIds,
      });
      const normalizedTargets = {
        targetType: dto.targetType,
        orgUnitIds: dto.targetType === 'GROUP' ? (dto.orgUnitIds ?? []) : [],
        roleIds: dto.targetType === 'GROUP' ? (dto.roleIds ?? []) : [],
        userIds: dto.targetType === 'INDIVIDUAL' ? (dto.userIds ?? []) : [],
      };
      await this.targets.validate(db, normalizedTargets);
      const users = await this.targets.users(db, normalizedTargets);
      const rules = [];
      let enrolledCount = 0;
      for (const item of content) {
        const rule = await db.courseAssignmentRule.create({
          data: {
            courseId: item.courseId,
            programId: item.programId,
            targetType: normalizedTargets.targetType,
            orgUnitIds: normalizedTargets.orgUnitIds,
            roleIds: normalizedTargets.roleIds,
            userIds: normalizedTargets.userIds,
            policy: dto.policy ?? 'AUTO_ENROLL',
            dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
            note: dto.note ?? null,
            createdById: actorId,
          },
          include,
        });
        rules.push(rule);
        if (rule.policy === 'AUTO_ENROLL')
          enrolledCount += await this.targets.enroll(
            db,
            users,
            item.courseIds,
            { dueAt: rule.dueAt, assignmentRuleId: rule.id },
          );
      }
      return {
        ...(rules.length === 1 ? { rule: rules[0] } : {}),
        rules,
        createdCount: rules.length,
        matchedUserCount: users.length,
        enrolledCount,
      };
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      const rule = await db.courseAssignmentRule.findUnique({ where: { id } });
      if (!rule) throw new NotFoundException('Assignment rule not found');
      await this.targets.courses(db, rule.courseId, rule.programId);
      await db.courseAssignmentRule.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
