import { recordAssignment, syncRulePage } from './assignment-reconciliation';
import { academicRules } from '../../enrollments/mandatory-course';
import {
  recalculateEnrollmentDeadlinesForCourses,
  recordEnrollmentSourcesBatch,
} from '../../enrollments/enrollment-sources';
import { isSourceAuthoritativelyValid } from './smart-revoke-decision';
import {
  UnprocessableEntityException,
  BadRequestException,
  ConflictException,
  Injectable,
  HttpException,
  ServiceUnavailableException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService, SessionActor } from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import {
  AssignmentsQueryDto,
  CreateAssignmentDto,
  UpdateAssignmentMetadataDto,
} from './assignment.dto';
import { EnrollmentTargetsService } from './enrollment-targets.service';
import { AssignmentOperationsService } from './assignment-operations.service';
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
    @Optional() private readonly operations?: AssignmentOperationsService,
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
              programId: rule.programId,
              grantedById: actor.id,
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
        async (db) => {
          await this.operations?.assertNoActiveRuleOperation(db, id);
          return syncRulePage(db, this.targets, actor.id, id, after);
        },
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
  updateMetadata(
    actor: SessionActor,
    id: string,
    dto: UpdateAssignmentMetadataDto,
  ) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'update',
      async (db) => {
        await db.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
        if (dto.dueAt === undefined && dto.note === undefined) {
          throw new BadRequestException(
            'At least one editable field is required',
          );
        }
        const current = await db.courseAssignmentRule.findFirst({
          where: { id, ...academicRules },
          include: {
            program: {
              select: {
                courses: {
                  where: { course: { organizationId: academic } },
                  select: { courseId: true },
                },
              },
            },
          },
        });
        if (!current) throw new NotFoundException('Assignment rule not found');
        await this.operations?.assertNoActiveRuleOperation(db, id);
        const nextNote =
          dto.note === undefined ? current.note : dto.note?.trim() || null;
        const nextDueAt =
          dto.dueAt === undefined
            ? current.dueAt
            : dto.dueAt
              ? new Date(dto.dueAt)
              : null;

        const sameIds = (a: unknown, b: unknown) => {
          const left = Array.isArray(a)
            ? a.filter((v): v is string => typeof v === 'string')
            : [];
          const right = Array.isArray(b)
            ? b.filter((v): v is string => typeof v === 'string')
            : [];
          return (
            left.length === right.length &&
            right.every((item) => left.includes(item))
          );
        };
        const duplicates = await db.courseAssignmentRule.findMany({
          where: {
            id: { not: id },
            courseId: current.courseId,
            programId: current.programId,
            targetType: current.targetType,
            policy: current.policy,
            dueAt: nextDueAt,
            AND: [
              academicRules,
              nextNote
                ? { note: nextNote }
                : { OR: [{ note: null }, { note: '' }] },
            ],
          },
          select: { orgUnitIds: true, roleIds: true, userIds: true },
        });
        if (
          duplicates.some(
            (rule) =>
              sameIds(rule.orgUnitIds, current.orgUnitIds) &&
              sameIds(rule.roleIds, current.roleIds) &&
              sameIds(rule.userIds, current.userIds),
          )
        ) {
          throw new ConflictException('Assignment already exists');
        }

        const updated = await db.courseAssignmentRule.updateMany({
          where: { id, revision: dto.expectedRevision },
          data: {
            note: nextNote,
            dueAt: nextDueAt,
            revision: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new ConflictException({
            code: 'ASSIGNMENT_REVISION_CONFLICT',
            message:
              'Assignment rule was modified by another administrator. Reload and try again.',
          });
        }

        const dueAtChanged =
          (current.dueAt?.getTime() ?? null) !== (nextDueAt?.getTime() ?? null);
        let recalculatedEnrollments = 0;
        if (dueAtChanged && current.policy === 'AUTO_ENROLL') {
          const courseIds = current.courseId
            ? [current.courseId]
            : (current.program?.courses.map((c) => c.courseId) ?? []);
          const candidates = await db.enrollment.findMany({
            where: { courseId: { in: courseIds }, status: 'ACTIVE' },
            select: { id: true },
            take: 501,
          });
          if (candidates.length > 500) {
            throw new UnprocessableEntityException('ASSIGNMENT_DEADLINE_LIMIT');
          }
          recalculatedEnrollments =
            await recalculateEnrollmentDeadlinesForCourses(db, courseIds);
        }

        await recordAssignment(db, actor.id, id, 'UPDATE', {
          previousNote: current.note,
          nextNote,
          previousDueAt: current.dueAt?.toISOString() ?? null,
          nextDueAt: nextDueAt?.toISOString() ?? null,
          previousRevision: dto.expectedRevision,
          nextRevision: dto.expectedRevision + 1,
          recalculatedEnrollments,
        });

        const reloaded = await db.courseAssignmentRule.findUniqueOrThrow({
          where: { id },
          include,
        });
        const summaries = await this.targets.resolveListTargets(db, [reloaded]);
        const summary = summaries.get(reloaded.id);
        return {
          ...reloaded,
          ...summary,
          userIds:
            summary?.targets.users.map((user: { id: string }) => user.id) ?? [],
        };
      },
      3000,
    );
  }
  remove(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'delete',
      async (db) => {
        const rule = await db.courseAssignmentRule.findFirst({
          where: { id, ...academicRules },
        });
        if (!rule) throw new NotFoundException('Assignment rule not found');
        await this.operations?.assertNoActiveRuleOperation(db, id);
        const courseIds = await this.targets.courses(
          db,
          rule.courseId,
          rule.programId,
        );
        if (courseIds.length > 0) {
          const probe = await db.enrollment.findMany({
            where: { courseId: { in: courseIds }, status: 'ACTIVE' },
            select: { id: true },
            take: 501,
          });
          if (probe.length > 500) {
            throw new UnprocessableEntityException({
              code: 'ASSIGNMENT_DELETE_PREVIEW_REQUIRED',
              message:
                'Assignment rule affects more than 500 enrollments; use the preview and durable delete operation.',
            });
          }

          await db.enrollmentSource.updateMany({
            where: {
              assignmentRuleId: id,
              status: 'ACTIVE',
              organizationId: academic,
            },
            data: {
              status: 'REVOKED',
              revokedById: actor.id,
              revokedAt: new Date(),
              revokeReason: 'RULE_DELETED_KEEP_ENROLLMENTS',
            },
          });

          const affectedEnrollments = await db.enrollment.findMany({
            where: {
              courseId: { in: courseIds },
              status: 'ACTIVE',
              OR: [
                { assignmentRuleId: id },
                { sources: { some: { assignmentRuleId: id } } },
              ],
            },
            include: {
              course: {
                select: { id: true, status: true, enrollmentMode: true },
              },
              sources: {
                where: { status: 'ACTIVE' },
                include: {
                  assignmentRule: {
                    include: {
                      course: { select: { organizationId: true, status: true } },
                      program: {
                        select: {
                          status: true,
                          courses: { select: { courseId: true } },
                        },
                      },
                    },
                  },
                  enrollmentRequest: {
                    select: {
                      id: true,
                      userId: true,
                      courseId: true,
                      programId: true,
                      status: true,
                    },
                  },
                },
              },
            },
          });

          if (affectedEnrollments.length > 0) {
            const allUnits = await db.orgUnit.findMany({
              select: { id: true, parentId: true },
            });
            const affectedUserIds = [
              ...new Set(affectedEnrollments.map((e) => e.userId)),
            ];
            const users = await db.user.findMany({
              where: { id: { in: affectedUserIds } },
              select: {
                id: true,
                active: true,
                orgUnitId: true,
                memberships: {
                  where: { organizationId: academic, active: true },
                  select: { id: true },
                },
                userRoles: { select: { roleId: true } },
              },
            });
            const userMetaMap = new Map(
              users.map((u) => [
                u.id,
                {
                  activeAcademic: u.active && u.memberships.length > 0,
                  orgUnitId: u.orgUnitId,
                  roleIds: new Set(u.userRoles.map((r) => r.roleId)),
                },
              ]),
            );

            for (const enrollment of affectedEnrollments) {
              const userMeta = userMetaMap.get(enrollment.userId);
              const hasLegacy = enrollment.sources.some(
                (s) => s.sourceType === 'LEGACY_UNKNOWN',
              );
              const hasValidOther = enrollment.sources.some(
                (s) =>
                  s.assignmentRuleId !== id &&
                  isSourceAuthoritativelyValid(
                    s,
                    enrollment.userId,
                    enrollment.course,
                    userMeta,
                    allUnits,
                  ),
              );
              if (!hasLegacy && !hasValidOther) {
                await recordEnrollmentSourcesBatch(db, {
                  userIds: [enrollment.userId],
                  courseIds: [enrollment.courseId],
                  sourceType: 'MANUAL_RETENTION',
                  sourceKey: `MANUAL_RETENTION:${id}`,
                  programId: rule.programId,
                  grantedById: actor.id,
                });
              }
            }
          }
        }

        await db.courseAssignmentRule.delete({ where: { id } });
        if (rule.policy === 'AUTO_ENROLL' && rule.dueAt && courseIds.length) {
          await recalculateEnrollmentDeadlinesForCourses(db, courseIds);
        }
        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: id,
            resourceType: 'CourseAssignmentRule',
            action: 'COURSE_ASSIGNMENT.DELETE',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
              policy: rule.policy,
              courseId: rule.courseId,
              programId: rule.programId,
            },
          },
        });
        return { deleted: true, actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS' };
      },
    );
  }
}
