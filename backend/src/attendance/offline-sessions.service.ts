import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasPermission, RbacService } from '../rbac/rbac.service';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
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
  async signature(courseId: string, id: string) {
    const session = await this.access.session(this.db, id);
    if (session.courseId !== courseId)
      throw new NotFoundException('Session not found');
    return this.signatures.stream(
      session.proctorSignatureDriver,
      session.proctorSignatureKey,
    );
  }
  async options(courseId: string, actorId: string) {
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
    const actor = await this.rbac.user(actorId);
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
  async list(courseId: string, userId?: string) {
    const course = await this.course(courseId);
    if (userId) await this.access.learner(this.db, userId, courseId);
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
        row.status === 'SCHEDULED' &&
        row.startsAt <= now &&
        row.endsAt >= now,
      expired: now > row.endsAt,
      attendances: undefined,
    }));
  }
  private validate(dto: { startsAt: string | Date; endsAt: string | Date }) {
    if (new Date(dto.startsAt) >= new Date(dto.endsAt))
      throw new BadRequestException('startsAt must be before endsAt');
  }
  private async lockOfflineCourse(tx: Prisma.TransactionClient, courseId: string) {
    const [course] = await tx.$queryRaw<{ deliveryMode: string }[]>`
      SELECT "deliveryMode" FROM "Course"
      WHERE "id" = ${courseId} AND "organizationId" = ${academic}
      FOR NO KEY UPDATE
    `;
    if (!course) throw new NotFoundException('Course not found');
    if (course.deliveryMode !== 'OFFLINE')
      throw new BadRequestException('Offline course required');
  }
  reorder(courseId: string, orderedIds: string[]) {
    return this.db.$transaction(async (tx) => {
      await this.lockOfflineCourse(tx, courseId);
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
        throw new ConflictException('Session list changed. Reload and try again.');
      }
      for (const [id, displayOrder] of positions) {
        if (current.get(id) !== displayOrder)
          await tx.offlineSession.update({ where: { id }, data: { displayOrder } });
      }
      return { orderedIds };
    });
  }
  async create(
    courseId: string,
    actorId: string,
    dto: CreateOfflineSessionDto,
  ) {
    await this.course(courseId);
    this.validate(dto);
    await this.access.member(this.db, dto.proctorUserId);
    return this.db.$transaction(async (tx) => {
      await this.lockOfflineCourse(tx, courseId);
      const { _max } = await tx.offlineSession.aggregate({
        where: { courseId },
        _max: { displayOrder: true },
      });
      return publicSession(await tx.offlineSession.create({
        data: {
          ...dto,
          courseId,
          displayOrder: (_max.displayOrder ?? -1) + 1,
          createdById: actorId,
          qrSecret: randomBytes(32).toString('hex'),
        },
      }));
    });
  }
  update(courseId: string, id: string, dto: UpdateOfflineSessionDto) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      if (session.courseId !== courseId)
        throw new NotFoundException('Session not found');
      if (session.status !== 'SCHEDULED')
        throw new ConflictException('Only scheduled sessions can be edited');
      this.validate({
        startsAt: dto.startsAt ?? session.startsAt,
        endsAt: dto.endsAt ?? session.endsAt,
      });
      if (dto.proctorUserId) await this.access.member(tx, dto.proctorUserId);
      const count = await tx.offlineAttendance.count({
        where: { sessionId: id, status: { not: 'CANCELLED' } },
      });
      if (dto.capacity != null && dto.capacity < count)
        throw new ConflictException('Capacity is below registered count');
      return publicSession(
        await tx.offlineSession.update({ where: { id }, data: dto }),
      );
    });
  }
  remove(courseId: string, id: string) {
    return this.db.$transaction(async (tx) => {
      await this.lockOfflineCourse(tx, courseId);
      const session = await this.access.session(tx, id, true);
      if (session.courseId !== courseId)
        throw new NotFoundException('Session not found');
      const linked = await tx.offlineSession.findUniqueOrThrow({
        where: { id },
        select: { _count: { select: { homeworkAssignments: true, assessmentLinks: true } } },
      });
      if (linked._count.homeworkAssignments || linked._count.assessmentLinks)
        throw new ConflictException('Session has linked coursework');
      const attended = await tx.offlineAttendance.count({
        where: {
          sessionId: id,
          OR: [
            { checkedInAt: { not: null } },
            { checkedOutAt: { not: null } },
            { status: { in: ['CHECKED_IN', 'CHECKED_OUT', 'ABSENT'] } },
          ],
        },
      });
      if (!attended && !session.proctorSignatureKey) {
        await tx.offlineSession.delete({ where: { id } });
        return { deleted: true };
      }
      await tx.offlineAttendance.updateMany({
        where: { sessionId: id, status: 'REGISTERED' },
        data: { status: 'CANCELLED' },
      });
      return publicSession(
        await tx.offlineSession.update({
          where: { id },
          data: { status: 'CANCELLED' },
        }),
      );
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
    const existing = await tx.offlineAttendance.findMany({
      where: { sessionId: session.id, status: { not: 'CANCELLED' } },
      select: { userId: true },
    });
    const occupied = new Set(existing.map((r) => r.userId));
    const additions = ids.filter((id) => !occupied.has(id));
    if (
      session.capacity !== null &&
      existing.length + additions.length > session.capacity
    )
      throw new ConflictException('Session is full');
    for (const userId of additions)
      await tx.offlineAttendance.upsert({
        where: { sessionId_userId: { sessionId: session.id, userId } },
        update: { status: 'REGISTERED' },
        create: { sessionId: session.id, userId },
      });
    return {
      registeredCount: existing.length + additions.length,
      addedCount: additions.length,
      alreadyRegisteredCount: ids.length - additions.length,
    };
  }
  register(id: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      await this.access.learner(tx, userId, session.courseId);
      return this.registerIn(tx, session, [userId]);
    });
  }
  cancel(id: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      await this.access.learner(tx, userId, session.courseId);
      if (
        !['SCHEDULED', 'CHECK_IN_OPEN'].includes(session.status) ||
        new Date() > session.endsAt
      )
        throw new ConflictException('Registration is closed');
      const row = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!row) throw new NotFoundException('Registration not found');
      if (row.checkedInAt)
        throw new ConflictException('Attendance history cannot be cancelled');
      return tx.offlineAttendance.update({
        where: { id: row.id },
        data: { status: 'CANCELLED' },
      });
    });
  }
  roster(courseId: string, id: string, dto: SessionRosterDto) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      if (session.courseId !== courseId)
        throw new NotFoundException('Session not found');
      const units = await tx.orgUnit.findMany({
        where: { active: true },
        select: { id: true, parentId: true },
      });
      const scope = new Set(dto.orgUnitIds ?? []);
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
      const users = scope.size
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
      const ids = [...new Set([
        ...(dto.userIds ?? []),
        ...users.map((u) => u.id),
      ])];
      if (ids.length === 0)
        throw new BadRequestException(
          'No active course enrollees were found in the selected learners or units',
        );
      return this.registerIn(tx, session, ids);
    });
  }
  /** Remove a registered learner who has not checked in yet. */
  unassign(courseId: string, id: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.session(tx, id, true);
      if (session.courseId !== courseId)
        throw new NotFoundException('Session not found');
      if (!['SCHEDULED', 'CHECK_IN_OPEN'].includes(session.status))
        throw new ConflictException('Registration is closed');
      const row = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!row || row.status === 'CANCELLED')
        throw new NotFoundException('Registration not found');
      if (row.checkedInAt || row.status !== 'REGISTERED')
        throw new ConflictException('Attendance history cannot be removed');
      await tx.offlineAttendance.update({
        where: { id: row.id },
        data: { status: 'CANCELLED' },
      });
      return { removed: true };
    });
  }
}
