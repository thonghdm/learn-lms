import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EnrollmentSourceType, Prisma } from '@prisma/client';
import {
  recalculateEnrollmentDeadlinesForCourses,
  recordEnrollmentSourcesBatch,
} from '../../enrollments/enrollment-sources';
import { PrismaService } from '../../prisma/prisma.service';
import {
  hasPermission,
  RbacService,
  roleInclude,
  SessionActor,
} from '../../rbac/rbac.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import {
  AdminCancelEnrollmentDto,
  AdminEnrollmentsQueryDto,
  AdminReactivateEnrollmentDto,
} from './admin-enrollments.dto';

@Injectable()
export class AdminEnrollmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  private async resolveAcademicEnrollmentScope(
    db: Prisma.TransactionClient,
    actorId: string,
    action: 'view' | 'create' | 'delete',
  ): Promise<{ isSystemAdmin: boolean; managedUnits: string[] }> {
    const actor = await db.user.findUnique({
      where: { id: actorId },
      include: roleInclude,
    });
    if (!actor?.active) {
      throw new ForbiddenException('Permission denied');
    }
    const isSystemAdmin = actor.userRoles.some(
      ({ role }) => role.isSystemAdmin,
    );
    if (isSystemAdmin) {
      return { isSystemAdmin: true, managedUnits: [] };
    }
    if (
      !hasPermission(actor, 'enrollment_management', action) &&
      !hasPermission(actor, 'course_assignment', action)
    ) {
      throw new ForbiddenException('Permission denied');
    }
    const managedUnits = await managedOrgUnitIds(db, actorId);
    if (!managedUnits.length) {
      throw new ForbiddenException('No managed units');
    }
    return { isSystemAdmin: false, managedUnits };
  }

  async listEnrollments(
    actor: SessionActor,
    query: AdminEnrollmentsQueryDto,
  ) {
    const scope = await this.db.$transaction((tx) =>
      this.resolveAcademicEnrollmentScope(tx, actor.id, 'view'),
    );
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const search = query.search?.trim();

    const userWhere: Prisma.UserWhereInput | undefined =
      !scope.isSystemAdmin || search
        ? {
            ...(!scope.isSystemAdmin
              ? { orgUnitId: { in: scope.managedUnits } }
              : {}),
            ...(search
              ? {
                  OR: [
                    { firstName: { contains: search, mode: 'insensitive' as const } },
                    { lastName: { contains: search, mode: 'insensitive' as const } },
                    {
                      username: {
                        contains: search,
                        mode: 'insensitive' as const,
                      },
                    },
                    { email: { contains: search, mode: 'insensitive' as const } },
                    {
                      employeeCode: {
                        contains: search,
                        mode: 'insensitive' as const,
                      },
                    },
                  ],
                }
              : {}),
          }
        : undefined;

    const where: Prisma.EnrollmentWhereInput = {
      course: { organizationId: academic },
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.cancellationReason
        ? { cancellationReason: query.cancellationReason }
        : {}),
      ...(userWhere ? { user: userWhere } : {}),
    };

    const [items, total] = await Promise.all([
      this.db.enrollment.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              username: true,
              email: true,
              employeeCode: true,
              active: true,
              orgUnit: { select: { id: true, code: true, nameI18n: true } },
            },
          },
          course: {
            select: {
              id: true,
              code: true,
              title: true,
              status: true,
              deliveryMode: true,
              enrollmentMode: true,
            },
          },
          sources: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              sourceType: true,
              sourceKey: true,
              assignmentRuleId: true,
              programId: true,
              grantedAt: true,
            },
            orderBy: { grantedAt: 'asc' },
          },
        },
      }),
      this.db.enrollment.count({ where }),
    ]);

    const userIds = [...new Set(items.map((i) => i.userId))];
    const courseIds = [...new Set(items.map((i) => i.courseId))];
    const offlineByPair = new Map<
      string,
      { registered: string[]; attended: string[] }
    >();
    const protectedLearningPairs = new Set<string>();

    if (userIds.length > 0 && courseIds.length > 0) {
      const [certs, videos, homeworks, attempts, timers, attendances] =
        await Promise.all([
          this.db.certificate.findMany({
            where: {
              userId: { in: userIds },
              courseId: { in: courseIds },
              approvalStatus: 'APPROVED',
            },
            select: { userId: true, courseId: true },
          }),
          this.db.videoProgress.findMany({
            where: {
              userId: { in: userIds },
              courseId: { in: courseIds },
            },
            select: { userId: true, courseId: true },
          }),
          this.db.homeworkSubmission.findMany({
            where: {
              userId: { in: userIds },
              assignment: { courseId: { in: courseIds } },
            },
            select: { userId: true, assignment: { select: { courseId: true } } },
          }),
          this.db.assessmentAttempt.findMany({
            where: {
              userId: { in: userIds },
              assessment: {
                courseLinks: { some: { courseId: { in: courseIds } } },
              },
            },
            select: {
              userId: true,
              assessment: {
                select: {
                  courseLinks: {
                    where: { courseId: { in: courseIds } },
                    select: { courseId: true },
                  },
                },
              },
            },
          }),
          this.db.assessmentTimer.findMany({
            where: {
              userId: { in: userIds },
              expiresAt: { gt: new Date() },
              assessment: {
                courseLinks: { some: { courseId: { in: courseIds } } },
              },
            },
            select: {
              userId: true,
              assessment: {
                select: {
                  courseLinks: {
                    where: { courseId: { in: courseIds } },
                    select: { courseId: true },
                  },
                },
              },
            },
          }),
          this.db.$queryRaw<
            Array<{
              userId: string;
              courseId: string;
              sessionId: string;
              status: string;
              checkedInAt: Date | null;
              checkedOutAt: Date | null;
              learnerSignatureKey: string | null;
            }>
          >`
            SELECT oa."userId", os."courseId", oa."sessionId", oa."status",
                   oa."checkedInAt", oa."checkedOutAt", oa."learnerSignatureKey"
            FROM "OfflineAttendance" oa
            INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
            WHERE oa."userId" = ANY(${userIds}::text[])
              AND os."courseId" = ANY(${courseIds}::text[])
              AND oa."status" <> 'CANCELLED'
          `,
        ]);

      for (const c of certs) protectedLearningPairs.add(`${c.userId}:${c.courseId}`);
      for (const v of videos) protectedLearningPairs.add(`${v.userId}:${v.courseId}`);
      for (const h of homeworks) {
        protectedLearningPairs.add(`${h.userId}:${h.assignment.courseId}`);
      }
      for (const a of attempts) {
        const links = a.assessment.courseLinks as Array<{ courseId: string }>;
        for (const l of links) {
          protectedLearningPairs.add(`${a.userId}:${l.courseId}`);
        }
      }
      for (const t of timers) {
        const links = t.assessment.courseLinks as Array<{ courseId: string }>;
        for (const l of links) {
          protectedLearningPairs.add(`${t.userId}:${l.courseId}`);
        }
      }
      for (const oa of attendances) {
        const pk = `${oa.userId}:${oa.courseId}`;
        const entry = offlineByPair.get(pk) ?? {
          registered: [],
          attended: [],
        };
        if (
          oa.status === 'REGISTERED' &&
          oa.checkedInAt === null &&
          oa.checkedOutAt === null &&
          oa.learnerSignatureKey === null
        ) {
          entry.registered.push(oa.sessionId);
        } else {
          entry.attended.push(oa.sessionId);
          protectedLearningPairs.add(pk);
        }
        offlineByPair.set(pk, entry);
      }
    }

    return {
      items: items.map((e) => {
        const pk = `${e.userId}:${e.courseId}`;
        const offline = offlineByPair.get(pk) ?? {
          registered: [],
          attended: [],
        };
        return {
          id: e.id,
          userId: e.userId,
          courseId: e.courseId,
          status: e.status,
          cancellationReason: e.cancellationReason,
          cancelledAt: e.cancelledAt,
          cancelledById: e.cancelledById,
          progress: e.progress,
          dueAt: e.dueAt,
          independentDueAt: e.independentDueAt,
          updatedAt: e.updatedAt,
          user: e.user,
          course: e.course,
          activeSources: e.sources,
          hasProtectedLearning:
            protectedLearningPairs.has(pk) || e.progress > 0,
          registeredOfflineSessionIds: [...new Set(offline.registered)].sort(),
          attendedOfflineSessionIds: [...new Set(offline.attended)].sort(),
        };
      }),
      pagination: pagination(page, pageSize, total),
    };
  }

  async cancelEnrollment(
    actor: SessionActor,
    id: string,
    dto: AdminCancelEnrollmentDto,
  ) {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Cancellation reason is required.');
    }

    return this.rbac.mutateAcademicAny(
      actor,
      [
        { module: 'enrollment_management', action: 'delete' },
        { module: 'course_assignment', action: 'delete' },
      ],
      async (db) => {
        const scope = await this.resolveAcademicEnrollmentScope(
          db,
          actor.id,
          'delete',
        );

        const locked = await db.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Enrollment"
          WHERE "id" = ${id}
          FOR UPDATE
        `;
        if (!locked[0]) {
          throw new NotFoundException('Enrollment not found');
        }

        const enrollment = await db.enrollment.findUnique({
          where: { id },
          include: {
            course: { select: { id: true, organizationId: true, status: true } },
            user: { select: { id: true, orgUnitId: true } },
          },
        });
        if (!enrollment || enrollment.course.organizationId !== academic) {
          throw new NotFoundException('Enrollment not found');
        }
        if (
          !scope.isSystemAdmin &&
          (!enrollment.user.orgUnitId ||
            !scope.managedUnits.includes(enrollment.user.orgUnitId))
        ) {
          throw new ForbiddenException(
            'Enrollment is outside your managed organizational units.',
          );
        }

        const expectedTs = new Date(dto.expectedUpdatedAt).getTime();
        if (enrollment.updatedAt.getTime() !== expectedTs) {
          throw new ConflictException({
            code: 'ENROLLMENT_STALE',
            message:
              'Enrollment state changed since it was loaded. Please refresh.',
          });
        }
        if (enrollment.status !== 'ACTIVE') {
          throw new ConflictException({
            code: 'ENROLLMENT_ALREADY_CANCELLED',
            message: 'Enrollment is already cancelled.',
          });
        }

        const [
          cert,
          video,
          homework,
          attempt,
          timer,
          attendances,
        ] = await Promise.all([
          db.certificate.findFirst({
            where: {
              userId: enrollment.userId,
              courseId: enrollment.courseId,
              approvalStatus: 'APPROVED',
            },
            select: { id: true },
          }),
          db.videoProgress.findFirst({
            where: {
              userId: enrollment.userId,
              courseId: enrollment.courseId,
            },
            select: { id: true },
          }),
          db.homeworkSubmission.findFirst({
            where: {
              userId: enrollment.userId,
              assignment: { courseId: enrollment.courseId },
            },
            select: { id: true },
          }),
          db.assessmentAttempt.findFirst({
            where: {
              userId: enrollment.userId,
              assessment: {
                courseLinks: { some: { courseId: enrollment.courseId } },
              },
            },
            select: { id: true },
          }),
          db.assessmentTimer.findFirst({
            where: {
              userId: enrollment.userId,
              expiresAt: { gt: new Date() },
              assessment: {
                courseLinks: { some: { courseId: enrollment.courseId } },
              },
            },
            select: { userId: true },
          }),
          db.$queryRaw<
            Array<{
              id: string;
              sessionId: string;
              status: string;
              checkedInAt: Date | null;
              checkedOutAt: Date | null;
              learnerSignatureKey: string | null;
            }>
          >`
            SELECT oa."id", oa."sessionId", oa."status",
                   oa."checkedInAt", oa."checkedOutAt", oa."learnerSignatureKey"
            FROM "OfflineAttendance" oa
            INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
            WHERE oa."userId" = ${enrollment.userId}
              AND os."courseId" = ${enrollment.courseId}
              AND oa."status" <> 'CANCELLED'
          `,
        ]);

        const hasAttendedOffline = attendances.some(
          (oa) =>
            oa.status !== 'REGISTERED' ||
            oa.checkedInAt !== null ||
            oa.checkedOutAt !== null ||
            oa.learnerSignatureKey !== null,
        );

        if (
          cert ||
          enrollment.progress > 0 ||
          video ||
          homework ||
          attempt ||
          timer ||
          hasAttendedOffline
        ) {
          throw new ConflictException({
            code: 'ENROLLMENT_PROTECTED_LEARNING',
            message:
              'Enrollment has protected learning or attendance records and cannot be cancelled.',
          });
        }

        const registeredSeats = attendances.filter(
          (oa) =>
            oa.status === 'REGISTERED' &&
            oa.checkedInAt === null &&
            oa.checkedOutAt === null &&
            oa.learnerSignatureKey === null,
        );
        let offlineSeatsReleased = 0;
        if (registeredSeats.length > 0) {
          if (dto.offlineSeatConsent !== true) {
            throw new BadRequestException({
              code: 'OFFLINE_SEAT_CONSENT_REQUIRED',
              message:
                'Explicit offline seat consent is required to release registered offline seats.',
            });
          }
          const sessionIds = [
            ...new Set(registeredSeats.map((s) => s.sessionId)),
          ].sort();
          await db.$queryRaw`
            SELECT "id" FROM "OfflineSession"
            WHERE "id" = ANY(${sessionIds}::text[])
            ORDER BY "id" ASC
            FOR UPDATE
          `;
          const cancelledSeats = await db.offlineAttendance.updateMany({
            where: {
              sessionId: { in: sessionIds },
              userId: enrollment.userId,
              status: 'REGISTERED',
              checkedInAt: null,
              checkedOutAt: null,
              learnerSignatureKey: null,
            },
            data: {
              status: 'CANCELLED',
              updatedById: actor.id,
              note: `Cancelled by admin: ${reason}`,
            },
          });
          offlineSeatsReleased = cancelledSeats.count;
        }

        const revokedSources = await db.enrollmentSource.updateMany({
          where: {
            enrollmentId: enrollment.id,
            status: 'ACTIVE',
          },
          data: {
            status: 'REVOKED',
            revokedById: actor.id,
            revokedAt: new Date(),
            revokeReason: 'ADMIN_MANUAL_CANCEL',
          },
        });

        const updated = await db.enrollment.update({
          where: { id: enrollment.id },
          data: {
            status: 'CANCELLED',
            cancellationReason: 'ADMIN_MANUAL',
            cancelledAt: new Date(),
            cancelledById: actor.id,
            dueAt: null,
            assignmentRuleId: null,
          },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: enrollment.id,
            resourceType: 'Enrollment',
            action: 'ENROLLMENT.ADMIN_CANCEL',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              enrollmentId: enrollment.id,
              userId: enrollment.userId,
              courseId: enrollment.courseId,
              reason,
              revokedSourceCount: revokedSources.count,
              offlineSeatsReleased,
            },
          },
        });

        return updated;
      },
    );
  }

  async reactivateEnrollment(
    actor: SessionActor,
    id: string,
    dto: AdminReactivateEnrollmentDto,
  ) {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Reactivation reason is required.');
    }

    return this.rbac.mutateAcademicAny(
      actor,
      [
        { module: 'enrollment_management', action: 'create' },
        { module: 'course_assignment', action: 'create' },
      ],
      async (db) => {
        const scope = await this.resolveAcademicEnrollmentScope(
          db,
          actor.id,
          'create',
        );

        const locked = await db.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "Enrollment"
          WHERE "id" = ${id}
          FOR UPDATE
        `;
        if (!locked[0]) {
          throw new NotFoundException('Enrollment not found');
        }

        const enrollment = await db.enrollment.findUnique({
          where: { id },
          include: {
            course: { select: { id: true, organizationId: true, status: true } },
            user: {
              select: {
                id: true,
                active: true,
                orgUnitId: true,
                memberships: {
                  where: activeAcademicUser.memberships.some,
                  select: { id: true },
                },
              },
            },
          },
        });
        if (!enrollment || enrollment.course.organizationId !== academic) {
          throw new NotFoundException('Enrollment not found');
        }
        if (
          !scope.isSystemAdmin &&
          (!enrollment.user.orgUnitId ||
            !scope.managedUnits.includes(enrollment.user.orgUnitId))
        ) {
          throw new ForbiddenException(
            'Enrollment is outside your managed organizational units.',
          );
        }

        const expectedTs = new Date(dto.expectedUpdatedAt).getTime();
        if (enrollment.updatedAt.getTime() !== expectedTs) {
          throw new ConflictException({
            code: 'ENROLLMENT_STALE',
            message:
              'Enrollment state changed since it was loaded. Please refresh.',
          });
        }
        if (enrollment.status !== 'CANCELLED') {
          throw new ConflictException({
            code: 'ENROLLMENT_ALREADY_ACTIVE',
            message: 'Enrollment is already active.',
          });
        }
        if (!enrollment.user.active || enrollment.user.memberships.length === 0) {
          throw new BadRequestException({
            code: 'USER_INACTIVE_OR_NO_MEMBERSHIP',
            message:
              'User must be active with an active academic membership to reactivate.',
          });
        }
        if (enrollment.course.status !== 'PUBLISHED') {
          throw new ConflictException({
            code: 'COURSE_NOT_PUBLISHED',
            message: 'Only published courses can be reactivated.',
          });
        }

        const previousCancellationReason = enrollment.cancellationReason;

        await db.enrollment.update({
          where: { id: enrollment.id },
          data: {
            status: 'ACTIVE',
            cancellationReason: null,
            cancelledAt: null,
            cancelledById: null,
          },
        });

        await recordEnrollmentSourcesBatch(db, {
          userIds: [enrollment.userId],
          courseIds: [enrollment.courseId],
          sourceType: EnrollmentSourceType.ADMIN_MANUAL,
          sourceKey: `ADMIN_MANUAL:${actor.id}`,
          grantedById: actor.id,
        });

        await recalculateEnrollmentDeadlinesForCourses(
          db,
          [enrollment.courseId],
          [enrollment.userId],
        );

        const updated = await db.enrollment.findUnique({
          where: { id: enrollment.id },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: enrollment.id,
            resourceType: 'Enrollment',
            action: 'ENROLLMENT.ADMIN_REACTIVATE',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              enrollmentId: enrollment.id,
              userId: enrollment.userId,
              courseId: enrollment.courseId,
              previousCancellationReason,
              reason,
            },
          },
        });

        return updated;
      },
    );
  }
}
