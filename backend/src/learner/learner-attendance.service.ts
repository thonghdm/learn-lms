import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  AttendanceAccessService,
  publicSession,
} from '../attendance/attendance-access.service';
import { AttendanceSignaturesService } from '../attendance/attendance-signatures.service';
import {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} from '../admin/media/media-rollback.helper';
import {
  parseAttendanceToken,
  verifyAttendanceToken,
} from '../attendance/attendance-qr';
import type { StorageFile } from '../media-storage/media-storage.service';
import { AuditService } from '../audit/audit.service';
import { AuditScope, AuditStatus } from '@prisma/client';
import { CourseCompletionService } from '../progress/course-completion.service';

@Injectable()
export class LearnerAttendanceService {
  private readonly logger = new Logger(LearnerAttendanceService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly access: AttendanceAccessService,
    private readonly signatures: AttendanceSignaturesService,
    private readonly audit: AuditService,
    private readonly completion: CourseCompletionService,
  ) {}
  private async resolveIn(
    db: Prisma.TransactionClient,
    userId: string,
    token: string,
    lock = false,
  ) {
    const parsed = parseAttendanceToken(token);
    const session = await this.access
      .session(db, parsed.id, lock)
      .catch((error) => {
        if (error instanceof NotFoundException)
          throw new BadRequestException('Invalid attendance token');
        throw error;
      });
    const { phase } = verifyAttendanceToken(token, session.qrSecret);
    if (
      new Date() < session.startsAt ||
      new Date() > session.endsAt ||
      session.status !== (phase === 'IN' ? 'CHECK_IN_OPEN' : 'CHECK_OUT_OPEN')
    )
      throw new BadRequestException('Attendance token phase is not open');
    await this.access.learner(db, userId, session.courseId, {
      requirePublished: true,
    });
    const record = await db.offlineAttendance.findUnique({
      where: { sessionId_userId: { sessionId: session.id, userId } },
    });
    if (!record || record.status === 'CANCELLED')
      throw new NotFoundException('You have not registered for this session');
    return { session, record, phase };
  }
  async resolve(
    userId: string,
    token: string,
    request: { ipAddress: string | null; userAgent?: string | string[]; path?: string },
  ) {
    let sessionId: string | undefined;
    let phase: string | undefined;
    try {
      const parsed = parseAttendanceToken(token);
      sessionId = parsed.id;
      phase = parsed.phase;
      const { session, record } = await this.resolveIn(
        this.db,
        userId,
        token,
      );
      await this.audit.record({
        actorId: userId,
        action: 'ATTENDANCE_QR_SCAN',
        resourceType: 'OfflineSession',
        resourceId: session.id,
        ipAddress: request.ipAddress,
        httpMethod: 'GET',
        path: request.path,
        auditScope: AuditScope.ACADEMIC,
        organizationId: 'default-academic',
        metadataJson: { phase, userAgent: request.userAgent ?? null },
      });
      return {
        session: publicSession(session),
        phase,
        requireLearnerSignature:
          session.requireLearnerSignature &&
          !record.learnerSignatureKey &&
          phase === 'IN',
        status: record.status,
      };
    } catch (error) {
      await this.audit.record({
        actorId: userId,
        action: 'ATTENDANCE_QR_SCAN',
        resourceType: 'OfflineSession',
        resourceId: sessionId,
        ipAddress: request.ipAddress,
        httpMethod: 'GET',
        path: request.path,
        status: AuditStatus.FAILED,
        auditScope: AuditScope.ACADEMIC,
        organizationId: 'default-academic',
        errorMessage: error instanceof Error ? error.message : 'Scan failed',
        metadataJson: { phase: phase ?? null, userAgent: request.userAgent ?? null },
      });
      throw error;
    }
  }
  async submit(userId: string, token: string, file?: StorageFile) {
    if (file) this.signatures.validate(file);
    let uploaded:
      Awaited<ReturnType<AttendanceSignaturesService['upload']>> | undefined;
    let callbackCompleted = false;
    let courseId: string | undefined;
    let result: { status: string; alreadyRecorded: boolean };
    try {
      result = await this.db.$transaction(
        async (tx) => {
          const { session, record, phase } = await this.resolveIn(
            tx,
            userId,
            token,
            true,
          );
          courseId = session.courseId;
          if (
            (phase === 'IN' &&
              ['CHECKED_IN', 'CHECKED_OUT'].includes(record.status)) ||
            (phase === 'OUT' && record.status === 'CHECKED_OUT')
          ) {
            callbackCompleted = true;
            return { status: record.status, alreadyRecorded: true };
          }
          if (phase === 'IN' && record.status !== 'REGISTERED')
            throw new ConflictException(
              'Registration is not available for check-in',
            );
          if (phase === 'OUT' && record.status !== 'CHECKED_IN')
            throw new ConflictException(
              'Check-in is required before check-out',
            );
          if (
            phase === 'IN' &&
            session.requireLearnerSignature &&
            !record.learnerSignatureKey
          )
            uploaded = await this.signatures.upload(file, session.id);
          const now = new Date();
          const updated = await tx.offlineAttendance.update({
            where: { id: record.id },
            data: {
              status: phase === 'IN' ? 'CHECKED_IN' : 'CHECKED_OUT',
              ...(phase === 'IN'
                ? { checkedInAt: now, checkInMethod: 'QR' }
                : { checkedOutAt: now, checkOutMethod: 'QR' }),
              ...(uploaded
                ? {
                    learnerSignatureDriver: uploaded.storageDriver,
                    learnerSignatureKey: uploaded.storageKey,
                    learnerSignedAt: now,
                  }
                : {}),
            },
          });
          callbackCompleted = true;
          return { status: updated.status, alreadyRecorded: false };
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
    if (courseId) {
      try {
        const preparedAssets =
          await this.completion.prepareCertificateAssets(courseId);
        await this.db.$transaction((tx) =>
          this.completion.reconcileEnrollmentByUserCourse(
            tx,
            userId,
            courseId!,
            preparedAssets,
          ),
        );
      } catch (error) {
        this.logger.warn(
          `Deferred completion reconciliation after attendance commit for user=${userId} course=${courseId}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return result;
  }
}
