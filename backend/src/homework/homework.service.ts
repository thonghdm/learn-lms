import { createHash, randomUUID } from 'node:crypto';
import {
  claimIdempotencyInTx,
  hashIdempotencyPayload,
  lookupIdempotencyHit,
  storeIdempotencyInTx,
  type IdempotencyTarget,
} from '../common/idempotency';
import { submissionPolicy } from './submission-policy';
import { lockLearningEnrollment } from '../enrollments/active-enrollment';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuditScope, HomeworkAssignmentStatus, Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { Db, RbacService } from '../rbac/rbac.service';
import { MediaFilesService } from '../admin/media/media-files.service';
import { finalizeTemporaryMediaAssets } from '../admin/media/media-finalization.helper';
import type { StorageFile } from '../media-storage/media-storage.service';
import {
  HomeworkAccessService,
  resolveManagedOrgUnitIds,
} from './homework-access.service';
import {
  CreateHomeworkAttachmentDto,
  CreateHomeworkAssignmentDto,
  HomeworkDto,
  SubmitHomeworkDto,
  HomeworkSubmissionsQueryDto,
  DeleteHomeworkAttachmentDto,
  DeleteHomeworkSubmissionDto,
  ExtendHomeworkDeadlineDto,
  GrantHomeworkAttemptsDto,
  ReviewHomeworkDto,
  ReopenHomeworkDto,
  UpdateHomeworkAssignmentDto,
} from './homework.dto';
import { createLegacyDefaultHomeworkAssignment } from './homework-default';
import {
  academic,
  academicCourse,
  json,
  requireCourseSession,
} from '../admin/courses/course-builder.helpers';
import {
  assertCourseStructureEditable,
  lockAcademicCourse,
} from '../courses/academic-course-lifecycle';
import { validateHomeworkFile } from './homework-file-policy';
import { NotificationsService } from '../organizations/notifications.service';
import { hasPermission } from '../rbac/rbac.service';
import { csvCell } from '../organizations/training-policy';
import { createReadStream } from 'node:fs';
import type { HomeworkZipFile } from './homework-zip';
import { safeFilename } from '../admin/media/media-file-policy';
import { CourseCompletionService } from '../progress/course-completion.service';
import {
  assertCoursePrerequisitesMet,
  getCourseLessonLockChecker,
  assertPreCourseAssessmentsMet,
} from '../progress/course-gate.util';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';
const ACTIVE_PURGE_STATUSES = ['PENDING', 'PROCESSING', 'FAILED'] as const;

type StoredHomeworkZipFile = HomeworkZipFile & {
  id: string;
  storageDriver: string;
  storageKey: string;
};

function dateValue(value: string | null | undefined) {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(value);
}

function hideAssignmentContent(
  assignment: { lesson: { order: number } | null; availableFrom: Date | null },
  submitted: boolean,
  locked: (order: number) => boolean,
) {
  return (
    locked(assignment.lesson?.order ?? -Infinity) ||
    (!submitted &&
      assignment.availableFrom !== null &&
      assignment.availableFrom.getTime() > Date.now())
  );
}

function sameDate(left: Date | null, right: Date | null) {
  return left?.getTime() === right?.getTime();
}

@Injectable()
export class HomeworkService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly access: HomeworkAccessService,
    private readonly audit: AuditService,
    private readonly media: MediaFilesService,
    private readonly notifications: NotificationsService,
    private readonly completion: CourseCompletionService,
  ) {}

  private stringIds(value: Prisma.JsonValue): string[] {
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  }

  private async assignmentAccess(
    courseId: string,
    actorId: string,
    action: 'view' | 'review' | 'delete',
    db: Db = this.db,
    requireLearnerScope = true,
  ) {
    const course = await academicCourse(db, courseId);
    const actor = await this.rbac.user(actorId, db);
    const membership = await db.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId: actorId,
        },
      },
      select: { active: true },
    });
    if (!actor.active || !membership?.active)
      throw new ForbiddenException('Active academic membership required');
    const assignments = await db.homeworkAssignment.findMany({
      where: { courseId },
      select: {
        id: true,
        assignmentKey: true,
        graderIds: true,
      },
    });
    const globalAccess = hasPermission(actor, 'course_homework', action);
    const assigned = (assignment: (typeof assignments)[number]) =>
      this.stringIds(assignment.assignmentKey === 'legacy-default'
        ? course.homeworkGraderIds : assignment.graderIds).includes(actorId);
    const allowed = globalAccess
      ? assignments
      : action === 'delete'
        ? []
        : assignments.filter(assigned);
    if (!globalAccess && allowed.length === 0)
      throw new ForbiddenException('Homework assignment access required');
    const visibleOrgUnitIds = await this.access.visibleOrgUnitIds(
      actorId,
      db,
      actor,
    );
    if (requireLearnerScope && visibleOrgUnitIds?.length === 0)
      throw new ForbiddenException('Managed unit required');
    return {
      course,
      reviewable: new Set(assignments
        .filter(item => hasPermission(actor, 'course_homework', 'review') || assigned(item))
        .map(item => item.id)),
      assignmentIds: allowed.map(({ id }) => id),
      visibleOrgUnitIds,
    };
  }

  private async isSubmissionPurgePending(
    submissionId: string,
    db: Db = this.db,
  ) {
    return this.isPurgePending('HomeworkSubmission', submissionId, db);
  }

  private async isAttachmentPurgePending(attachmentId: string) {
    return this.isPurgePending('HomeworkAssignmentAttachment', attachmentId);
  }

  private async isPurgePending(
    ownerType: string,
    ownerId: string,
    db: Db = this.db,
  ) {
    return !!(await db.homeworkFileDeletion.findFirst({
      where: {
        ownerType,
        ownerId,
        status: { in: [...ACTIVE_PURGE_STATUSES] },
      },
      select: { id: true },
    }));
  }

  private async learnerCourse(
    courseId: string,
    userId: string,
    db: Db = this.db,
  ) {
    const course = await db.course.findFirst({
      where: {
        id: courseId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        status: 'PUBLISHED',
      },
    });
    if (!course) throw new NotFoundException('Course not found');
    const [membership, enrollment] = await Promise.all([
      db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            userId,
          },
        },
        select: { active: true },
      }),
      db.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: { status: true },
      }),
    ]);
    if (!membership?.active || enrollment?.status !== 'ACTIVE')
      throw new NotFoundException('Course not found');
    return course;
  }

  private async assertCanSubmit(
    courseId: string,
    assignmentId: string,
    userId: string,
    db: Db = this.db,
  ) {
    const course = await this.learnerCourse(courseId, userId, db);
    if (!course.homeworkEnabled)
      throw new ConflictException('Homework submissions are paused');
    const assignment = await db.homeworkAssignment.findFirst({
      where: {
        id: assignmentId,
        courseId,
        status: HomeworkAssignmentStatus.PUBLISHED,
      },
      include: { lesson: { select: { order: true } } },
    });
    if (!assignment)
      throw new NotFoundException('Homework assignment not found');
    if (assignment.lesson) {
      await assertCoursePrerequisitesMet(
        db,
        userId,
        courseId,
        assignment.lesson.order,
      );
    } else {
      await assertPreCourseAssessmentsMet(db, userId, courseId);
    }
    const submission = await db.homeworkSubmission.findUnique({
      where: { assignmentId_userId: { assignmentId, userId } },
      include: { attempts: { orderBy: { attemptNumber: 'desc' }, take: 1 } },
    });
    if (submission && (await this.isSubmissionPurgePending(submission.id, db)))
      throw new ConflictException('Submission file deletion is pending');
    const { scheduled, reason } = submissionPolicy(assignment, submission, new Date());
    if (scheduled) throw new ForbiddenException(reason!);
    if (reason) throw new ConflictException(reason);
    return { course, assignment, current: submission };
  }

  async learnerAssignments(courseId: string, userId: string) {
    const course = await this.learnerCourse(courseId, userId);
    const activePurgeOwners = await this.db.homeworkFileDeletion.findMany({
      where: {
        ownerType: 'HomeworkSubmission',
        status: { in: [...ACTIVE_PURGE_STATUSES] },
      },
      select: { ownerId: true },
    });
    const purgingSubmissions = activePurgeOwners.length
      ? await this.db.homeworkSubmission.findMany({
          where: {
            id: { in: activePurgeOwners.map(({ ownerId }) => ownerId) },
            userId,
            assignment: { courseId },
          },
          select: { id: true, assignmentId: true },
        })
      : [];
    const purgingIds = purgingSubmissions.map(({ id }) => id);
    const purgingAttachmentIds = (
      await this.db.homeworkFileDeletion.findMany({
        where: {
          ownerType: 'HomeworkAssignmentAttachment',
          status: { in: [...ACTIVE_PURGE_STATUSES] },
        },
        select: { ownerId: true },
      })
    ).map(({ ownerId }) => ownerId);
    const existing = await this.db.homeworkSubmission.findMany({
      where: {
        userId,
        assignment: { courseId },
        id: { notIn: purgingIds },
      },
      select: { assignmentId: true },
    });
    const assignments = await this.db.homeworkAssignment.findMany({
      where: {
        courseId,
        OR: [
          ...(course.homeworkEnabled
            ? [{ status: HomeworkAssignmentStatus.PUBLISHED }]
            : []),
          { id: { in: existing.map(({ assignmentId }) => assignmentId) } },
        ],
      },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: {
        lesson: { select: { id: true, title: true, order: true } },
        session: { select: { id: true, title: true } },
        attachments: {
          where: { id: { notIn: purgingAttachmentIds } },
          select: {
            id: true,
            displayName: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        submissions: {
          where: { userId, id: { notIn: purgingIds } },
          select: {
            id: true,
            currentStatus: true,
            currentAttemptNumber: true,
            revision: true,
            attempts: {
              select: {
                id: true,
                attemptNumber: true,
                status: true,
                originalName: true,
                mimeType: true,
                size: true,
                learnerNote: true,
                submittedAt: true,
                resubmitDueAt: true,
                reviewedAt: true,
                reviewNote: true,
              },
              orderBy: { attemptNumber: 'asc' },
            },
          },
        },
      },
    });
    const locked = await getCourseLessonLockChecker(this.db, userId, courseId);
    return {
      homeworkEnabled: course.homeworkEnabled,
      items: assignments.map(({ submissions, ...assignment }) => {
        const submission = submissions[0] ?? null;
        const hidden =
          assignment.status !== 'PUBLISHED' ||
          hideAssignmentContent(assignment, Boolean(submission), locked);
        return {
          ...assignment,
          locked: locked(assignment.lesson?.order ?? -Infinity) ||
            purgingSubmissions.some(item => item.assignmentId === assignment.id),
          prompt: hidden ? '' : assignment.prompt,
          attachments: hidden ? [] : assignment.attachments,
          submission,
        };
      }),
    };
  }

  private isAmbiguousTransactionOutcome(error: unknown, commitPending: boolean) {
    if (commitPending) return true;
    if (
      error instanceof Prisma.PrismaClientInitializationError ||
      error instanceof Prisma.PrismaClientRustPanicError
    ) {
      return true;
    }
    const code = (error as { code?: unknown })?.code;
    if (
      typeof code === 'string' &&
      ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', '57P01', '08006', '08003', '08000'].includes(
        code,
      )
    ) {
      return true;
    }
    return false;
  }

  private async removeUnreferenced(stored: {
    storageKey: string;
    storageDriver: string;
  }) {
    const where = {
      storageKey: stored.storageKey,
      storageDriver: stored.storageDriver,
    };
    const [
      attempts,
      attachments,
      assets,
      proctorSessions,
      learnerAttendances,
      externalCertificates,
    ] = await Promise.all([
      this.db.homeworkSubmissionAttempt.count({ where }),
      this.db.homeworkAssignmentAttachment.count({ where }),
      this.db.mediaAsset.count({ where }),
      this.db.offlineSession?.count
        ? this.db.offlineSession.count({
            where: {
              proctorSignatureKey: stored.storageKey,
              proctorSignatureDriver: stored.storageDriver,
            },
          })
        : Promise.resolve(0),
      this.db.offlineAttendance?.count
        ? this.db.offlineAttendance.count({
            where: {
              learnerSignatureKey: stored.storageKey,
              learnerSignatureDriver: stored.storageDriver,
            },
          })
        : Promise.resolve(0),
      stored.storageDriver === 'local' && this.db.certificate?.count
        ? this.db.certificate.count({
            where: { fileStorageKey: stored.storageKey },
          })
        : Promise.resolve(0),
    ]);
    if (
      !attempts &&
      !attachments &&
      !assets &&
      !proctorSessions &&
      !learnerAttendances &&
      !externalCertificates
    ) {
      await this.media.remove(stored);
    }
  }

  private async activeSession(db: Db, userId: string, id: string) {
    const session = await db.authSession.findFirst({
      where: {
        id,
        userId,
        expiresAt: { gt: new Date() },
        revokedAt: null,
        user: { active: true },
      },
      select: { user: { select: { orgUnitId: true } } },
    });
    if (!session) throw new ForbiddenException('Session invalid or expired');
    return session.user;
  }

  async submit(
    courseId: string,
    assignmentId: string,
    userId: string,
    inputFile: StorageFile,
    dto: SubmitHomeworkDto,
    sessionId: string,
    idempotencyKey?: string,
  ) {
    const file = validateHomeworkFile(inputFile);
    const idempotencyTarget: IdempotencyTarget | null = idempotencyKey
      ? {
          scope: 'HOMEWORK_SUBMIT',
          actorId: userId,
          resourceId: assignmentId,
          idempotencyKey,
          payloadHash: hashIdempotencyPayload({
            courseId,
            assignmentId,
            learnerNote: dto.learnerNote?.trim() || null,
            fileName: file.originalname,
            fileMime: file.mimetype,
            fileSize: file.buffer.length,
            fileSha256: createHash('sha256').update(file.buffer).digest('hex'),
          }),
        }
      : null;
    if (idempotencyTarget) {
      const preHit = await lookupIdempotencyHit(this.db, idempotencyTarget);
      if (preHit.hit) return preHit.response;
    }
    const initial = await this.assertCanSubmit(courseId, assignmentId, userId);
    const targetSubmissionId = initial.current?.id ?? randomUUID();
    const stored = await this.media.upload(file, {
      purpose: 'HOMEWORK_SUBMISSION',
      workspaceId: academic,
      assignmentId,
      submissionId: targetSubmissionId,
    });
    let commitPending = false;
    try {
      const outcome = await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "HomeworkAssignment" WHERE "id" = ${assignmentId} AND "courseId" = ${courseId} FOR UPDATE`;
          await lockLearningEnrollment(tx, userId, courseId);
          const learner = await this.activeSession(tx, userId, sessionId);
          if (idempotencyTarget) {
            const txHit = await claimIdempotencyInTx(tx, idempotencyTarget);
            if (txHit.hit) {
              return { __idempotentReplay: txHit.response };
            }
          }
          const { course, assignment, current } = await this.assertCanSubmit(
            courseId,
            assignmentId,
            userId,
            tx,
          );
          if (
            initial.current?.id !== current?.id ||
            initial.current?.revision !== current?.revision
          )
            throw new ConflictException('Submission changed; reload and retry');
          const now = new Date();

          let attemptNumber = 1;
          let submissionId: string;
          let revision = 1;
          if (!current) {
            const submission = await tx.homeworkSubmission.create({
              data: {
                id: targetSubmissionId,
                assignmentId,
                userId,
                currentStatus: 'SUBMITTED',
                currentAttemptNumber: attemptNumber,
                revision,
              },
            });
            submissionId = submission.id;
          } else {
            const previousAttempt = current.attempts[0];
            if (
              !previousAttempt ||
              previousAttempt.attemptNumber !== current.currentAttemptNumber ||
              previousAttempt.status !== current.currentStatus
            )
              throw new ConflictException(
                'Submission changed; reload and retry',
              );
            attemptNumber = current.currentAttemptNumber + 1;
            if (current.currentStatus === 'SUBMITTED' && previousAttempt) {
              await tx.homeworkSubmissionAttempt.update({
                where: { id: previousAttempt.id },
                data: { status: 'SUPERSEDED' },
              });
            }
            const changed = await tx.homeworkSubmission.updateMany({
              where: { id: current.id, revision: current.revision },
              data: {
                currentStatus: 'SUBMITTED',
                currentAttemptNumber: attemptNumber,
                revision: { increment: 1 },
              },
            });
            if (changed.count !== 1)
              throw new ConflictException(
                'Submission changed; reload and retry',
              );
            submissionId = current.id;
            revision = current.revision + 1;
          }

          const attempt = await tx.homeworkSubmissionAttempt.create({
            data: {
              submissionId,
              attemptNumber,
              status: 'SUBMITTED',
              storageDriver: stored.storageDriver,
              storageKey: stored.storageKey,
              originalName: file.originalname,
              mimeType: file.mimetype,
              size: file.buffer.length,
              learnerNote: dto.learnerNote?.trim() || null,
            },
            select: { id: true },
          });
          await this.audit.recordInTransaction(tx, {
            actorId: userId,
            action: 'HOMEWORK.SUBMISSION_SUBMITTED',
            resourceType: 'HomeworkSubmission',
            resourceId: submissionId,
            resourceName: assignment.title,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: json({
              assignmentId,
              attemptId: attempt.id,
              attemptNumber,
              orgUnitId: learner.orgUnitId,
            }),
          });
          await this.notifyAssignedGraders(
            tx,
            assignment,
            course.homeworkGraderIds,
            attempt.id,
            courseId,
            learner.orgUnitId,
          );
          const result = {
            submissionId,
            assignmentId,
            currentStatus: 'SUBMITTED',
            currentAttemptNumber: attemptNumber,
            revision,
            submittedAt: now,
          };
          if (idempotencyTarget) {
            await storeIdempotencyInTx(tx, {
              ...idempotencyTarget,
              statusCode: 201,
              responseJson: json(result),
            });
          }
          commitPending = true;
          return result;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
      if (
        outcome &&
        typeof outcome === 'object' &&
        '__idempotentReplay' in outcome
      ) {
        await this.removeUnreferenced(stored).catch(() => undefined);
        return outcome.__idempotentReplay;
      }
      return outcome;
    } catch (error) {
      try {
        if (!this.isAmbiguousTransactionOutcome(error, commitPending)) {
          await this.removeUnreferenced(stored);
        }
      } catch {
        throw new ServiceUnavailableException(
          'Submission failed and its uploaded file could not be removed',
        );
      }
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      )
        throw new ConflictException('Submission changed; reload and retry');
      throw error;
    }
  }

  async learnerAttemptFile(
    courseId: string,
    attemptId: string,
    userId: string,
  ) {
    await this.learnerCourse(courseId, userId);
    const attempt = await this.db.homeworkSubmissionAttempt.findFirst({
      where: {
        id: attemptId,
        submission: {
          userId,
          assignment: {
            courseId,
            course: { organizationId: ACADEMIC_ORGANIZATION_ID },
          },
        },
      },
      select: {
        storageDriver: true,
        storageKey: true,
        originalName: true,
        mimeType: true,
        submission: {
          select: {
            id: true,
            assignmentId: true,
            user: { select: { orgUnitId: true } },
          },
        },
      },
    });
    if (
      !attempt ||
      (await this.isSubmissionPurgePending(attempt.submission.id))
    )
      throw new NotFoundException('Homework file not found');
    await this.audit.record({
      actorId: userId,
      action: 'HOMEWORK.FILE_ACCESSED',
      resourceType: 'HomeworkSubmissionAttempt',
      resourceId: attemptId,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({
        courseId,
        assignmentId: attempt.submission.assignmentId,
        orgUnitId: attempt.submission.user.orgUnitId,
      }),
    });
    return attempt;
  }

  async learnerSubmissionFile(
    courseId: string,
    submissionId: string,
    userId: string,
  ) {
    await this.learnerCourse(courseId, userId);
    const submission = await this.db.homeworkSubmission.findFirst({
      where: {
        id: submissionId,
        userId,
        assignment: {
          courseId,
          course: { organizationId: ACADEMIC_ORGANIZATION_ID },
        },
      },
      select: { id: true, currentAttemptNumber: true },
    });
    if (!submission || (await this.isSubmissionPurgePending(submission.id)))
      throw new NotFoundException('Homework file not found');
    return this.learnerAttemptFile(
      courseId,
      await this.db.homeworkSubmissionAttempt
        .findFirstOrThrow({
          where: {
            submissionId,
            attemptNumber: submission.currentAttemptNumber,
          },
          select: { id: true },
        })
        .then(({ id }) => id),
      userId,
    );
  }

  async adminSubmissionFile(
    courseId: string,
    submissionId: string,
    actorId: string,
    attemptId?: string,
  ) {
    const scope = await this.assignmentAccess(courseId, actorId, 'view');
    const submission = await this.db.homeworkSubmission.findFirst({
      where: {
        id: submissionId,
        assignmentId: { in: scope.assignmentIds },
        assignment: { courseId },
      },
      select: {
        currentAttemptNumber: true,
        assignmentId: true,
        user: { select: { orgUnitId: true } },
      },
    });
    if (
      !submission ||
      (await this.isSubmissionPurgePending(submissionId)) ||
      (scope.visibleOrgUnitIds &&
        !scope.visibleOrgUnitIds.includes(submission.user.orgUnitId ?? ''))
    )
      throw new NotFoundException('Homework file not found');
    const attempt = await this.db.homeworkSubmissionAttempt.findFirst({
      where: {
        submissionId,
        attemptNumber: submission.currentAttemptNumber,
        id: attemptId,
      },
      select: {
        storageDriver: true,
        storageKey: true,
        originalName: true,
        mimeType: true,
      },
    });
    if (!attempt) throw new NotFoundException('Homework file not found');
    await this.audit.record({
      actorId,
      action: 'HOMEWORK.FILE_ACCESSED',
      resourceType: 'HomeworkSubmission',
      resourceId: submissionId,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({
        courseId,
        assignmentId: submission.assignmentId,
        orgUnitId: submission.user.orgUnitId,
      }),
    });
    return attempt;
  }

  async learnerAttachmentFile(
    courseId: string,
    attachmentId: string,
    userId: string,
  ) {
    await this.learnerCourse(courseId, userId);
    const attachment = await this.db.homeworkAssignmentAttachment.findFirst({
      where: {
        id: attachmentId,
        assignment: {
          courseId,
          status: HomeworkAssignmentStatus.PUBLISHED,
          course: { organizationId: ACADEMIC_ORGANIZATION_ID },
        },
      },
      select: {
        storageDriver: true,
        storageKey: true,
        originalName: true,
        mimeType: true,
        assignmentId: true,
        assignment: {
          select: {
            availableFrom: true,
            lesson: { select: { order: true } },
            submissions: { where: { userId }, select: { id: true }, take: 1 },
          },
        },
      },
    });
    if (
      !attachment ||
      hideAssignmentContent(
        attachment.assignment,
        Boolean(attachment.assignment.submissions.length),
        await getCourseLessonLockChecker(this.db, userId, courseId),
      ) ||
      (await this.isAttachmentPurgePending(attachmentId))
    )
      throw new NotFoundException('Homework file not found');
    await this.audit.record({
      actorId: userId,
      action: 'HOMEWORK.FILE_ACCESSED',
      resourceType: 'HomeworkAssignmentAttachment',
      resourceId: attachmentId,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({
        courseId,
        assignmentId: attachment.assignmentId,
      }),
    });
    return attachment;
  }

  async addAssignmentAttachment(
    courseId: string,
    assignmentId: string,
    actorId: string,
    inputFile: StorageFile,
    dto: CreateHomeworkAttachmentDto,
    sessionId: string,
  ) {
    const file = validateHomeworkFile(inputFile);
    await academicCourse(this.db, courseId);
    const assignment = await this.db.homeworkAssignment.findFirst({
      where: { id: assignmentId, courseId },
      select: { id: true, status: true, assignmentKey: true },
    });
    if (!assignment || assignment.status === HomeworkAssignmentStatus.ARCHIVED)
      throw new NotFoundException('Homework assignment not found');
    const stored = await this.media.upload(file, {
      purpose: 'HOMEWORK_ATTACHMENT',
      workspaceId: academic,
      assignmentId,
    });
    let commitPending = false;
    try {
      return await this.db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT "id" FROM "HomeworkAssignment" WHERE "id" = ${assignmentId} AND "courseId" = ${courseId} FOR UPDATE`;
          await this.activeSession(tx, actorId, sessionId);
          const author = await this.rbac.user(actorId, tx);
          if (
            !hasPermission(author, 'course_homework', 'update') ||
            !(await tx.membership.count({
              where: {
                userId: actorId,
                organizationId: academic,
                active: true,
              },
            }))
          )
            throw new ForbiddenException('Homework update permission required');
          if (
            !(await tx.homeworkAssignment.count({
              where: {
                id: assignmentId,
                courseId,
                status: { not: 'ARCHIVED' },
                course: { organizationId: academic },
              },
            }))
          )
            throw new NotFoundException('Homework assignment not found');
          const submissionCount = await tx.homeworkSubmission.count({
            where: { assignmentId },
          });
          if (submissionCount > 0)
            throw new ConflictException(
              'Assignment attachments are locked after the first submission',
            );
          const created = await tx.homeworkAssignmentAttachment.create({
            data: {
              assignmentId,
              displayName: dto.displayName?.trim() || file.originalname,
              originalName: file.originalname,
              mimeType: file.mimetype,
              size: file.buffer.length,
              storageDriver: stored.storageDriver,
              storageKey: stored.storageKey,
              uploaderId: actorId,
            },
            select: {
              id: true,
              assignmentId: true,
              displayName: true,
              originalName: true,
              mimeType: true,
              size: true,
              createdAt: true,
            },
          });
          await this.audit.recordInTransaction(tx, {
            actorId,
            action: 'HOMEWORK.ATTACHMENT_UPLOADED',
            resourceType: 'HomeworkAssignmentAttachment',
            resourceId: created.id,
            resourceName: created.displayName,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: json({ assignmentId }),
          });
          commitPending = true;
          return created;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      try {
        if (!this.isAmbiguousTransactionOutcome(error, commitPending)) {
          await this.removeUnreferenced(stored);
        }
      } catch {
        throw new ServiceUnavailableException(
          'Attachment creation failed and its uploaded file could not be removed',
        );
      }
      throw error;
    }
  }

  deleteAssignmentAttachment(
    courseId: string,
    assignmentId: string,
    attachmentId: string,
    actorId: string,
    dto: DeleteHomeworkAttachmentDto,
  ) {
    return this.rbac.mutate(async (tx) => {
      await academicCourse(tx, courseId);
      await tx.$queryRaw`
        SELECT "id" FROM "HomeworkAssignment"
        WHERE "id" = ${assignmentId} AND "courseId" = ${courseId}
        FOR UPDATE
      `;
      const attachment = await tx.homeworkAssignmentAttachment.findFirst({
        where: { id: attachmentId, assignmentId, assignment: { courseId } },
        select: {
          id: true,
          displayName: true,
          storageDriver: true,
          storageKey: true,
        },
      });
      if (!attachment)
        throw new NotFoundException('Homework attachment not found');
      if (await tx.homeworkSubmission.count({ where: { assignmentId } }))
        throw new ConflictException(
          'Assignment attachments are locked after the first submission',
        );
      if (
        await tx.homeworkFileDeletion.findFirst({
          where: {
            ownerType: 'HomeworkAssignmentAttachment',
            ownerId: attachmentId,
            status: { in: [...ACTIVE_PURGE_STATUSES] },
          },
          select: { id: true },
        })
      )
        throw new ConflictException(
          'Attachment file deletion is already queued',
        );

      await tx.homeworkFileDeletion.create({
        data: {
          storageDriver: attachment.storageDriver,
          storageKey: attachment.storageKey,
          ownerType: 'HomeworkAssignmentAttachment',
          ownerId: attachmentId,
        },
      });
      await this.audit.recordInTransaction(tx, {
        actorId,
        action: 'HOMEWORK.ATTACHMENT_PURGE_QUEUED',
        resourceType: 'HomeworkAssignmentAttachment',
        resourceId: attachmentId,
        resourceName: attachment.displayName,
        auditScope: AuditScope.ACADEMIC,
        organizationId: academic,
        metadataJson: json({
          assignmentId,
          reason: dto.reason.trim(),
        }),
      });
      return { id: attachmentId, status: 'PENDING' };
    });
  }

  async assignmentAttachmentFile(
    courseId: string,
    assignmentId: string,
    attachmentId: string,
    actorId: string,
  ) {
    const scope = await this.assignmentAccess(
      courseId,
      actorId,
      'view',
      this.db,
      false,
    );
    if (!scope.assignmentIds.includes(assignmentId))
      throw new NotFoundException('Homework file not found');
    const attachment = await this.db.homeworkAssignmentAttachment.findFirst({
      where: {
        id: attachmentId,
        assignmentId,
        assignment: {
          courseId,
          id: { in: scope.assignmentIds },
        },
      },
      select: {
        storageDriver: true,
        storageKey: true,
        originalName: true,
        mimeType: true,
        assignmentId: true,
      },
    });
    if (!attachment || (await this.isAttachmentPurgePending(attachmentId)))
      throw new NotFoundException('Homework file not found');
    await this.audit.record({
      actorId,
      action: 'HOMEWORK.FILE_ACCESSED',
      resourceType: 'HomeworkAssignmentAttachment',
      resourceId: attachmentId,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({
        courseId,
        assignmentId: attachment.assignmentId,
      }),
    });
    return attachment;
  }

  private async validateLesson(
    db: Db,
    courseId: string,
    lessonId?: string | null,
  ) {
    if (
      lessonId &&
      !(await db.lesson.findFirst({
        where: { id: lessonId, courseId },
        select: { id: true },
      }))
    )
      throw new BadRequestException('Lesson must belong to this course');
  }

  private async validateGraders(db: Db, graderIds?: string[]) {
    if (!graderIds?.length) return;
    const count = await db.user.count({
      where: {
        id: { in: graderIds },
        active: true,
        memberships: {
          some: { organizationId: academic, active: true },
        },
      },
    });
    if (count !== graderIds.length)
      throw new BadRequestException('Invalid homework grader IDs');
  }

  private async auditChange(
    db: Db,
    actorId: string,
    action: string,
    resourceId: string,
    resourceName: string | null,
    changedFields: string[],
    metadata: Record<string, Prisma.InputJsonValue> = {},
  ) {
    await this.audit.recordInTransaction(db, {
      actorId,
      action,
      resourceType: 'HomeworkAssignment',
      resourceId,
      resourceName,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({ changedFields, ...metadata }),
    });
  }

  private async reconcileCourseEnrollments(db: Db, courseId: string) {
    const enrollments = await db.enrollment.findMany({
      where: { courseId, status: 'ACTIVE' },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    for (const enrollment of enrollments)
      await this.completion.reconcileEnrollment(db, enrollment.id);
  }

  private async notifyPublishedAssignment(
    db: Db,
    courseId: string,
    assignment: { id: string; title: string },
  ) {
    const course = await db.course.findFirst({
      where: { id: courseId, organizationId: ACADEMIC_ORGANIZATION_ID },
      select: { title: true, homeworkEnabled: true },
    });
    if (!course?.homeworkEnabled) return;
    const enrollments = await db.enrollment.findMany({
      where: {
        courseId,
        status: 'ACTIVE',
        user: {
          active: true,
          memberships: {
            some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
          },
        },
      },
      select: { user: { select: { id: true, email: true } } },
    });
    for (const { user } of enrollments) {
      await this.notifications.queue(db, {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId: user.id,
        recipient: user.email,
        kind: 'homework-assignment',
        dedupeKey: `homework:assignment:${assignment.id}:published:${user.id}`,
        subject: `Homework available: ${assignment.title}`,
        message: `${course.title}: ${assignment.title}\n/courses/${courseId}`,
      });
    }
  }

  private async notifyAssignedGraders(
    db: Db,
    assignment: {
      id: string;
      title: string;
      assignmentKey: string | null;
      graderIds: Prisma.JsonValue;
    },
    legacyGraderIds: Prisma.JsonValue,
    attemptId: string,
    courseId: string,
    learnerUnit: string | null,
  ) {
    const graderIds = this.stringIds(
      assignment.assignmentKey === 'legacy-default'
        ? legacyGraderIds
        : assignment.graderIds,
    );
    if (!graderIds.length) return;
    const graders = await db.user.findMany({
      where: {
        id: { in: graderIds },
        active: true,
        memberships: {
          some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
        },
      },
      select: {
        id: true,
        email: true,
        userRoles: { select: { role: { select: { isSystemAdmin: true } } } },
      },
    });
    const units = await db.orgUnit.findMany({
      select: { id: true, parentId: true, managerUserId: true },
    });
    for (const grader of graders) {
      if (
        !grader.userRoles.some(({ role }) => role.isSystemAdmin) &&
        !resolveManagedOrgUnitIds(units, grader.id).includes(learnerUnit ?? '')
      )
        continue;
      await this.notifications.queue(db, {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId: grader.id,
        recipient: grader.email,
        kind: 'homework-submission',
        dedupeKey: `homework:submission:${attemptId}:grader:${grader.id}`,
        subject: `Homework submitted: ${assignment.title}`,
        message: `A learner submitted ${assignment.title}.\n/courses/${courseId}`,
      });
    }
  }

  private async notifyReviewResult(
    db: Db,
    userId: string,
    attemptId: string,
    assignmentTitle: string,
    courseId: string,
    status: string,
  ) {
    const user = await db.user.findFirst({
      where: {
        id: userId,
        active: true,
        memberships: {
          some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
        },
      },
      select: { email: true },
    });
    if (!user) return;
    await this.notifications.queue(db, {
      organizationId: ACADEMIC_ORGANIZATION_ID,
      userId,
      recipient: user.email,
      kind: 'homework-review',
      dedupeKey: `homework:review:${attemptId}:${status}`,
      subject: `Homework reviewed: ${assignmentTitle}`,
      message: `Your submission was marked ${status.toLowerCase()}.\n/courses/${courseId}`,
    });
  }

  async listAssignments(courseId: string, actorId: string) {
    await academicCourse(this.db, courseId);
    const visibleOrgUnitIds = await this.access.visibleOrgUnitIds(actorId);
    const purgingIds = (
      await this.db.homeworkFileDeletion.findMany({
        where: {
          ownerType: 'HomeworkSubmission',
          status: { in: [...ACTIVE_PURGE_STATUSES] },
        },
        select: { ownerId: true },
      })
    ).map(({ ownerId }) => ownerId);
    const purgingAttachmentIds = (
      await this.db.homeworkFileDeletion.findMany({
        where: {
          ownerType: 'HomeworkAssignmentAttachment',
          status: { in: [...ACTIVE_PURGE_STATUSES] },
        },
        select: { ownerId: true },
      })
    ).map(({ ownerId }) => ownerId);
    const countWhere: Prisma.HomeworkSubmissionWhereInput | undefined =
      visibleOrgUnitIds || purgingIds.length
        ? {
            ...(visibleOrgUnitIds
              ? { user: { orgUnitId: { in: visibleOrgUnitIds } } }
              : {}),
            ...(purgingIds.length ? { id: { notIn: purgingIds } } : {}),
          }
        : undefined;
    const items = await this.db.homeworkAssignment.findMany({
      where: { courseId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      include: {
        lesson: { select: { id: true, title: true, order: true } },
        session: { select: { id: true, title: true } },
        attachments: {
          where: { id: { notIn: purgingAttachmentIds } },
          select: {
            id: true,
            displayName: true,
            originalName: true,
            mimeType: true,
            size: true,
            createdAt: true,
          },
        },
        _count: { select: { submissions: { where: countWhere } } },
      },
    });
    return {
      items: items.map(({ _count, ...item }) => ({
        ...item,
        submissionCount: _count.submissions,
      })),
    };
  }

  async graderOptions(courseId: string, actorId: string) {
    await academicCourse(this.db, courseId);
    const visibleOrgUnitIds = await this.access.visibleOrgUnitIds(actorId);
    if (visibleOrgUnitIds?.length === 0) return { items: [] };
    const users = await this.db.user.findMany({
      where: {
        active: true,
        memberships: {
          some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
        },
        ...(visibleOrgUnitIds ? { orgUnitId: { in: visibleOrgUnitIds } } : {}),
      },
      orderBy: [{ username: 'asc' }, { id: 'asc' }],
      take: 500,
      select: {
        id: true,
        username: true,
        firstName: true,
        lastName: true,
        employeeCode: true,
        orgUnit: { select: { id: true, code: true, nameI18n: true } },
        memberships: {
          where: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
          select: { role: true },
          take: 1,
        },
        userRoles: {
          select: {
            role: { select: { id: true, code: true, nameI18n: true } },
          },
          take: 20,
        },
      },
    });
    return { items: users };
  }

  async listSubmissionReports(
    courseId: string,
    actorId: string,
    query: HomeworkSubmissionsQueryDto,
  ) {
    const scope = await this.assignmentAccess(courseId, actorId, 'view');
    let assignmentIds = scope.assignmentIds;
    if (query.assignmentId) {
      if (!assignmentIds.includes(query.assignmentId))
        throw new NotFoundException('Homework assignment not found');
      assignmentIds = [query.assignmentId];
    }

    if (scope.visibleOrgUnitIds?.length === 0)
      return this.emptySubmissionReport(query);
    if (
      query.orgUnitId &&
      scope.visibleOrgUnitIds &&
      !scope.visibleOrgUnitIds.includes(query.orgUnitId)
    )
      throw new ForbiddenException('Organization unit is outside your scope');
    if (!assignmentIds.length) return this.emptySubmissionReport(query);

    const where: Prisma.Sql[] = [
      Prisma.sql`e."courseId" = ${courseId}`,
      Prisma.sql`e."status" = 'ACTIVE'::"EnrollmentStatus"`,
      Prisma.sql`u."active" = TRUE`,
      Prisma.sql`m."organizationId" = ${ACADEMIC_ORGANIZATION_ID}`,
      Prisma.sql`m."active" = TRUE`,
      Prisma.sql`a."id" IN (${Prisma.join(assignmentIds)})`,
    ];
    if (scope.visibleOrgUnitIds)
      where.push(
        Prisma.sql`u."orgUnitId" IN (${Prisma.join(scope.visibleOrgUnitIds)})`,
      );
    if (query.orgUnitId)
      where.push(Prisma.sql`u."orgUnitId" = ${query.orgUnitId}`);
    const search = query.search?.trim();
    if (search) {
      const term = `%${search}%`;
      where.push(Prisma.sql`(
        u."username" ILIKE ${term}
        OR COALESCE(u."employeeCode", '') ILIKE ${term}
        OR COALESCE(u."firstName", '') ILIKE ${term}
        OR COALESCE(u."lastName", '') ILIKE ${term}
      )`);
    }
    const eligible = Prisma.sql`
      SELECT
        e."createdAt" AS "enrolledAt",
        u."id" AS "userId",
        u."username",
        u."firstName",
        u."lastName",
        u."employeeCode",
        u."orgUnitId",
        org."code" AS "orgUnitCode",
        org."nameI18n" AS "orgUnitNameI18n",
        a."id" AS "assignmentId",
        a."title" AS "assignmentTitle",
        a."assignmentKey",
        COALESCE(hs."currentStatus"::text, 'NOT_SUBMITTED') AS "status",
        hs."id" AS "submissionId",
        hs."currentAttemptNumber",
        hs."revision",
        a."maxAttempts",
        hs."additionalAttemptsGranted",
        latest."id" AS "attemptId",
        latest."attemptNumber",
        latest."status"::text AS "attemptStatus",
        latest."originalName",
        latest."mimeType",
        latest."size",
        latest."learnerNote",
        latest."submittedAt",
        latest."resubmitDueAt",
        latest."reviewerId",
        latest."reviewedAt",
        latest."reviewNote"
      FROM "Enrollment" e
      JOIN "User" u ON u."id" = e."userId"
      JOIN "Membership" m ON m."userId" = u."id"
      JOIN "HomeworkAssignment" a ON a."courseId" = e."courseId"
      LEFT JOIN "OrgUnit" org ON org."id" = u."orgUnitId"
      LEFT JOIN "HomeworkSubmission" hs
        ON hs."assignmentId" = a."id" AND hs."userId" = u."id"
        AND NOT EXISTS (
          SELECT 1 FROM "HomeworkFileDeletion" deletion
          WHERE deletion."ownerType" = 'HomeworkSubmission'
            AND deletion."ownerId" = hs."id"
            AND deletion."status" IN ('PENDING', 'PROCESSING', 'FAILED')
        )
      LEFT JOIN LATERAL (
        SELECT attempt.*
        FROM "HomeworkSubmissionAttempt" attempt
        WHERE attempt."submissionId" = hs."id"
          AND attempt."attemptNumber" = hs."currentAttemptNumber"
      ) latest ON TRUE
      WHERE ${Prisma.join(where, ' AND ')}
        AND (a."status" = 'PUBLISHED' OR hs."id" IS NOT NULL)
    `;
    const normalizedStatus =
      query.status && query.status !== 'ALL' ? query.status : undefined;
    const statusFilter = normalizedStatus
      ? Prisma.sql`WHERE "status" = ${normalizedStatus}`
      : Prisma.empty;
    const page = query.page ?? 1;
    const pageSize = Math.min(100, query.pageSize ?? 20);
    const [groupedCounts, totalRows, items, orgUnits] = await Promise.all([
      this.db.$queryRaw<Array<{ status: string; count: number }>>(
        Prisma.sql`WITH eligible AS (${eligible})
          SELECT "status", COUNT(*)::int AS "count"
          FROM eligible
          GROUP BY "status"`,
      ),
      this.db.$queryRaw<Array<{ total: number }>>(
        Prisma.sql`WITH eligible AS (${eligible})
          SELECT COUNT(*)::int AS "total"
          FROM eligible ${statusFilter}`,
      ),
      this.db.$queryRaw<
        Array<Record<string, unknown> & { status: string; userId: string }>
      >(
        Prisma.sql`WITH eligible AS (${eligible})
          SELECT *
          FROM eligible ${statusFilter}
          ORDER BY "enrolledAt" DESC, "userId" ASC, "assignmentId" ASC
          LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
      ),
      this.db.$queryRaw<
        Array<{ id: string; code: string; nameI18n: Prisma.JsonValue }>
      >(
        Prisma.sql`WITH eligible AS (${eligible})
          SELECT DISTINCT "orgUnitId" AS "id", "orgUnitCode" AS "code",
            "orgUnitNameI18n" AS "nameI18n"
          FROM eligible
          WHERE "orgUnitId" IS NOT NULL
          ORDER BY "id"`,
      ),
    ]);
    const counts = {
      SUBMITTED: 0,
      RETURNED: 0,
      APPROVED: 0,
      FAILED: 0,
      NOT_SUBMITTED: 0,
    };
    for (const row of groupedCounts) {
      if (row.status in counts)
        counts[row.status as keyof typeof counts] = row.count;
    }
    const total = totalRows[0]?.total ?? 0;
    return {
      items: items.map((row) => ({
        assignment: {
          id: row.assignmentId,
          title: row.assignmentTitle,
          assignmentKey: row.assignmentKey,
        },
        learner: {
          id: row.userId,
          username: row.username,
          firstName: row.firstName,
          lastName: row.lastName,
          employeeCode: row.employeeCode,
          orgUnit:
            row.orgUnitId === null
              ? null
              : {
                  id: row.orgUnitId,
                  code: row.orgUnitCode,
                  nameI18n: row.orgUnitNameI18n,
                },
        },
        status: row.status,
        submission: row.submissionId
          ? {
              id: row.submissionId,
              currentAttemptNumber: row.currentAttemptNumber,
              revision: row.revision,
              canReview: scope.reviewable.has(String(row.assignmentId)),
              maxAttempts: row.maxAttempts,
              additionalAttemptsGranted: row.additionalAttemptsGranted,
              currentAttempt: row.attemptId
                ? {
                    id: row.attemptId,
                    attemptNumber: row.attemptNumber,
                    status: row.attemptStatus,
                    originalName: row.originalName,
                    mimeType: row.mimeType,
                    size: row.size,
                    learnerNote: row.learnerNote,
                    submittedAt: row.submittedAt,
                    resubmitDueAt: row.resubmitDueAt,
                    reviewerId: row.reviewerId,
                    reviewedAt: row.reviewedAt,
                    reviewNote: row.reviewNote,
                  }
                : null,
            }
          : null,
      })),
      counts: {
        ...counts,
        total: Object.values(counts).reduce((a, b) => a + b, 0),
      },
      orgUnits,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  private async reviewTarget(
    tx: Db,
    courseId: string,
    submissionId: string,
    actorId: string,
    sessionId: string,
    revision: number,
  ) {
    await tx.$queryRaw`
      SELECT e."id" FROM "Enrollment" e
      JOIN "HomeworkSubmission" s ON s."userId" = e."userId"
      JOIN "HomeworkAssignment" a ON a."id" = s."assignmentId" AND a."courseId" = e."courseId"
      WHERE s."id" = ${submissionId} AND e."courseId" = ${courseId} FOR UPDATE OF e
    `;
    await this.activeSession(tx, actorId, sessionId);
    const scope = await this.assignmentAccess(courseId, actorId, 'review', tx);
    const submission = await tx.homeworkSubmission.findFirst({
      where: {
        id: submissionId,
        assignmentId: { in: scope.assignmentIds },
        assignment: { courseId },
        user: {
          active: true,
          orgUnitId: scope.visibleOrgUnitIds
            ? { in: scope.visibleOrgUnitIds }
            : undefined,
        },
      },
      include: {
        assignment: {
          select: {
            id: true,
            title: true,
            maxAttempts: true,
            dueAt: true,
            resubmitDays: true,
          },
        },
        user: { select: { id: true, orgUnitId: true } },
      },
    });
    if (!submission || (await this.isSubmissionPurgePending(submissionId, tx)))
      throw new NotFoundException('Homework submission not found');
    if (submission.revision !== revision)
      throw new ConflictException('Submission changed; reload and retry');
    return submission;
  }

  async grantAttempts(
    courseId: string,
    submissionId: string,
    actorId: string,
    dto: GrantHomeworkAttemptsDto,
    sessionId: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const submission = await this.reviewTarget(
        tx,
        courseId,
        submissionId,
        actorId,
        sessionId,
        dto.revision,
      );
      if (
        submission.currentStatus !== 'RETURNED' ||
        submission.assignment.maxAttempts === null
      )
        throw new ConflictException(
          'A returned submission with a finite attempt limit is required',
        );
      const attempt = await tx.homeworkSubmissionAttempt.findFirst({
        where: {
          submissionId,
          attemptNumber: submission.currentAttemptNumber,
          status: 'RETURNED',
        },
        select: { id: true },
      });
      if (!attempt)
        throw new ConflictException('Submission changed; reload and retry');
      const changed = await tx.homeworkSubmission.updateMany({
        where: {
          id: submissionId,
          revision: dto.revision,
          currentStatus: 'RETURNED',
        },
        data: {
          revision: { increment: 1 },
          additionalAttemptsGranted: { increment: dto.additionalAttempts },
        },
      });
      if (changed.count !== 1)
        throw new ConflictException('Submission changed; reload and retry');
      await this.audit.recordInTransaction(tx, {
        actorId,
        action: 'HOMEWORK.ATTEMPTS_GRANTED',
        resourceType: 'HomeworkSubmission',
        resourceId: submissionId,
        resourceName: submission.assignment.title,
        auditScope: AuditScope.ACADEMIC,
        organizationId: academic,
        metadataJson: json({
          assignmentId: submission.assignmentId,
          learnerId: submission.userId,
          attemptId: attempt.id,
          attemptNumber: submission.currentAttemptNumber,
          additionalAttemptsGranted: dto.additionalAttempts,
          reason: dto.reason.trim(),
        }),
      });
      return {
        id: submissionId,
        revision: dto.revision + 1,
        currentStatus: submission.currentStatus,
        additionalAttemptsGranted:
          submission.additionalAttemptsGranted + dto.additionalAttempts,
      };
    });
  }

  async reviewSubmission(
    courseId: string,
    submissionId: string,
    actorId: string,
    dto: ReviewHomeworkDto,
    sessionId: string,
  ) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          const submission = await this.reviewTarget(
            tx,
            courseId,
            submissionId,
            actorId,
            sessionId,
            dto.revision,
          );
          if (submission.currentStatus !== 'SUBMITTED')
            throw new ConflictException(
              'Only the current submitted attempt can be reviewed',
            );
          const attempt = await tx.homeworkSubmissionAttempt.findFirst({
            where: {
              submissionId,
              attemptNumber: submission.currentAttemptNumber,
              status: 'SUBMITTED',
            },
          });
          if (!attempt)
            throw new ConflictException('Submission changed; reload and retry');

          const now = new Date();
          const resubmitDueAt =
            dto.status !== 'RETURNED' || !submission.assignment.dueAt
              ? null
              : new Date(
                  Math.max(
                    submission.assignment.dueAt.getTime(),
                    now.getTime() +
                      submission.assignment.resubmitDays * 24 * 60 * 60 * 1000,
                  ),
                );
          const changed = await tx.homeworkSubmission.updateMany({
            where: {
              id: submissionId,
              revision: submission.revision,
              currentStatus: 'SUBMITTED',
            },
            data: {
              currentStatus: dto.status,
              revision: { increment: 1 },
            },
          });
          if (changed.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          const reviewedAttempt = await tx.homeworkSubmissionAttempt.updateMany(
            {
              where: { id: attempt.id, status: 'SUBMITTED' },
              data: {
                status: dto.status,
                reviewerId: actorId,
                reviewedAt: now,
                reviewNote: dto.reviewNote?.trim() || null,
                resubmitDueAt,
              },
            },
          );
          if (reviewedAttempt.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          await this.audit.recordInTransaction(tx, {
            actorId,
            action: 'HOMEWORK.SUBMISSION_REVIEWED',
            resourceType: 'HomeworkSubmission',
            resourceId: submissionId,
            resourceName: submission.assignment.title,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: json({
              assignmentId: submission.assignment.id,
              attemptNumber: attempt.attemptNumber,
              status: dto.status,
              orgUnitId: submission.user.orgUnitId,
              reviewNoteProvided: !!dto.reviewNote?.trim(),
            }),
          });
          await this.notifyReviewResult(
            tx,
            submission.user.id,
            attempt.id,
            submission.assignment.title,
            courseId,
            dto.status,
          );
          const enrollment = await tx.enrollment.findUnique({
            where: {
              userId_courseId: { userId: submission.user.id, courseId },
            },
            select: { id: true },
          });
          if (enrollment)
            await this.completion.reconcileEnrollment(tx, enrollment.id);
          return {
            id: submissionId,
            assignmentId: submission.assignment.id,
            userId: submission.user.id,
            currentStatus: dto.status,
            currentAttemptNumber: submission.currentAttemptNumber,
            revision: submission.revision + 1,
            currentAttempt: {
              id: attempt.id,
              attemptNumber: attempt.attemptNumber,
              status: dto.status,
              reviewedAt: now,
              resubmitDueAt,
            },
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      )
        throw new ConflictException('Submission changed; reload and retry');
      throw error;
    }
  }

  async reopenSubmission(
    courseId: string,
    submissionId: string,
    actorId: string,
    dto: ReopenHomeworkDto,
    sessionId: string,
  ) {
    const resubmitDueAt = new Date(dto.resubmitDueAt);
    if (resubmitDueAt.getTime() <= Date.now())
      throw new BadRequestException('Choose a future resubmission deadline');
    try {
      return await this.db.$transaction(
        async (tx) => {
          const submission = await this.reviewTarget(
            tx,
            courseId,
            submissionId,
            actorId,
            sessionId,
            dto.revision,
          );
          if (
            submission.currentStatus !== 'APPROVED' &&
            submission.currentStatus !== 'FAILED'
          )
            throw new ConflictException(
              'Only approved or failed submissions can be reopened',
            );
          const attempt = await tx.homeworkSubmissionAttempt.findFirst({
            where: {
              submissionId,
              attemptNumber: submission.currentAttemptNumber,
              status: submission.currentStatus,
            },
          });
          if (!attempt)
            throw new ConflictException('Submission changed; reload and retry');

          const hasReachedLimit =
            submission.assignment.maxAttempts !== null &&
            submission.currentAttemptNumber >=
              submission.assignment.maxAttempts +
                submission.additionalAttemptsGranted;
          if (hasReachedLimit && dto.additionalAttempts === undefined)
            throw new BadRequestException(
              'Grant additional attempts to reopen this submission',
            );
          if (!hasReachedLimit && dto.additionalAttempts !== undefined)
            throw new BadRequestException(
              'Additional attempts can only be granted after reaching the configured limit',
            );
          if (
            submission.assignment.maxAttempts === null &&
            dto.additionalAttempts !== undefined
          )
            throw new BadRequestException(
              'This assignment does not have a configured attempt limit',
            );

          const changed = await tx.homeworkSubmission.updateMany({
            where: {
              id: submissionId,
              revision: submission.revision,
              currentStatus: submission.currentStatus,
            },
            data: {
              currentStatus: 'RETURNED',
              revision: { increment: 1 },
              additionalAttemptsGranted:
                dto.additionalAttempts === undefined
                  ? undefined
                  : { increment: dto.additionalAttempts },
            },
          });
          if (changed.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          const changedAttempt = await tx.homeworkSubmissionAttempt.updateMany({
            where: {
              id: attempt.id,
              status: submission.currentStatus,
            },
            data: { status: 'RETURNED', resubmitDueAt },
          });
          if (changedAttempt.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          await this.audit.recordInTransaction(tx, {
            actorId,
            action: 'HOMEWORK.SUBMISSION_REOPENED',
            resourceType: 'HomeworkSubmission',
            resourceId: submissionId,
            resourceName: submission.assignment.title,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: json({
              assignmentId: submission.assignment.id,
              attemptNumber: attempt.attemptNumber,
              fromStatus: submission.currentStatus,
              toStatus: 'RETURNED',
              previousResubmitDueAt:
                attempt.resubmitDueAt?.toISOString() ?? null,
              resubmitDueAt: resubmitDueAt.toISOString(),
              additionalAttemptsGranted: dto.additionalAttempts ?? 0,
              reason: dto.reason.trim(),
            }),
          });
          const enrollment = await tx.enrollment.findUnique({
            where: {
              userId_courseId: { userId: submission.user.id, courseId },
            },
            select: { id: true },
          });
          if (enrollment)
            await this.completion.reconcileEnrollment(tx, enrollment.id);
          return {
            id: submissionId,
            assignmentId: submission.assignment.id,
            currentStatus: 'RETURNED',
            currentAttemptNumber: submission.currentAttemptNumber,
            revision: submission.revision + 1,
            additionalAttemptsGranted:
              submission.additionalAttemptsGranted +
              (dto.additionalAttempts ?? 0),
            currentAttempt: {
              id: attempt.id,
              attemptNumber: attempt.attemptNumber,
              status: 'RETURNED',
              resubmitDueAt,
            },
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      )
        throw new ConflictException('Submission changed; reload and retry');
      throw error;
    }
  }

  async extendSubmissionDeadline(
    courseId: string,
    submissionId: string,
    actorId: string,
    dto: ExtendHomeworkDeadlineDto,
    sessionId: string,
  ) {
    const resubmitDueAt = new Date(dto.resubmitDueAt);
    if (resubmitDueAt.getTime() <= Date.now())
      throw new BadRequestException('Choose a future resubmission deadline');
    try {
      return await this.db.$transaction(
        async (tx) => {
          const submission = await this.reviewTarget(
            tx,
            courseId,
            submissionId,
            actorId,
            sessionId,
            dto.revision,
          );
          if (submission.currentStatus !== 'RETURNED')
            throw new ConflictException(
              'Only returned submissions can have their deadline extended',
            );
          const attempt = await tx.homeworkSubmissionAttempt.findFirst({
            where: {
              submissionId,
              attemptNumber: submission.currentAttemptNumber,
              status: 'RETURNED',
            },
          });
          if (
            !attempt ||
            (attempt.resubmitDueAt &&
              resubmitDueAt.getTime() <= attempt.resubmitDueAt.getTime())
          )
            throw new BadRequestException(
              'The new deadline must be later than the current deadline',
            );
          const changed = await tx.homeworkSubmission.updateMany({
            where: {
              id: submissionId,
              revision: submission.revision,
              currentStatus: 'RETURNED',
            },
            data: { revision: { increment: 1 } },
          });
          if (changed.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          const changedAttempt = await tx.homeworkSubmissionAttempt.updateMany({
            where: { id: attempt.id, status: 'RETURNED' },
            data: { resubmitDueAt },
          });
          if (changedAttempt.count !== 1)
            throw new ConflictException('Submission changed; reload and retry');
          await this.audit.recordInTransaction(tx, {
            actorId,
            action: 'HOMEWORK.SUBMISSION_DEADLINE_EXTENDED',
            resourceType: 'HomeworkSubmission',
            resourceId: submissionId,
            resourceName: submission.assignment.title,
            auditScope: AuditScope.ACADEMIC,
            organizationId: academic,
            metadataJson: json({
              assignmentId: submission.assignment.id,
              attemptNumber: attempt.attemptNumber,
              previousResubmitDueAt:
                attempt.resubmitDueAt?.toISOString() ?? null,
              resubmitDueAt: resubmitDueAt.toISOString(),
              reason: dto.reason.trim(),
            }),
          });
          const enrollment = await tx.enrollment.findUnique({
            where: {
              userId_courseId: {
                userId: submission.userId,
                courseId,
              },
            },
            select: { id: true },
          });
          if (enrollment)
            await this.completion.reconcileEnrollment(tx, enrollment.id);
          return {
            id: submissionId,
            revision: submission.revision + 1,
            resubmitDueAt,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      )
        throw new ConflictException('Submission changed; reload and retry');
      throw error;
    }
  }

  async deleteSubmission(
    courseId: string,
    submissionId: string,
    actorId: string,
    dto: DeleteHomeworkSubmissionDto,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const scope = await this.assignmentAccess(
          courseId,
          actorId,
          'delete',
          tx,
        );
        const submission = await tx.homeworkSubmission.findFirst({
          where: {
            id: submissionId,
            assignmentId: { in: scope.assignmentIds },
            assignment: { courseId },
          },
          include: {
            assignment: { select: { id: true, title: true } },
            user: { select: { orgUnitId: true } },
            attempts: {
              select: { storageDriver: true, storageKey: true },
              orderBy: { attemptNumber: 'asc' },
            },
          },
        });
        if (
          !submission ||
          (scope.visibleOrgUnitIds &&
            !scope.visibleOrgUnitIds.includes(submission.user.orgUnitId ?? ''))
        )
          throw new NotFoundException('Homework submission not found');
        if (!submission.attempts.length)
          throw new ConflictException('No submission files are available');
        if (
          await tx.homeworkFileDeletion.findFirst({
            where: {
              ownerType: 'HomeworkSubmission',
              ownerId: submissionId,
              status: { in: [...ACTIVE_PURGE_STATUSES] },
            },
            select: { id: true },
          })
        )
          throw new ConflictException(
            'Submission file deletion is already queued',
          );
        const locked = await tx.homeworkSubmission.updateMany({
          where: { id: submissionId, revision: submission.revision },
          data: { revision: { increment: 1 } },
        });
        if (locked.count !== 1)
          throw new ConflictException('Submission changed; reload and retry');

        await tx.homeworkFileDeletion.createMany({
          data: submission.attempts.map((attempt) => ({
            storageDriver: attempt.storageDriver,
            storageKey: attempt.storageKey,
            ownerType: 'HomeworkSubmission',
            ownerId: submissionId,
          })),
        });
        await this.audit.recordInTransaction(tx, {
          actorId,
          action: 'HOMEWORK.SUBMISSION_PURGE_QUEUED',
          resourceType: 'HomeworkSubmission',
          resourceId: submissionId,
          resourceName: submission.assignment.title,
          auditScope: AuditScope.ACADEMIC,
          organizationId: academic,
          metadataJson: json({
            assignmentId: submission.assignment.id,
            fileCount: submission.attempts.length,
            reason: dto.reason.trim(),
          }),
        });
        return {
          id: submissionId,
          status: 'PENDING',
          queuedCount: submission.attempts.length,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }

  private emptySubmissionReport(query: HomeworkSubmissionsQueryDto) {
    const page = query.page ?? 1;
    const pageSize = Math.min(100, query.pageSize ?? 20);
    return {
      items: [],
      counts: {
        SUBMITTED: 0,
        RETURNED: 0,
        APPROVED: 0,
        FAILED: 0,
        NOT_SUBMITTED: 0,
        total: 0,
      },
      orgUnits: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  async exportSubmissionCsv(
    courseId: string,
    actorId: string,
    query: HomeworkSubmissionsQueryDto,
  ) {
    const firstPage = await this.listSubmissionReports(courseId, actorId, {
      ...query,
      page: 1,
      pageSize: 100,
    });
    const items = [...firstPage.items];
    for (let page = 2; page <= firstPage.pagination.totalPages; page++) {
      const next = await this.listSubmissionReports(courseId, actorId, {
        ...query,
        page,
        pageSize: 100,
      });
      items.push(...next.items);
    }
    const rows = [
      [
        'Assignment',
        'Username',
        'Employee code',
        'First name',
        'Last name',
        'Org unit',
        'Status',
        'Attempt',
        'Submitted at',
        'Review note',
      ],
      ...items.map((item) => [
        item.assignment.title,
        item.learner.username,
        item.learner.employeeCode,
        item.learner.firstName,
        item.learner.lastName,
        item.learner.orgUnit?.code,
        item.status,
        item.submission?.currentAttempt?.attemptNumber,
        item.submission?.currentAttempt?.submittedAt instanceof Date
          ? item.submission.currentAttempt.submittedAt.toISOString()
          : item.submission?.currentAttempt?.submittedAt,
        item.submission?.currentAttempt?.reviewNote,
      ]),
    ];
    await this.audit.record({
      actorId,
      action: 'HOMEWORK.SUBMISSIONS_EXPORTED',
      resourceType: 'Course',
      resourceId: courseId,
      auditScope: AuditScope.ACADEMIC,
      organizationId: academic,
      metadataJson: json({
        assignmentId: query.assignmentId ?? null,
        status: query.status ?? null,
        orgUnitId: query.orgUnitId ?? null,
        rowCount: items.length,
      }),
    });
    return `\ufeff${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
  }

  async bulkSubmissionFiles(
    courseId: string,
    actorId: string,
    query: HomeworkSubmissionsQueryDto,
  ): Promise<StoredHomeworkZipFile[]> {
    const firstPage = await this.listSubmissionReports(courseId, actorId, {
      ...query,
      page: 1,
      pageSize: 100,
    });
    const attemptIds = firstPage.items
      .map((item) => item.submission?.currentAttempt?.id)
      .filter((id): id is string => typeof id === 'string');
    for (let page = 2; page <= firstPage.pagination.totalPages; page++) {
      const next = await this.listSubmissionReports(courseId, actorId, {
        ...query,
        page,
        pageSize: 100,
      });
      attemptIds.push(
        ...next.items
          .map((item) => item.submission?.currentAttempt?.id)
          .filter((id): id is string => typeof id === 'string'),
      );
    }
    if (!attemptIds.length) return [];
    const attempts = await this.db.homeworkSubmissionAttempt.findMany({
      where: {
        id: { in: attemptIds },
        submission: { assignment: { courseId } },
      },
      select: {
        id: true,
        originalName: true,
        size: true,
        storageDriver: true,
        storageKey: true,
        submissionId: true,
      },
    });
    const purgingSubmissionIds = attempts.length
      ? new Set(
          (
            await this.db.homeworkFileDeletion.findMany({
              where: {
                ownerType: 'HomeworkSubmission',
                ownerId: {
                  in: attempts.map(({ submissionId }) => submissionId),
                },
                status: { in: [...ACTIVE_PURGE_STATUSES] },
              },
              select: { ownerId: true },
            })
          ).map(({ ownerId }) => ownerId),
        )
      : new Set<string>();
    const byId = new Map(attempts.map((attempt) => [attempt.id, attempt]));
    const files = attemptIds.flatMap((id) => {
      const attempt = byId.get(id);
      return attempt && !purgingSubmissionIds.has(attempt.submissionId)
        ? [attempt]
        : [];
    });
    const archiveSize = files.reduce(
      (total, file) =>
        total +
        file.size +
        92 +
        Buffer.byteLength(safeFilename(file.originalName), 'utf8') * 2,
      22,
    );
    if (files.length > 65535 || archiveSize > 0xffffffff)
      throw new BadRequestException(
        'Homework archive exceeds ZIP format limits',
      );
    if (files.length) {
      await this.audit.record({
        actorId,
        action: 'HOMEWORK.SUBMISSION_FILES_EXPORTED',
        resourceType: 'Course',
        resourceId: courseId,
        auditScope: AuditScope.ACADEMIC,
        organizationId: academic,
        metadataJson: json({
          assignmentId: query.assignmentId ?? null,
          status: query.status ?? null,
          orgUnitId: query.orgUnitId ?? null,
          fileCount: files.length,
        }),
      });
    }
    return files;
  }

  async *readHomeworkZipFile(file: StoredHomeworkZipFile) {
    const attempt = await this.db.homeworkSubmissionAttempt.findUnique({
      where: { id: file.id },
      select: { submissionId: true },
    });
    if (!attempt || (await this.isSubmissionPurgePending(attempt.submissionId)))
      throw new NotFoundException('Homework file not found');
    let stream: AsyncIterable<Uint8Array>;
    if (file.storageDriver === 'local') {
      stream = createReadStream(await this.media.localFile(file.storageKey));
    } else if (file.storageDriver === 'b2') {
      const { url } = await this.media.signedUrl(file.storageKey, 300);
      const response = await fetch(url, {
        signal: AbortSignal.timeout(30000),
      });
      if (!response.ok || !response.body)
        throw new ServiceUnavailableException(
          'Cannot read a homework file for download',
        );
      stream = response.body;
    } else throw new BadRequestException('Unsupported homework file storage');

    for await (const chunk of stream) yield chunk;
  }

  private async syncCourseHomeworkEnabled(db: Db, courseId: string) {
    const publishedCount = await db.homeworkAssignment.count({
      where: { courseId, status: HomeworkAssignmentStatus.PUBLISHED },
    });
    return db.course.update({
      where: { id: courseId },
      data: { homeworkEnabled: publishedCount > 0 },
    });
  }

  private assertValidSchedule(
    availableFrom?: Date | null,
    dueAt?: Date | null,
  ) {
    if (availableFrom && dueAt && availableFrom.getTime() >= dueAt.getTime()) {
      throw new BadRequestException(
        'Opening time must be earlier than the due date',
      );
    }
  }

  createAssignment(
    courseId: string,
    actorId: string,
    dto: CreateHomeworkAssignmentDto,
  ) {
    return this.rbac.mutate(async (db) => {
      const course = await lockAcademicCourse(db, courseId);
      if (
        dto.requiredForCompletion === true ||
        dto.status === HomeworkAssignmentStatus.PUBLISHED
      ) {
        await assertCourseStructureEditable(db, course);
      }
      if (course.deliveryMode === 'OFFLINE' && dto.lessonId)
        throw new BadRequestException(
          'Choose an offline session instead of a chapter',
        );
      if (dto.sessionId && dto.lessonId)
        throw new BadRequestException('Choose a chapter or a session');
      if (dto.sessionId)
        await requireCourseSession(db, courseId, dto.sessionId);
      await this.validateLesson(db, courseId, dto.lessonId);
      await this.validateGraders(db, dto.graderIds);
      const nextAvailableFrom = dateValue(dto.availableFrom) ?? null;
      const nextDueAt = dateValue(dto.dueAt) ?? null;
      this.assertValidSchedule(nextAvailableFrom, nextDueAt);
      await finalizeTemporaryMediaAssets(
        db,
        actorId,
        { texts: [dto.prompt] },
        { courseId },
      );
      const assignment = await db.homeworkAssignment.create({
        data: {
          courseId,
          lessonId: dto.lessonId ?? null,
          sessionId: dto.sessionId ?? null,
          title: dto.title.trim(),
          prompt: dto.prompt,
          status: dto.status ?? HomeworkAssignmentStatus.DRAFT,
          availableFrom: nextAvailableFrom,
          dueAt: nextDueAt,
          requiredForCompletion: dto.requiredForCompletion ?? false,
          allowResubmitBeforeReview: dto.allowResubmitBeforeReview ?? true,
          resubmitDays: dto.resubmitDays ?? 7,
          graderIds: dto.graderIds ?? [],
          maxAttempts: dto.maxAttempts ?? null,
          sortOrder: dto.sortOrder ?? 0,
        },
      });
      await this.syncCourseHomeworkEnabled(db, courseId);
      await this.auditChange(
        db,
        actorId,
        'HOMEWORK.ASSIGNMENT_CREATED',
        assignment.id,
        assignment.title,
        [
          'title',
          'prompt',
          'lessonId',
          'sessionId',
          'dueAt',
          'requiredForCompletion',
          'allowResubmitBeforeReview',
          'maxAttempts',
          'graderIds',
          'status',
        ],
      );
      if (assignment.status === HomeworkAssignmentStatus.PUBLISHED)
        await this.notifyPublishedAssignment(db, courseId, assignment);
      await this.reconcileCourseEnrollments(db, courseId);
      return assignment;
    });
  }

  updateAssignment(
    courseId: string,
    assignmentId: string,
    actorId: string,
    dto: UpdateHomeworkAssignmentDto,
  ) {
    return this.rbac.mutate(async (db) => {
      const course = await lockAcademicCourse(db, courseId);
      await db.$queryRaw`SELECT "id" FROM "HomeworkAssignment" WHERE "id" = ${assignmentId} AND "courseId" = ${courseId} FOR UPDATE`;
      const assignment = await db.homeworkAssignment.findFirst({
        where: { id: assignmentId, courseId },
      });
      if (!assignment)
        throw new NotFoundException('Homework assignment not found');
      if (assignment.assignmentKey === 'legacy-default')
        throw new BadRequestException(
          'Update the legacy-default assignment through the compatibility endpoint',
        );
      const requiredChanged =
        dto.requiredForCompletion !== undefined &&
        dto.requiredForCompletion !== assignment.requiredForCompletion;
      const placementChanged =
        (dto.lessonId !== undefined && dto.lessonId !== assignment.lessonId) ||
        (dto.sessionId !== undefined && dto.sessionId !== assignment.sessionId);
      const isOrBecomesRequired =
        assignment.requiredForCompletion || dto.requiredForCompletion === true;
      const statusChangedOnRequired =
        isOrBecomesRequired &&
        dto.status !== undefined &&
        dto.status !== assignment.status;
      const contentChangedOnRequired =
        isOrBecomesRequired &&
        ((dto.title !== undefined && dto.title.trim() !== assignment.title) ||
          (dto.prompt !== undefined && dto.prompt !== assignment.prompt));
      if (
        requiredChanged ||
        placementChanged ||
        statusChangedOnRequired ||
        contentChangedOnRequired
      ) {
        await assertCourseStructureEditable(db, course);
      }
      const lessonId =
        dto.lessonId === undefined ? assignment.lessonId : dto.lessonId;
      const sessionId =
        dto.sessionId === undefined ? assignment.sessionId : dto.sessionId;
      if (lessonId && sessionId)
        throw new BadRequestException('Choose a chapter or a session');
      if (
        dto.lessonId &&
        dto.lessonId !== assignment.lessonId &&
        course.deliveryMode === 'OFFLINE'
      )
        throw new BadRequestException(
          'Choose an offline session instead of a chapter',
        );
      if (dto.sessionId)
        await requireCourseSession(db, courseId, dto.sessionId);
      await this.validateLesson(db, courseId, dto.lessonId);
      await this.validateGraders(db, dto.graderIds);

      const submissionCount = await db.homeworkSubmission.count({
        where: { assignmentId },
      });
      if (
        submissionCount > 0 &&
        ((dto.title !== undefined && dto.title !== assignment.title) ||
          (dto.prompt !== undefined && dto.prompt !== assignment.prompt))
      )
        throw new ConflictException(
          'Assignment title and prompt are locked after the first submission',
        );

      const nextAvailableFrom =
        dto.availableFrom === undefined
          ? assignment.availableFrom
          : (dateValue(dto.availableFrom) ?? null);
      const nextDueAt =
        dto.dueAt === undefined ? assignment.dueAt : dateValue(dto.dueAt)!;
      this.assertValidSchedule(nextAvailableFrom, nextDueAt);
      if (
        submissionCount > 0 &&
        dto.dueAt !== undefined &&
        !sameDate(assignment.dueAt, nextDueAt) &&
        !dto.reason?.trim()
      )
        throw new BadRequestException(
          'A reason is required to change the deadline after submissions',
        );
      if (
        submissionCount > 0 &&
        dto.dueAt !== undefined &&
        !sameDate(assignment.dueAt, nextDueAt) &&
        (!nextDueAt ||
          nextDueAt.getTime() <= Date.now() ||
          (assignment.dueAt &&
            nextDueAt.getTime() <= assignment.dueAt.getTime()))
      )
        throw new BadRequestException(
          'The new assignment deadline must be later than the current deadline',
        );

      this.assertValidSchedule(nextAvailableFrom, nextDueAt);
      await finalizeTemporaryMediaAssets(
        db,
        actorId,
        { texts: [dto.prompt] },
        { courseId },
      );
      const data: Prisma.HomeworkAssignmentUncheckedUpdateInput = {
        title: dto.title === undefined ? undefined : dto.title.trim(),
        prompt: dto.prompt,
        lessonId: dto.lessonId === undefined ? undefined : dto.lessonId,
        sessionId: dto.sessionId,
        availableFrom: dateValue(dto.availableFrom),
        dueAt: dateValue(dto.dueAt),
        requiredForCompletion: dto.requiredForCompletion,
        allowResubmitBeforeReview: dto.allowResubmitBeforeReview,
        resubmitDays: dto.resubmitDays,
        graderIds:
          dto.graderIds === undefined ? undefined : json(dto.graderIds),
        maxAttempts: dto.maxAttempts,
        sortOrder: dto.sortOrder,
        status: dto.status,
      };
      const updated = await db.homeworkAssignment.update({
        where: { id: assignmentId },
        data,
      });
      const changedFields = Object.keys(dto).filter(
        (key) => key !== 'reason' && dto[key] !== undefined,
      );
      await this.auditChange(
        db,
        actorId,
        'HOMEWORK.ASSIGNMENT_UPDATED',
        assignment.id,
        updated.title,
        changedFields,
        {
          ...(dto.dueAt !== undefined
            ? {
                dueAt: {
                  from: assignment.dueAt?.toISOString() ?? null,
                  to: updated.dueAt?.toISOString() ?? null,
                },
              }
            : {}),
          ...(dto.reason?.trim() ? { reason: dto.reason.trim() } : {}),
        },
      );
      if (
        assignment.status !== HomeworkAssignmentStatus.PUBLISHED &&
        updated.status === HomeworkAssignmentStatus.PUBLISHED
      )
        await this.notifyPublishedAssignment(db, courseId, updated);
      await this.syncCourseHomeworkEnabled(db, courseId);
      await this.reconcileCourseEnrollments(db, courseId);
      return updated;
    });
  }

  archiveAssignment(courseId: string, assignmentId: string, actorId: string) {
    return this.rbac.mutate(async (db) => {
      const course = await lockAcademicCourse(db, courseId);
      await db.$queryRaw`SELECT "id" FROM "HomeworkAssignment" WHERE "id" = ${assignmentId} AND "courseId" = ${courseId} FOR UPDATE`;
      const assignment = await db.homeworkAssignment.findFirst({
        where: { id: assignmentId, courseId },
      });
      if (!assignment)
        throw new NotFoundException('Homework assignment not found');
      if (assignment.assignmentKey === 'legacy-default')
        throw new BadRequestException(
          'The legacy-default assignment cannot be archived',
        );
      if (
        assignment.requiredForCompletion &&
        assignment.status !== HomeworkAssignmentStatus.ARCHIVED
      ) {
        await assertCourseStructureEditable(db, course);
      }
      const archived = await db.homeworkAssignment.update({
        where: { id: assignmentId },
        data: { status: HomeworkAssignmentStatus.ARCHIVED },
      });
      await this.auditChange(
        db,
        actorId,
        'HOMEWORK.ASSIGNMENT_ARCHIVED',
        assignmentId,
        assignment.title,
        ['status'],
        { previousStatus: assignment.status, status: archived.status },
      );
      await this.syncCourseHomeworkEnabled(db, courseId);
      await this.reconcileCourseEnrollments(db, courseId);
      return archived;
    });
  }

  updateLegacySettings(courseId: string, actorId: string, dto: HomeworkDto) {
    return this.rbac.mutate(async (db) => {
      const lockedCourse = await lockAcademicCourse(db, courseId);
      const course = await academicCourse(db, courseId);
      await this.validateGraders(db, dto.homeworkGraderIds);
      await db.$queryRaw`SELECT "id" FROM "HomeworkAssignment" WHERE "assignmentKey" = 'legacy-default' AND "courseId" = ${courseId} FOR UPDATE`;
      const assignment = await db.homeworkAssignment.findUnique({
        where: {
          courseId_assignmentKey: {
            courseId,
            assignmentKey: 'legacy-default',
          },
        },
      });
      const reqChanged =
        dto.homeworkRequiredForCompletion !== undefined &&
        dto.homeworkRequiredForCompletion !==
          course.homeworkRequiredForCompletion;
      const effectiveRequired =
        dto.homeworkRequiredForCompletion ??
        course.homeworkRequiredForCompletion;
      const currentEnabled = assignment
        ? assignment.status === HomeworkAssignmentStatus.PUBLISHED
        : course.homeworkEnabled;
      const enabledChangedWhileRequired =
        effectiveRequired &&
        dto.homeworkEnabled !== undefined &&
        dto.homeworkEnabled !== currentEnabled;
      if (reqChanged || enabledChangedWhileRequired) {
        await assertCourseStructureEditable(db, lockedCourse);
      }
      const submissionCount = assignment
        ? await db.homeworkSubmission.count({
            where: { assignmentId: assignment.id },
          })
        : 0;
      const nextTitle =
        dto.homeworkTitle === undefined
          ? (assignment?.title ?? course.title)
          : dto.homeworkTitle.trim() || course.title;
      const nextPrompt =
        dto.homeworkPrompt === undefined
          ? course.homeworkPrompt
          : dto.homeworkPrompt;
      if (
        submissionCount > 0 &&
        ((dto.homeworkPrompt !== undefined &&
          (nextPrompt ?? '') !== (assignment?.prompt ?? '')) ||
          (dto.homeworkTitle !== undefined &&
            nextTitle !== (assignment?.title ?? course.title)))
      )
        throw new ConflictException(
          'The legacy homework title and prompt are locked after the first submission',
        );
      const nextAvailableFrom =
        dto.homeworkAvailableFrom === undefined
          ? (assignment?.availableFrom ?? null)
          : (dateValue(dto.homeworkAvailableFrom) ?? null);
      const nextDueAt =
        dto.homeworkDueAt === undefined
          ? course.homeworkDueAt
          : dateValue(dto.homeworkDueAt)!;
      this.assertValidSchedule(nextAvailableFrom, nextDueAt);
      if (
        submissionCount > 0 &&
        dto.homeworkDueAt !== undefined &&
        !sameDate(course.homeworkDueAt, nextDueAt) &&
        !dto.reason?.trim()
      )
        throw new BadRequestException(
          'A reason is required to change the deadline after submissions',
        );
      if (
        submissionCount > 0 &&
        dto.homeworkDueAt !== undefined &&
        !sameDate(course.homeworkDueAt, nextDueAt) &&
        (!nextDueAt ||
          nextDueAt.getTime() <= Date.now() ||
          (course.homeworkDueAt &&
            nextDueAt.getTime() <= course.homeworkDueAt.getTime()))
      )
        throw new BadRequestException(
          'The new assignment deadline must be later than the current deadline',
        );

      const legacyEnabled =
        dto.homeworkEnabled ??
        (assignment
          ? assignment.status === HomeworkAssignmentStatus.PUBLISHED
          : course.homeworkEnabled);
      const courseData: Prisma.CourseUpdateInput = {
        homeworkPrompt: dto.homeworkPrompt,
        homeworkDueAt: dateValue(dto.homeworkDueAt),
        homeworkRequiredForCompletion: dto.homeworkRequiredForCompletion,
        homeworkAllowResubmitBeforeReview:
          dto.homeworkAllowResubmitBeforeReview,
        homeworkResubmitDays: dto.homeworkResubmitDays,
        homeworkGraderIds:
          dto.homeworkGraderIds === undefined
            ? undefined
            : json(dto.homeworkGraderIds),
      };
      const updatedCourse = await db.course.update({
        where: { id: courseId },
        data: courseData,
      });
      const assignmentData = {
        title: nextTitle,
        prompt: updatedCourse.homeworkPrompt ?? '',
        status:
          dto.homeworkEnabled === undefined && assignment
            ? assignment.status
            : legacyEnabled
              ? HomeworkAssignmentStatus.PUBLISHED
              : HomeworkAssignmentStatus.DRAFT,
        availableFrom: nextAvailableFrom,
        dueAt: updatedCourse.homeworkDueAt,
        requiredForCompletion: updatedCourse.homeworkRequiredForCompletion,
        allowResubmitBeforeReview:
          updatedCourse.homeworkAllowResubmitBeforeReview,
        resubmitDays: updatedCourse.homeworkResubmitDays,
        graderIds: Array.isArray(updatedCourse.homeworkGraderIds)
          ? updatedCourse.homeworkGraderIds.filter(
              (id): id is string => typeof id === 'string',
            )
          : [],
      };
      const updatedAssignment = assignment
        ? await db.homeworkAssignment.update({
            where: { id: assignment.id },
            data: assignmentData,
          })
        : await createLegacyDefaultHomeworkAssignment(db, {
            ...updatedCourse,
            homeworkEnabled: legacyEnabled,
          });
      const syncedCourse = await this.syncCourseHomeworkEnabled(db, courseId);
      if (
        updatedAssignment.status === HomeworkAssignmentStatus.PUBLISHED &&
        assignment?.status !== HomeworkAssignmentStatus.PUBLISHED
      )
        await this.notifyPublishedAssignment(db, courseId, updatedAssignment);
      const changedFields = Object.keys(dto).filter(
        (key) => key !== 'reason' && dto[key] !== undefined,
      );
      await this.auditChange(
        db,
        actorId,
        'HOMEWORK.LEGACY_SETTINGS_UPDATED',
        updatedAssignment.id,
        course.title,
        changedFields,
        {
          ...(dto.homeworkDueAt !== undefined
            ? {
                dueAt: {
                  from: course.homeworkDueAt?.toISOString() ?? null,
                  to: updatedCourse.homeworkDueAt?.toISOString() ?? null,
                },
              }
            : {}),
          ...(dto.reason?.trim() ? { reason: dto.reason.trim() } : {}),
        },
      );
      await this.reconcileCourseEnrollments(db, courseId);
      return syncedCourse;
    });
  }
}
