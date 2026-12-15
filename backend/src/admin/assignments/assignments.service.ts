import { recordAssignment, syncRulePage } from './assignment-reconciliation';
import { academicRules } from '../../enrollments/mandatory-course';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  HttpException,
  ServiceUnavailableException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService, SessionActor } from '../../rbac/rbac.service';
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
    const [common, content] = await Promise.all([
      this.targets.audienceOptions(this.db),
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
                status: { not: 'ARCHIVED' },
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
    return type === 'course'
      ? { ...common, courses: content }
      : { ...common, programs: content };
  }
  async list(query: AssignmentsQueryDto) {
    const { page = 1, pageSize = 10, search, type } = query;
    const where: Prisma.CourseAssignmentRuleWhereInput = {
      ...academicRules,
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
    const [rules, total] = await this.db.$transaction(
      [
        this.db.courseAssignmentRule.findMany({
          where,
          include,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        }),
        this.db.courseAssignmentRule.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const targetSummaries = await this.targets.resolveListTargets(
      this.db,
      rules,
    );
    const items = rules.map((rule) => {
      const summary = targetSummaries.get(rule.id);
      if (!summary)
        throw new Error(`Missing target summary for assignment ${rule.id}`);
      return {
        ...rule,
        ...summary,
        userIds: summary.targets.users.map((user: { id: string }) => user.id),
      };
    });
    return { items, pagination: pagination(page, pageSize, total) };
  }
  create(actor: SessionActor, dto: CreateAssignmentDto) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'create',
      async (db) => {
        if (
          [dto.courseId, dto.courseIds, dto.programId, dto.programIds].filter(
            (value) => value !== undefined,
          ).length !== 1
        )
          throw new BadRequestException('Select exactly one content field');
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
        const existing = await db.courseAssignmentRule.findMany({
          where: {
            ...(courseIds.length
              ? { courseId: { in: courseIds } }
              : { programId: { in: programIds } }),
            targetType: dto.targetType,
            policy: dto.policy ?? 'AUTO_ENROLL',
            dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
            AND: [
              academicRules,
              dto.note?.trim()
                ? { note: dto.note.trim() }
                : { OR: [{ note: null }, { note: '' }] },
            ],
          },
          select: { orgUnitIds: true, roleIds: true, userIds: true },
        });
        const sameIds = (a: unknown, b: string[]) =>
          Array.isArray(a) &&
          a.length === b.length &&
          b.every((id) => a.includes(id));
        if (
          existing.some(
            (rule) =>
              sameIds(rule.orgUnitIds, normalizedTargets.orgUnitIds) &&
              sameIds(rule.roleIds, normalizedTargets.roleIds) &&
              sameIds(rule.userIds, normalizedTargets.userIds),
          )
        )
          throw new ConflictException('Assignment already exists');
        const rules = [];
        const granted = new Set<string>();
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
              note: dto.note?.trim() || null,
              createdById: actor.id,
            },
            include,
          });
          await recordAssignment(db, actor.id, rule.id, 'CREATE', {
            matched: users.length,
            policy: rule.policy,
          });
          rules.push(rule);
          if (rule.policy === 'AUTO_ENROLL') {
            const pending = item.courseIds.filter((id) => !granted.has(id));
            await this.targets.enroll(db, users, pending, {
              dueAt: rule.dueAt,
              assignmentRuleId: rule.id,
            });
            for (const id of pending) granted.add(id);
          }
        }
        return {
          ...(rules.length === 1 ? { rule: rules[0] } : {}),
          rules,
          createdCount: rules.length,
          matchedUserCount: users.length,
          enrolledCount: users.length * granted.size,
        };
      },
    );
  }
  async sync(actor: SessionActor, id: string, after?: string) {
    try {
      return await this.rbac.mutateAcademic(
        actor,
        'course_assignment',
        'create',
        (db) => syncRulePage(db, this.targets, actor.id, id, after),
      );
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException({
        code: 'SYNC_FAILED',
        success: 0,
        skipped: 0,
        failed: 1,
        retryAfterCursor: after ?? null,
      });
    }
  }
  remove(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'delete',
      async (db) => {
        const rule = await db.courseAssignmentRule.findUnique({
          where: { id },
        });
        if (!rule) throw new NotFoundException('Assignment rule not found');
        await this.targets.courses(db, rule.courseId, rule.programId);
        await db.courseAssignmentRule.delete({ where: { id } });
        return { deleted: true };
      },
    );
  }
}
