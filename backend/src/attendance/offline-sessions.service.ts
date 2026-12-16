import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditScope, Prisma } from '@prisma/client';
import { hasPermission, RbacService } from '../rbac/rbac.service';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { requireAcademicCourseActor } from '../courses/academic-course-lifecycle';
import {
  AttendanceAccessService,
  academic,
  publicSession,
} from './attendance-access.service';
import {
  CreateOfflineSessionDto,
  UpdateOfflineSessionDto,
  SessionRosterDto,
} from './attendance.dto';
import { AttendanceSignaturesService } from './attendance-signatures.service';

@Injectable()
export class OfflineSessionsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly access: AttendanceAccessService,
    private readonly signatures: AttendanceSignaturesService,
  ) {}
  async signature(courseId: string, id: string, actorId: string) {
    await requireAcademicCourseActor(this.db, actorId, 'course', 'view');
    const session = await this.access.session(this.db, id);
    if (
      session.courseId !== courseId ||
      session.course.deliveryMode !== 'OFFLINE'
    )
      throw new NotFoundException('Session not found');
    return this.signatures.stream(
      session.proctorSignatureDriver,
      session.proctorSignatureKey,
    );
  }
  async options(courseId: string, actorId: string) {
    const actor = await requireAcademicCourseActor(
      this.db,
      actorId,
      'course',
      'view',
    );
    await this.course(courseId);
    const [users, enrolled, units] = await Promise.all([
      this.db.user.findMany({
        where: {
          active: true,
          memberships: { some: { organizationId: academic, active: true } },
        },
        select: {
          id: true,
          username: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
          orgUnitId: true,
          orgUnit: { select: { id: true, nameI18n: true } },
        },
        orderBy: { username: 'asc' },
      }),
      this.db.enrollment.findMany({
        where: { courseId, status: 'ACTIVE' },
        select: { userId: true },
      }),
      this.db.orgUnit.findMany({
        where: { active: true },
        select: { id: true, code: true, nameI18n: true, parentId: true },
        orderBy: { code: 'asc' },
      }),
    ]);
    const enrolledIds = new Set(enrolled.map((e) => e.userId));
    return {
      permissions: {
        create: hasPermission(actor, 'course', 'create'),
        update: hasPermission(actor, 'course', 'update'),
        delete: hasPermission(actor, 'course', 'delete'),
      },
      users: users.map((user) => ({
        ...user,
        isEnrolled: enrolledIds.has(user.id),
      })),
      units,
    };
  }
  async course(courseId: string) {
    const course = await this.db.course.findFirst({
      where: { id: courseId, organizationId: academic },
      include: { organization: { select: { timezone: true } } },
    });
    if (!course) throw new NotFoundException('Course not found');
    if (course.deliveryMode !== 'OFFLINE')
      throw new BadRequestException('Offline course required');
    return course;
  }
  async list(courseId: string, userId?: string, actorId?: string) {
    if (actorId && !userId) {
      await requireAcademicCourseActor(this.db, actorId, 'course', 'view');
    }
    const course = await this.course(courseId);
    if (userId) {
      await this.access.learner(this.db, userId, courseId, {
        requirePublished: true,
      });
    }
    const rows = await this.db.offlineSession.findMany({
      where: { courseId, ...(userId ? { status: { not: 'CANCELLED' } } : {}) },
      include: {
        proctor: {
          select: { id: true, username: true, firstName: true, lastName: true },
        },
        _count: {
          select: { attendances: { where: { status: { not: 'CANCELLED' } } } },
        },
        attendances: {
          where: { userId: userId ?? '' },
          select: { status: true },
        },
      },
      orderBy: [
        { displayOrder: 'asc' },
        { startsAt: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    const grouped = userId
      ? []
      : await this.db.offlineAttendance.groupBy({
          by: ['sessionId', 'status'],
          where: {
            sessionId: { in: rows.map((r) => r.id) },
            status: { not: 'CANCELLED' },
          },
          _count: { _all: true },
        });
    const countOf = (sessionId: string, statuses: string[]) =>
      grouped
        .filter((g) => g.sessionId === sessionId && statuses.includes(g.status))
        .reduce((sum, g) => sum + g._count._all, 0);
    const now = new Date();
    return rows.map((row) => ({
      ...publicSession(row),
      serverNow: now,
      registeredCount: row._count.attendances,
      remainingSeats:
        row.capacity === null
          ? null
          : Math.max(0, row.capacity - row._count.attendances),
      myStatus: userId ? (row.attendances[0]?.status ?? null) : null,
      course: {
        id: course.id,
        title: course.title,
        deliveryMode: course.deliveryMode,
        timezone: course.organization.timezone,
      },
      checkedInCount: countOf(row.id, ['CHECKED_IN']),
      checkedOutCount: countOf(row.id, ['CHECKED_OUT']),
      presentCount: countOf(row.id, ['CHECKED_IN', 'CHECKED_OUT']),
      absentCount: countOf(row.id, ['ABSENT']),
      canStartCheckIn:
        row.status === 'SCHEDULED' && row.startsAt <= now && row.endsAt >= now,
      expired: now > row.endsAt,
      attendances: undefined,
    }));
  }
  private validate(dto: { startsAt: string | Date; endsAt: string | Date }) {
    const offsetPattern = /(?:Z|[+-]\d{2}:\d{2})$/i;
    for (const value of [dto.startsAt, dto.endsAt]) {
      if (typeof value === 'string' && !offsetPattern.test(value.trim())) {
        throw new BadRequestException(
          'Timestamp must include a timezone offset',
        );
      }
    }
    const start = new Date(dto.startsAt);
    const end = new Date(dto.endsAt);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      throw new BadRequestException('Invalid session timestamp');
    }
    if (start >= end)
      throw new BadRequestException('startsAt must be before endsAt');
  }
  private async lockOfflineCourse(
    tx: Prisma.TransactionClient,
    courseId: string,
  ) {
    const [course] = await tx.$queryRaw<
      { deliveryMode: string; status: string }[]
    >`
      SELECT "deliveryMode", "status" FROM "Course"
      WHERE "id" = ${courseId} AND "organizationId" = ${academic}
      FOR NO KEY UPDATE
    `;
    if (!course) throw new NotFoundException('Course not found');
    if (course.deliveryMode !== 'OFFLINE')
      throw new BadRequestException('Offline course required');
    return course;
  }
  reorder(courseId: string, actorId: string, orderedIds: string[]) {
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'update');
      const course = await this.lockOfflineCourse(tx, courseId);
      if (course.status === 'ARCHIVED')
        throw new ConflictException('Archived courses cannot be modified');
      const rows = await tx.offlineSession.findMany({
        where: { courseId },
        select: { id: true, displayOrder: true },
      });
      const current = new Map(rows.map((row) => [row.id, row.displayOrder]));
      const positions = new Map(orderedIds.map((id, index) => [id, index]));
      if (
        positions.size !== orderedIds.length ||
        positions.size !== current.size ||
        orderedIds.some((id) => !current.has(id))
      ) {
        throw new ConflictException(
          'Session list changed. Reload and try again.',
        );
      }
      for (const [id, displayOrder] of positions) {
        if (current.get(id) !== displayOrder)
          await tx.offlineSession.update({
            where: { id },
            data: { displayOrder },
          });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'OFFLINE_SESSION_REORDER',
          resourceType: 'Course',
          resourceId: courseId,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: { orderedIds },
        },
      });
      return { orderedIds };
    });
  }
  async create(
    courseId: string,
    actorId: string,
    dto: CreateOfflineSessionDto,
  ) {
    const title = dto.title.trim();
    if (!title) throw new BadRequestException('Title is required');
    const location =
      typeof dto.location === 'string' ? dto.location.trim() || null : null;
    const note = typeof dto.note === 'string' ? dto.note.trim() || null : null;
    this.validate(dto);
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'create');
      const course = await this.lockOfflineCourse(tx, courseId);
      if (course.status === 'ARCHIVED')
        throw new ConflictException('Archived courses cannot be modified');
      await this.access.activeAcademicTarget(
        tx,
        dto.proctorUserId,
        'Proctor must be an active academic member',
      );
      const { _max } = await tx.offlineSession.aggregate({
        where: { courseId },
        _max: { displayOrder: true },
      });
      const created = await tx.offlineSession.create({
        data: {
          ...dto,
          title,
          location,
          note,
          startsAt: new Date(dto.startsAt),
          endsAt: new Date(dto.endsAt),
          courseId,
          displayOrder: (_max.displayOrder ?? -1) + 1,
          createdById: actorId,
          qrSecret: randomBytes(32).toString('hex'),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'OFFLINE_SESSION_CREATE',
          resourceType: 'OfflineSession',
          resourceId: created.id,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: {
            courseId,
            title: created.title,
            proctorUserId: created.proctorUserId,
            capacity: created.capacity,
            startsAt: created.startsAt.toISOString(),
            endsAt: created.endsAt.toISOString(),
          },
        },
      });
      return publicSession(created);
    });
  }
  update(
    courseId: string,
    id: string,
    actorId: string,
    dto: UpdateOfflineSessionDto,
  ) {
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'update');
      const session = await this.access.session(tx, id, true);
      if (
        session.courseId !== courseId ||
        session.course.deliveryMode !== 'OFFLINE'
      )
        throw new NotFoundException('Session not found');
      if (session.course.status === 'ARCHIVED')
        throw new ConflictException('Archived courses cannot be modified');
      if (session.status !== 'SCHEDULED')
        throw new ConflictException('Only scheduled sessions can be edited');
      this.validate({
        startsAt: dto.startsAt ?? session.startsAt,
        endsAt: dto.endsAt ?? session.endsAt,
      });
      const data: Prisma.OfflineSessionUncheckedUpdateInput = { ...dto };
      if (dto.title !== undefined) {
        const trimmedTitle = dto.title.trim();
        if (!trimmedTitle) throw new BadRequestException('Title is required');
        data.title = trimmedTitle;
      }
      if (dto.location !== undefined) {
        data.location =
          typeof dto.location === 'string' ? dto.location.trim() || null : null;
      }
      if (dto.note !== undefined) {
        data.note =
          typeof dto.note === 'string' ? dto.note.trim() || null : null;
      }
      if (dto.startsAt !== undefined) data.startsAt = new Date(dto.startsAt);
      if (dto.endsAt !== undefined) data.endsAt = new Date(dto.endsAt);
      if (dto.proctorUserId)
        await this.access.activeAcademicTarget(
          tx,
          dto.proctorUserId,
          'Proctor must be an active academic member',
        );
      const count = await tx.offlineAttendance.count({
        where: { sessionId: id, status: { not: 'CANCELLED' } },
      });
      if (dto.capacity != null && dto.capacity < count)
        throw new ConflictException('Capacity is below registered count');
      const updated = await tx.offlineSession.update({ where: { id }, data });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'OFFLINE_SESSION_UPDATE',
          resourceType: 'OfflineSession',
          resourceId: id,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: {
            courseId,
            title: updated.title,
            proctorUserId: updated.proctorUserId,
            capacity: updated.capacity,
            startsAt: updated.startsAt.toISOString(),
            endsAt: updated.endsAt.toISOString(),
          },
        },
      });
      return publicSession(updated);
    });
  }
  remove(courseId: string, id: string, actorId: string) {
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'delete');
      const course = await this.lockOfflineCourse(tx, courseId);
      if (course.status === 'ARCHIVED')
        throw new ConflictException('Archived courses cannot be modified');
      const session = await this.access.session(tx, id, true);
      if (
        session.courseId !== courseId ||
        session.course.deliveryMode !== 'OFFLINE'
      )
        throw new NotFoundException('Session not found');
      if (session.status === 'CANCELLED')
        throw new ConflictException('Session is already cancelled');
      const linked = await tx.offlineSession.findUniqueOrThrow({
        where: { id },
        select: {
          _count: {
            select: { homeworkAssignments: true, assessmentLinks: true },
          },
        },
      });
      if (linked._count.homeworkAssignments || linked._count.assessmentLinks)
        throw new ConflictException('Session has linked coursework');
      const totalAttendance = await tx.offlineAttendance.count({
        where: { sessionId: id },
      });
      const hasHistory =
        session.status !== 'SCHEDULED' ||
        Boolean(
          session.checkInOpenedAt ||
          session.checkOutOpenedAt ||
          session.closedAt ||
          session.proctorSignatureKey,
        ) ||
        totalAttendance > 0;
      if (!hasHistory) {
        await tx.offlineSession.delete({ where: { id } });
        await tx.auditLog.create({
          data: {
            actorId,
            action: 'OFFLINE_SESSION_DELETE',
            resourceType: 'OfflineSession',
            resourceId: id,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: { courseId, title: session.title },
          },
        });
        return { deleted: true };
      }
      const cancelledRegs = await tx.offlineAttendance.updateMany({
        where: { sessionId: id, status: 'REGISTERED' },
        data: { status: 'CANCELLED', updatedById: actorId },
      });
      const updated = await tx.offlineSession.update({
        where: { id },
        data: { status: 'CANCELLED' },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'OFFLINE_SESSION_CANCEL',
          resourceType: 'OfflineSession',
          resourceId: id,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: {
            courseId,
            title: session.title,
            previousStatus: session.status,
            cancelledRegistrations: cancelledRegs.count,
          },
        },
      });
      return publicSession(updated);
    });
  }
  async registerIn(
    tx: Prisma.TransactionClient,
    session: Awaited<ReturnType<AttendanceAccessService['session']>>,
    userIds: string[],
  ) {
    if (
      !['SCHEDULED', 'CHECK_IN_OPEN'].includes(session.status) ||
      new Date() > session.endsAt
    )
      throw new ConflictException('Registration is closed');
    const ids = [...new Set(userIds)];
    const eligible = await tx.user.findMany({
      where: {
        id: { in: ids },
        active: true,
        memberships: { some: { organizationId: academic, active: true } },
        enrollments: { some: { courseId: session.courseId, status: 'ACTIVE' } },
      },
      select: { id: true },
    });
    if (eligible.length !== ids.length)
      throw new BadRequestException('All learners must be active and enrolled');
    const allExisting = await tx.offlineAttendance.findMany({
      where: { sessionId: session.id },
      select: {
        userId: true,
        status: true,
        checkedInAt: true,
        checkedOutAt: true,
        learnerSignatureKey: true,
      },
    });
    const occupied = new Set(
      allExisting.filter((r) => r.status !== 'CANCELLED').map((r) => r.userId),
    );
    const idSet = new Set(ids);
    if (
      allExisting.some(
        (r) =>
          idSet.has(r.userId) &&
          r.status === 'CANCELLED' &&
          (r.checkedInAt !== null ||
            r.checkedOutAt !== null ||
            r.learnerSignatureKey !== null),
      )
    ) {
      throw new ConflictException(
        'Cancelled attendance history cannot be re-registered',
      );
    }
    const additions = ids.filter((id) => !occupied.has(id));
    if (
      session.capacity !== null &&
      occupied.size + additions.length > session.capacity
    )
      throw new ConflictException('Session is full');
    for (const userId of additions)
      await tx.offlineAttendance.upsert({
        where: { sessionId_userId: { sessionId: session.id, userId } },
        update: { status: 'REGISTERED', note: null, updatedById: null },
        create: { sessionId: session.id, userId },
      });
    return {
      registeredCount: occupied.size + additions.length,
      addedCount: additions.length,
      alreadyRegisteredCount: ids.length - additions.length,
      addedUserIds: additions,
    };
  }
  private async lockEnrollmentsForShare(
    tx: Prisma.TransactionClient,
    courseId: string,
    userIds: string[],
  ): Promise<Set<string>> {
    const uniqueIds = [...new Set(userIds)];
    if (uniqueIds.length === 0) return new Set();
    const rows = await tx.$queryRaw<{ userId: string }[]>`
      SELECT "userId" FROM "Enrollment"
      WHERE "courseId" = ${courseId} AND "userId" IN (${Prisma.join(uniqueIds)})
      ORDER BY "id" ASC
      FOR SHARE
    `;
    return new Set(rows.map((r) => r.userId));
  }
  register(id: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const meta = await tx.offlineSession.findFirst({
        where: { id, course: { organizationId: academic } },
        select: { courseId: true },
      });
      if (!meta) throw new NotFoundException('Session not found');
      const lockedUserIds = await this.lockEnrollmentsForShare(
        tx,
        meta.courseId,
        [userId],
      );
      const session = await this.access.session(tx, id, true);
      if (session.course.deliveryMode !== 'OFFLINE')
        throw new NotFoundException('Session not found');
      await this.access.learner(tx, userId, session.courseId, {
        requirePublished: true,
      });
      if (!lockedUserIds.has(userId))
        throw new ForbiddenException('Active enrollment required');
      const result = await this.registerIn(tx, session, [userId]);
      if (result.addedCount > 0) {
        await tx.auditLog.create({
          data: {
            actorId: userId,
            action: 'OFFLINE_SESSION_REGISTER',
            resourceType: 'OfflineSession',
            resourceId: id,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: {
              courseId: session.courseId,
              registeredCount: result.registeredCount,
            },
          },
        });
      }
      return {
        registeredCount: result.registeredCount,
        addedCount: result.addedCount,
        alreadyRegisteredCount: result.alreadyRegisteredCount,
      };
    });
  }
  cancel(id: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      if (session.course.deliveryMode !== 'OFFLINE')
        throw new NotFoundException('Session not found');
      await this.access.learner(tx, userId, session.courseId, {
        requirePublished: true,
      });
      if (
        !['SCHEDULED', 'CHECK_IN_OPEN'].includes(session.status) ||
        new Date() > session.endsAt
      )
        throw new ConflictException('Registration is closed');
      const row = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!row || row.status === 'CANCELLED')
        throw new NotFoundException('Registration not found');
      if (row.checkedInAt || row.checkedOutAt || row.status !== 'REGISTERED')
        throw new ConflictException('Attendance history cannot be cancelled');
      const updated = await tx.offlineAttendance.update({
        where: { id: row.id },
        data: { status: 'CANCELLED', updatedById: userId },
      });
      const registeredCount = await tx.offlineAttendance.count({
        where: { sessionId: id, status: { not: 'CANCELLED' } },
      });
      const remainingSeats =
        session.capacity === null
          ? null
          : Math.max(0, session.capacity - registeredCount);
      await tx.auditLog.create({
        data: {
          actorId: userId,
          action: 'OFFLINE_SESSION_UNREGISTER',
          resourceType: 'OfflineSession',
          resourceId: id,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: {
            courseId: session.courseId,
            attendanceId: row.id,
            registeredCount,
          },
        },
      });
      return {
        id: updated.id,
        sessionId: id,
        status: updated.status,
        registeredCount,
        remainingSeats,
      };
    });
  }
  roster(courseId: string, id: string, actorId: string, dto: SessionRosterDto) {
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'update');
      const units = await tx.orgUnit.findMany({
        where: { active: true },
        select: { id: true, parentId: true },
      });
      const activeUnitIds = new Set(units.map((u) => u.id));
      const scope = new Set(
        (dto.orgUnitIds ?? []).filter((unitId) => activeUnitIds.has(unitId)),
      );
      let changed = true;
      while (changed) {
        changed = false;
        for (const unit of units)
          if (
            unit.parentId &&
            scope.has(unit.parentId) &&
            !scope.has(unit.id)
          ) {
            scope.add(unit.id);
            changed = true;
          }
      }
      const initialUsers = scope.size
        ? await tx.user.findMany({
            where: {
              orgUnitId: { in: [...scope] },
              active: true,
              enrollments: { some: { courseId, status: 'ACTIVE' } },
              memberships: { some: { organizationId: academic, active: true } },
            },
            select: { id: true },
          })
        : [];
      const explicitUserIds = [...new Set(dto.userIds ?? [])];
      const candidateIds = [
        ...new Set([...explicitUserIds, ...initialUsers.map((u) => u.id)]),
      ];
      if (candidateIds.length === 0)
        throw new BadRequestException(
          'No active course enrollees were found in the selected learners or units',
        );
      const lockedUserIds = await this.lockEnrollmentsForShare(
        tx,
        courseId,
        candidateIds,
      );
      const session = await this.access.session(tx, id, true);
      if (
        session.courseId !== courseId ||
        session.course.deliveryMode !== 'OFFLINE'
      )
        throw new NotFoundException('Session not found');
      if (session.course.status === 'ARCHIVED')
        throw new ConflictException('Archived courses cannot be modified');
      if (explicitUserIds.some((uid) => !lockedUserIds.has(uid)))
        throw new BadRequestException(
          'All learners must be active and enrolled',
        );
      const lockedInitialUnitIds = initialUsers
        .map((u) => u.id)
        .filter((uid) => lockedUserIds.has(uid));
      const users =
        scope.size && lockedInitialUnitIds.length
          ? await tx.user.findMany({
              where: {
                id: { in: lockedInitialUnitIds },
                orgUnitId: { in: [...scope] },
                active: true,
                enrollments: { some: { courseId, status: 'ACTIVE' } },
                memberships: {
                  some: { organizationId: academic, active: true },
                },
              },
              select: { id: true },
            })
          : [];
      const ids = [
        ...new Set([...explicitUserIds, ...users.map((u) => u.id)]),
      ];
      if (ids.length === 0)
        throw new BadRequestException(
          'No active course enrollees were found in the selected learners or units',
        );
      const result = await this.registerIn(tx, session, ids);
      if (result.addedCount > 0) {
        await tx.auditLog.create({
          data: {
            actorId,
            action: 'OFFLINE_SESSION_ROSTER_ASSIGN',
            resourceType: 'OfflineSession',
            resourceId: id,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: {
              courseId,
              addedCount: result.addedCount,
              userIds: result.addedUserIds,
              registeredCount: result.registeredCount,
            },
          },
        });
      }
      return {
        registeredCount: result.registeredCount,
        addedCount: result.addedCount,
        alreadyRegisteredCount: result.alreadyRegisteredCount,
      };
    });
  }
  unassign(courseId: string, id: string, actorId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      await requireAcademicCourseActor(tx, actorId, 'course', 'update');
      const session = await this.access.session(tx, id, true);
      if (
        session.courseId !== courseId ||
        session.course.deliveryMode !== 'OFFLINE'
      )
        throw new NotFoundException('Session not found');
      if (!['SCHEDULED', 'CHECK_IN_OPEN'].includes(session.status))
        throw new ConflictException('Registration is closed');
      const row = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!row || row.status === 'CANCELLED')
        throw new NotFoundException('Registration not found');
      if (row.checkedInAt || row.checkedOutAt || row.status !== 'REGISTERED')
        throw new ConflictException('Attendance history cannot be removed');
      await tx.offlineAttendance.update({
        where: { id: row.id },
        data: { status: 'CANCELLED', updatedById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'OFFLINE_SESSION_ROSTER_REMOVE',
          resourceType: 'OfflineSession',
          resourceId: id,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: { courseId, userId, attendanceId: row.id },
        },
      });
      return { removed: true };
    });
  }
}
