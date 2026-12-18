import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttendanceAccessService,
  academic,
  publicSession,
} from '../attendance/attendance-access.service';
import {
  AttendanceRosterQuery,
  ManualAttendanceDto,
} from '../attendance/attendance.dto';
import { AttendanceSignaturesService } from '../attendance/attendance-signatures.service';
import {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} from '../admin/media/media-rollback.helper';
import { signAttendanceToken } from '../attendance/attendance-qr';
import { pagination } from '../admin/courses/course-builder.helpers';
import type { StorageFile } from '../media-storage/media-storage.service';
import { CourseCompletionService } from '../progress/course-completion.service';

@Injectable()
export class TeamAttendanceService {
  constructor(
    private readonly db: PrismaService,
    private readonly access: AttendanceAccessService,
    private readonly signatures: AttendanceSignaturesService,
    private readonly completion: CourseCompletionService,
  ) {}
  async list(actorId: string) {
    await this.access.member(this.db, actorId);
    const sessions = await this.db.offlineSession.findMany({
      where: {
        proctorUserId: actorId,
        course: { organizationId: academic, deliveryMode: 'OFFLINE' },
      },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            code: true,
            learnerDisplayOrder: true,
            createdAt: true,
            deliveryMode: true,
            organization: { select: { timezone: true } },
          },
        },
        proctor: { select: { id: true, username: true } },
        attendances: { select: { status: true } },
      },
      orderBy: { startsAt: 'desc' },
    });
    const now = new Date();
    return sessions.map((s) => {
      const rows = s.attendances.filter((a) => a.status !== 'CANCELLED');
      const checkedInCount = rows.filter(
          (a) => a.status === 'CHECKED_IN',
        ).length,
        checkedOutCount = rows.filter((a) => a.status === 'CHECKED_OUT').length;
      const { attendances, ...session } = publicSession(s);
      return {
        ...session,
        course: {
          ...session.course,
          timezone: s.course.organization.timezone,
          organization: undefined,
        },
        serverNow: now,
        registeredCount: rows.length,
        remainingSeats:
          s.capacity === null ? null : Math.max(0, s.capacity - rows.length),
        presentCount: checkedInCount + checkedOutCount,
        checkedInCount,
        checkedOutCount,
        absentCount: rows.filter((a) => a.status === 'ABSENT').length,
        canStartCheckIn:
          s.status === 'SCHEDULED' &&
          s.startsAt <= now &&
          s.endsAt >= now,
        expired: now > s.endsAt,
      };
    });
  }
  transition(
    actorId: string,
    id: string,
    action: 'start-checkin' | 'start-checkout' | 'close',
    courseId?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const s = await this.access.operator(
        tx,
        id,
        actorId,
        courseId,
        'update',
        true,
      );
      const now = new Date();
      if (action === 'start-checkin') {
        if (now < s.startsAt || now > s.endsAt)
          throw new BadRequestException(
            'Can only start attendance within session hours',
          );
        if (s.status !== 'SCHEDULED')
          throw new ConflictException('Session is not scheduled');
        return publicSession(
          await tx.offlineSession.update({
            where: { id },
            data: { status: 'CHECK_IN_OPEN', checkInOpenedAt: now },
          }),
        );
      }
      if (action === 'start-checkout') {
        if (!s.requireCheckOut || s.status !== 'CHECK_IN_OPEN')
          throw new ConflictException('Check-out cannot be opened');
        return publicSession(
          await tx.offlineSession.update({
            where: { id },
            data: { status: 'CHECK_OUT_OPEN', checkOutOpenedAt: now },
          }),
        );
      }
      if (
        s.status !== 'CHECK_OUT_OPEN' &&
        !(s.status === 'CHECK_IN_OPEN' && !s.requireCheckOut)
      )
        throw new ConflictException(
          'Session cannot be closed in its current state',
        );
      await tx.offlineAttendance.updateMany({
        where: { sessionId: id, status: 'REGISTERED' },
        data: { status: 'ABSENT' },
      });
      return publicSession(
        await tx.offlineSession.update({
          where: { id },
          data: { status: 'CLOSED', closedAt: now },
        }),
      );
    });
  }
  async qr(actorId: string, id: string, courseId?: string) {
    const s = await this.access.operator(
      this.db,
      id,
      actorId,
      courseId,
      'update',
    );
    const now = Date.now();
    if (
      !['CHECK_IN_OPEN', 'CHECK_OUT_OPEN'].includes(s.status) ||
      now < +s.startsAt ||
      now > +s.endsAt
    )
      throw new BadRequestException('Attendance is not open');
    const phase = s.status === 'CHECK_IN_OPEN' ? 'IN' : 'OUT';
    const bucket = Math.floor(now / 60000);
    const token = signAttendanceToken(id, phase, s.qrSecret, bucket);
    const origin = (
      process.env.FRONTEND_URL || 'http://localhost:3000'
    ).replace(/\/$/, '');
    return {
      token,
      phase,
      serverNow: new Date(now),
      expiresAt: new Date((bucket + 2) * 60000),
      refreshAfterSeconds: 45,
      scanUrl: `${origin}/attendance/scan?token=${encodeURIComponent(token)}`,
    };
  }
  async sign(
    actorId: string,
    id: string,
    file?: StorageFile,
    courseId?: string,
  ) {
    this.signatures.validate(file);
    let uploaded:
      Awaited<ReturnType<AttendanceSignaturesService['upload']>> | undefined;
    let previous: { storageDriver: string; storageKey: string } | undefined;
    let callbackCompleted = false;
    try {
      await this.db.$transaction(
        async (tx) => {
          const s = await this.access.proctor(tx, id, actorId, true);
          if (courseId && s.courseId !== courseId)
            throw new NotFoundException('Session not found');
          if (['CLOSED', 'CANCELLED'].includes(s.status))
            throw new ConflictException('Session is closed');
          uploaded = await this.signatures.upload(file, id);
          await tx.offlineSession.update({
            where: { id },
            data: {
              proctorSignatureDriver: uploaded.storageDriver,
              proctorSignatureKey: uploaded.storageKey,
              proctorSignedAt: new Date(),
            },
          });
          if (s.proctorSignatureKey && s.proctorSignatureDriver)
            previous = {
              storageKey: s.proctorSignatureKey,
              storageDriver: s.proctorSignatureDriver,
            };
          callbackCompleted = true;
        },
        { timeout: 30000 },
      );
    } catch (error) {
      if (uploaded) {
        await safeRollbackStoredFile(
          this.db,
          { remove: (f) => this.signatures.remove(f) },
          uploaded,
          { outcome: classifyTransactionFailure(error, callbackCompleted) },
        );
      }
      throw error;
    }
    if (previous) {
      await safeRollbackStoredFile(
        this.db,
        { remove: (f) => this.signatures.remove(f) },
        previous,
        { outcome: 'CONFIRMED_ROLLBACK' },
      );
    }
    return { signed: true };
  }
  async signature(actorId: string, id: string, courseId?: string) {
    const s = await this.access.operator(this.db, id, actorId, courseId);
    return this.signatures.stream(
      s.proctorSignatureDriver,
      s.proctorSignatureKey,
    );
  }
  async roster(
    actorId: string,
    id: string,
    q: AttendanceRosterQuery,
    courseId?: string,
    all = false,
  ) {
    const s = await this.access.operator(this.db, id, actorId, courseId);
    const rows = await this.db.offlineAttendance.findMany({
      where: { sessionId: id },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            orgUnit: { select: { nameI18n: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    const present = (status: string) =>
      ['CHECKED_IN', 'CHECKED_OUT'].includes(status);
    const activeRows = rows.filter((r) => r.status !== 'CANCELLED');
    const summary = {
      expected: activeRows.length,
      present: activeRows.filter((r) => present(r.status)).length,
      absent: activeRows.filter((r) => r.status === 'ABSENT').length,
      checkedOut: activeRows.filter((r) => r.status === 'CHECKED_OUT').length,
    };
    const search = q.search?.trim().toLowerCase();
    const visibleRows = rows.filter(
      (r) =>
        r.status !== 'CANCELLED' ||
        Boolean(r.checkedInAt || r.checkedOutAt || r.note),
    );
    const filtered = visibleRows.filter(
      (r) =>
        (!q.filter ||
          q.filter === 'ALL' ||
          (q.filter === 'PRESENT'
            ? present(r.status)
            : r.status === q.filter)) &&
        (!search ||
          [
            r.user.username,
            r.user.firstName,
            r.user.lastName,
            r.user.employeeCode,
            ...Object.values(
              (r.user.orgUnit?.nameI18n ?? {}) as Record<string, unknown>,
            ),
          ].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(search),
          )),
    );
    return {
      summary,
      sessionMeta: publicSession(s),
      items: (all
        ? filtered
        : filtered.slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
      ).map(({ learnerSignatureKey, learnerSignatureDriver, ...r }) => ({
        ...r,
        learnerSigned: Boolean(learnerSignatureKey),
      })),
      pagination: pagination(q.page, q.pageSize, filtered.length),
    };
  }
  sheet(actorId: string, id: string, courseId: string) {
    return this.roster(
      actorId,
      id,
      { page: 1, pageSize: 100, filter: 'ALL' },
      courseId,
      true,
    );
  }
  async learnerSignature(
    actorId: string,
    id: string,
    userId: string,
    courseId: string,
  ) {
    await this.access.operator(this.db, id, actorId, courseId);
    const row = await this.db.offlineAttendance.findUnique({
      where: { sessionId_userId: { sessionId: id, userId } },
    });
    if (!row || row.status === 'CANCELLED')
      throw new NotFoundException('Attendance not found');
    return this.signatures.stream(
      row.learnerSignatureDriver,
      row.learnerSignatureKey,
    );
  }
  async manual(
    actorId: string,
    id: string,
    userId: string,
    dto: ManualAttendanceDto,
    courseId?: string,
  ) {
    const preSession = await this.access.operator(
      this.db,
      id,
      actorId,
      courseId,
      'update',
      false,
    );
    const preparedAssets =
      dto.status === 'CHECKED_IN' || dto.status === 'CHECKED_OUT'
        ? await this.completion.prepareCertificateAssets(preSession.courseId)
        : undefined;
    return this.db.$transaction(async (tx) => {
      const [lockedEnrollment] = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Enrollment"
        WHERE "userId" = ${userId} AND "courseId" = ${preSession.courseId} AND "status" = 'ACTIVE'
        FOR UPDATE
      `;
      const s = await this.access.operator(
        tx,
        id,
        actorId,
        courseId,
        'update',
        true,
      );
      const now = new Date();
      if (
        !['CHECK_IN_OPEN', 'CHECK_OUT_OPEN'].includes(s.status) ||
        now < s.startsAt ||
        now > s.endsAt
      )
        throw new ConflictException('Attendance is not open');
      await this.access.learner(tx, userId, s.courseId);
      const record = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!record || record.status === 'CANCELLED')
        throw new NotFoundException('Registration not found');
      if (dto.status === 'CHECKED_IN' && s.status !== 'CHECK_IN_OPEN')
        throw new ConflictException('Check-in is closed');
      if (dto.status === 'CHECKED_IN' && record.status !== 'REGISTERED')
        throw new ConflictException('Check-in is already recorded');
      if (
        dto.status === 'CHECKED_OUT' &&
        (!s.requireCheckOut ||
          s.status !== 'CHECK_OUT_OPEN' ||
          record.status !== 'CHECKED_IN' ||
          !record.checkedInAt)
      )
        throw new ConflictException('Check-in is required before check-out');
      if (dto.status === 'ABSENT' && record.status !== 'REGISTERED')
        throw new ConflictException('Recorded attendance must be cancelled with a reason');
      const updated = await tx.offlineAttendance.update({
        where: { id: record.id },
        data: {
          status: dto.status,
          note: dto.note,
          updatedById: actorId,
          ...(dto.status === 'CHECKED_IN'
            ? {
                checkedInAt: record.checkedInAt ?? now,
                checkInMethod: 'MANUAL',
              }
            : dto.status === 'CHECKED_OUT'
              ? {
                  checkedOutAt: record.checkedOutAt ?? now,
                  checkOutMethod: 'MANUAL',
                }
              : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ATTENDANCE_MANUAL',
          resourceType: 'OfflineAttendance',
          resourceId: record.id,
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          metadataJson: {
            previousStatus: record.status,
            status: dto.status,
            note: dto.note,
          },
        },
      });
      if (
        (dto.status === 'CHECKED_IN' || dto.status === 'CHECKED_OUT') &&
        lockedEnrollment
      ) {
        await this.completion.reconcileEnrollment(
          tx,
          lockedEnrollment.id,
          preparedAssets,
        );
      }
      return { id: updated.id, status: updated.status };
    });
  }
  cancel(
    actorId: string,
    id: string,
    userId: string,
    note: string,
    courseId?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const session = await this.access.operator(
        tx,
        id,
        actorId,
        courseId,
        'update',
        true,
      );
      if (session.status === 'CANCELLED')
        throw new ConflictException('Session is cancelled');
      const record = await tx.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId } },
      });
      if (!record || !['CHECKED_IN', 'CHECKED_OUT'].includes(record.status))
        throw new ConflictException('No recorded attendance to cancel');
      const updated = await tx.offlineAttendance.update({
        where: { id: record.id },
        data: { status: 'CANCELLED', note, updatedById: actorId },
      });
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ATTENDANCE_CANCELLED',
          resourceType: 'OfflineAttendance',
          resourceId: record.id,
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          metadataJson: {
            sessionId: id,
            userId,
            previousStatus: record.status,
            status: 'CANCELLED',
            note,
          },
        },
      });
      return { id: updated.id, status: updated.status };
    });
  }
}
