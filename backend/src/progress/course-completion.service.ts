import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CertificateSnapshotService,
  type PreparedCertificateAssets,
} from './certificate-snapshot.service';
import { fetchQualifyingAttendanceCourseIds } from './attendance-completion.helper';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

type DbLike = Prisma.TransactionClient | PrismaService;

export type CourseCompletionFailureReason =
  | 'COURSE_NOT_FOUND'
  | 'NOT_ENROLLED'
  | 'INACTIVE_USER'
  | 'LESSONS_INCOMPLETE'
  | 'HOMEWORK_INCOMPLETE'
  | 'ASSESSMENTS_INCOMPLETE'
  | 'ATTENDANCE_INCOMPLETE';

export interface CourseCompletionEvaluation {
  eligible: boolean;
  reason: CourseCompletionFailureReason | null;
  completedLessons: number;
  totalLessons: number;
}

@Injectable()
export class CourseCompletionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CourseCompletionService.name);
  private recoveryTimer?: NodeJS.Timeout;
  private recovering = false;
  private shuttingDown = false;
  private inFlightRecovery: Promise<unknown> | null = null;

  constructor(
    @Optional()
    private readonly snapshots?: CertificateSnapshotService,
    @Optional()
    private readonly db?: PrismaService,
  ) {}

  onModuleInit() {
    if (
      !this.db ||
      process.env.NODE_ENV === 'test' ||
      process.env.ATTENDANCE_COMPLETION_RECOVERY_ENABLED === 'false'
    ) {
      return;
    }
    this.recoveryTimer = setInterval(
      () =>
        void this.recoverPendingAttendanceCompletions().catch((error) =>
          this.logger.error('Attendance completion recovery failed', error),
        ),
      60_000,
    );
    this.recoveryTimer.unref();
  }

  async onModuleDestroy() {
    this.shuttingDown = true;
    if (this.recoveryTimer) {
      clearInterval(this.recoveryTimer);
      this.recoveryTimer = undefined;
    }
    if (this.inFlightRecovery) {
      await this.inFlightRecovery.catch(() => undefined);
    }
  }

  async recoverPendingAttendanceCompletions(limit = 50): Promise<{
    scanned: number;
    reconciled: number;
    failed: number;
  }> {
    if (!this.db || this.shuttingDown || this.recovering) {
      return { scanned: 0, reconciled: 0, failed: 0 };
    }
    this.recovering = true;
    const run = async () => {
      const assetsByCourse = new Map<
        string,
        PreparedCertificateAssets | undefined
      >();
      const failedCourses = new Set<string>();
      const seenEnrollmentIds = new Set<string>();
      let scanned = 0;
      let reconciled = 0;
      let failed = 0;

      for (let sweep = 0; sweep < 10; sweep += 1) {
        if (this.shuttingDown) break;
        const excludedCoursesSql = failedCourses.size
          ? Prisma.sql`AND c."id" NOT IN (${Prisma.join([...failedCourses])})`
          : Prisma.empty;
        const excludedEnrollmentsSql = seenEnrollmentIds.size
          ? Prisma.sql`AND e."id" NOT IN (${Prisma.join([...seenEnrollmentIds])})`
          : Prisma.empty;
        const pending = await this.db!.$queryRaw<
          Array<{ enrollmentId: string; courseId: string }>
        >`
          SELECT e."id" AS "enrollmentId", e."courseId" AS "courseId"
          FROM "Enrollment" e
          JOIN "Course" c ON c."id" = e."courseId"
          JOIN "User" u ON u."id" = e."userId"
          JOIN "Membership" m ON m."userId" = u."id"
            AND m."organizationId" = ${ACADEMIC_ORGANIZATION_ID}
            AND m."active" = TRUE
          WHERE e."status" = 'ACTIVE'
            AND u."active" = TRUE
            AND c."organizationId" = ${ACADEMIC_ORGANIZATION_ID}
            AND c."status" = 'PUBLISHED'
            AND c."deliveryMode" = 'OFFLINE'
            AND c."requireAttendanceForCompletion" = TRUE
            AND c."certificationEnabled" = TRUE
            ${excludedCoursesSql}
            ${excludedEnrollmentsSql}
            AND NOT EXISTS (
              SELECT 1 FROM "Certificate" cert
              WHERE cert."organizationId" = ${ACADEMIC_ORGANIZATION_ID}
                AND cert."userId" = e."userId"
                AND cert."courseId" = e."courseId"
            )
            AND EXISTS (
              SELECT 1 FROM "OfflineAttendance" oa
              JOIN "OfflineSession" os ON os."id" = oa."sessionId"
              WHERE os."courseId" = e."courseId"
                AND os."status" <> 'CANCELLED'
                AND oa."userId" = e."userId"
                AND oa."status" <> 'CANCELLED'
                AND (
                  (os."requireCheckOut" = TRUE AND oa."status" = 'CHECKED_OUT')
                  OR (os."requireCheckOut" = FALSE AND oa."status" IN ('CHECKED_IN', 'CHECKED_OUT'))
                )
                AND (os."requireLearnerSignature" = FALSE OR oa."learnerSignatureKey" IS NOT NULL)
            )
          ORDER BY e."updatedAt" ASC
          LIMIT ${limit}
        `;
        if (!pending.length) {
          break;
        }
        scanned += pending.length;
        for (const row of pending) {
          seenEnrollmentIds.add(row.enrollmentId);
        }
        for (const courseId of new Set(pending.map((row) => row.courseId))) {
          if (assetsByCourse.has(courseId) || failedCourses.has(courseId)) {
            continue;
          }
          try {
            assetsByCourse.set(
              courseId,
              await this.prepareCertificateAssets(courseId),
            );
          } catch (error) {
            failedCourses.add(courseId);
            this.logger.warn(
              `Failed staging certificate assets during recovery for course=${courseId}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        let sweepFailed = 0;
        for (const row of pending) {
          if (this.shuttingDown) break;
          if (failedCourses.has(row.courseId)) {
            failed += 1;
            sweepFailed += 1;
            continue;
          }
          try {
            await this.db!.$transaction((tx) =>
              this.reconcileEnrollment(
                tx,
                row.enrollmentId,
                assetsByCourse.get(row.courseId),
              ),
            );
            reconciled += 1;
          } catch (error) {
            failed += 1;
            sweepFailed += 1;
            this.logger.warn(
              `Failed recovering completion for enrollment=${row.enrollmentId}: ${error instanceof Error ? error.message : String(error)}`,
            );
          }
        }
        if (pending.length < limit || sweepFailed === 0) {
          break;
        }
      }
      return { scanned, reconciled, failed };
    };
    const promise = run().finally(() => {
      this.recovering = false;
      this.inFlightRecovery = null;
    });
    this.inFlightRecovery = promise;
    return promise;
  }

  async prepareCertificateAssets(
    courseId: string,
  ): Promise<PreparedCertificateAssets | undefined> {
    return this.snapshots?.prepareForCourseId(courseId);
  }

  private async hasQualifyingAttendance(
    db: DbLike,
    userId: string,
    courseId: string,
  ): Promise<boolean> {
    const ids = await fetchQualifyingAttendanceCourseIds(db, userId, [courseId]);
    return ids.has(courseId);
  }

  async evaluateCourseCompletion(
    db: DbLike,
    userId: string,
    courseId: string,
  ): Promise<CourseCompletionEvaluation> {
    const course = await db.course.findFirst({
      where: {
        id: courseId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        status: 'PUBLISHED',
      },
      select: {
        id: true,
        homeworkEnabled: true,
        deliveryMode: true,
        requireAttendanceForCompletion: true,
      },
    });
    if (!course) {
      return {
        eligible: false,
        reason: 'COURSE_NOT_FOUND',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    const [enrollment, user] = await Promise.all([
      db.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: { status: true },
      }),
      db.user.findUnique({
        where: { id: userId },
        select: {
          active: true,
          memberships: {
            where: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              active: true,
            },
            select: { id: true },
            take: 1,
          },
        },
      }),
    ]);

    if (!enrollment || enrollment.status !== 'ACTIVE') {
      return {
        eligible: false,
        reason: 'NOT_ENROLLED',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    if (!user?.active || !user.memberships.length) {
      return {
        eligible: false,
        reason: 'INACTIVE_USER',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    const [totalLessons, completedLessons] = await Promise.all([
      db.lesson.count({ where: { courseId } }),
      db.videoProgress.count({
        where: {
          userId,
          courseId,
          completed: true,
          lesson: { courseId },
        },
      }),
    ]);

    const attendanceRequired =
      course.deliveryMode === 'OFFLINE' &&
      course.requireAttendanceForCompletion;
    const lessonsIncomplete = attendanceRequired
      ? totalLessons > 0 && completedLessons < totalLessons
      : totalLessons === 0 || completedLessons < totalLessons;

    if (lessonsIncomplete) {
      return {
        eligible: false,
        reason: 'LESSONS_INCOMPLETE',
        completedLessons,
        totalLessons,
      };
    }

    if (course.homeworkEnabled) {
      const requiredAssignments = await db.homeworkAssignment.findMany({
        where: {
          courseId,
          status: 'PUBLISHED',
          requiredForCompletion: true,
        },
        select: { id: true },
      });
      if (requiredAssignments.length) {
        const approvedSubmissions = await db.homeworkSubmission.findMany({
          where: {
            userId,
            assignmentId: { in: requiredAssignments.map(({ id }) => id) },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        });
        if (
          new Set(approvedSubmissions.map(({ assignmentId }) => assignmentId))
            .size < requiredAssignments.length
        ) {
          return {
            eligible: false,
            reason: 'HOMEWORK_INCOMPLETE',
            completedLessons,
            totalLessons,
          };
        }
      }
    }

    const requiredAssessmentLinks = await db.courseAssessmentLink.findMany({
      where: {
        courseId,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (requiredAssessmentLinks.length) {
      const requiredAssessmentIds = [
        ...new Set(
          requiredAssessmentLinks.map(({ assessmentId }) => assessmentId),
        ),
      ];
      const passedAttempts = await db.assessmentAttempt.findMany({
        where: {
          userId,
          assessmentId: { in: requiredAssessmentIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      if (
        new Set(passedAttempts.map(({ assessmentId }) => assessmentId)).size <
        requiredAssessmentIds.length
      ) {
        return {
          eligible: false,
          reason: 'ASSESSMENTS_INCOMPLETE',
          completedLessons,
          totalLessons,
        };
      }
    }

    if (
      attendanceRequired &&
      !(await this.hasQualifyingAttendance(db, userId, courseId))
    ) {
      return {
        eligible: false,
        reason: 'ATTENDANCE_INCOMPLETE',
        completedLessons,
        totalLessons,
      };
    }

    return {
      eligible: true,
      reason: null,
      completedLessons,
      totalLessons,
    };
  }

  async reconcileEnrollmentByUserCourse(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: string,
    preparedAssets?: PreparedCertificateAssets,
  ): Promise<void> {
    const enrollment = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true, status: true },
    });
    if (!enrollment || enrollment.status !== 'ACTIVE') return;
    await this.reconcileEnrollment(tx, enrollment.id, preparedAssets);
  }

  async reconcileEnrollment(
    tx: Prisma.TransactionClient,
    enrollmentId: string,
    preparedAssets?: PreparedCertificateAssets,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "id" = ${enrollmentId} FOR UPDATE`;
    const enrollment = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            organizationId: true,
            homeworkEnabled: true,
            deliveryMode: true,
            requireAttendanceForCompletion: true,
            status: true,
            certificationEnabled: true,
            organization: { select: { modules: true } },
          },
        },
        user: {
          select: {
            id: true,
            active: true,
            memberships: {
              where: {
                organizationId: ACADEMIC_ORGANIZATION_ID,
                active: true,
              },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    if (
      !enrollment ||
      enrollment.status !== 'ACTIVE' ||
      !enrollment.user.active ||
      !enrollment.user.memberships.length ||
      enrollment.course.organizationId !== ACADEMIC_ORGANIZATION_ID
    )
      return;


    const modules: unknown = JSON.parse(enrollment.course.organization.modules);
    if (
      enrollment.course.status !== 'PUBLISHED' ||
      !enrollment.course.certificationEnabled ||
      !Array.isArray(modules) ||
      !modules.includes('certifications')
    )
      return;

    const [existingCertificate, totalLessons, completedLessons] =
      await Promise.all([
        tx.certificate.findFirst({
          where: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
          },
          select: { id: true },
        }),
        tx.lesson.count({ where: { courseId: enrollment.course.id } }),
        tx.videoProgress.count({
          where: {
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
            lesson: { courseId: enrollment.course.id },
            completed: true,
          },
        }),
      ]);
    const attendanceRequired =
      enrollment.course.deliveryMode === 'OFFLINE' &&
      enrollment.course.requireAttendanceForCompletion;
    const lessonsIncomplete = attendanceRequired
      ? totalLessons > 0 && completedLessons < totalLessons
      : totalLessons === 0 || completedLessons < totalLessons;
    if (existingCertificate || lessonsIncomplete) return;

    if (enrollment.course.homeworkEnabled) {
      const requiredAssignments = await tx.homeworkAssignment.findMany({
        where: {
          courseId: enrollment.course.id,
          status: 'PUBLISHED',
          requiredForCompletion: true,
        },
        select: { id: true },
      });
      if (requiredAssignments.length) {
        const approvedSubmissions = await tx.homeworkSubmission.findMany({
          where: {
            userId: enrollment.user.id,
            assignmentId: { in: requiredAssignments.map(({ id }) => id) },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        });
        if (
          new Set(approvedSubmissions.map(({ assignmentId }) => assignmentId))
            .size < requiredAssignments.length
        )
          return;
      }
    }

    const requiredAssessmentLinks = await tx.courseAssessmentLink.findMany({
      where: {
        courseId: enrollment.course.id,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (requiredAssessmentLinks.length) {
      const requiredAssessmentIds = [
        ...new Set(
          requiredAssessmentLinks.map(({ assessmentId }) => assessmentId),
        ),
      ];
      const passedAttempts = await tx.assessmentAttempt.findMany({
        where: {
          userId: enrollment.user.id,
          assessmentId: { in: requiredAssessmentIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      if (
        new Set(passedAttempts.map(({ assessmentId }) => assessmentId)).size <
        requiredAssessmentIds.length
      ) {
        return;
      }
    }

    if (
      attendanceRequired &&
      !(await this.hasQualifyingAttendance(
        tx,
        enrollment.user.id,
        enrollment.course.id,
      ))
    ) {
      return;
    }

    const settings = await tx.siteSettings.findUnique({
      where: { id: 'default' },
      select: { autoIssueCertificates: true },
    });
    const autoIssue = settings?.autoIssueCertificates ?? true;
    const certificateId = `academic-${enrollment.id}`;
    const created = await tx.certificate.createMany({
      data: [
        {
          id: certificateId,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId: enrollment.user.id,
          courseId: enrollment.course.id,
          courseTitle: enrollment.course.title,
          approvalStatus: autoIssue ? 'APPROVED' : 'PENDING',
          issuedAt: autoIssue ? new Date() : null,
        },
      ],
      skipDuplicates: true,
    });
    if (autoIssue && created.count > 0 && this.snapshots) {
      await this.snapshots.createSnapshotInTx(tx, certificateId, preparedAssets);
    }
  }
}
