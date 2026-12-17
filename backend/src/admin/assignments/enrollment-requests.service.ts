import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseEnrollmentMode, Prisma } from '@prisma/client';
import { lockEnrollmentRequestTarget } from '../../enrollments/pending-enrollment-request';
import { ADMIN_MANUAL_REACTIVATION_MESSAGE } from '../../enrollments/enrollment-sources';
import {
  requireAcademicLearner,
  assertCourseRegistrationAllowed,
  loadPublishedCourseRegistrationMode,
} from '../../enrollments/course-registration-policy';
import {
  applyProgramCourseRegistration,
  loadPublishedProgramForRegistration,
} from '../../enrollments/program-registration';
import { PrismaService } from '../../prisma/prisma.service';
import { reviewScope } from './review-scope';
import { RbacService, SessionActor } from '../../rbac/rbac.service';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import { RequestsQueryDto, ReviewRequestDto } from './assignment.dto';
import { EnrollmentTargetsService } from './enrollment-targets.service';
const include = {
  user: { select: userSummary },
  reviewer: { select: userSummary },
  course: { select: { id: true, title: true } },
  program: { select: { id: true, title: true } },
} as const;
@Injectable()
export class EnrollmentRequestsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}
  async list(actorId: string, query: RequestsQueryDto) {
    const { page = 1, pageSize = 10, search, status } = query;
    const where: Prisma.EnrollmentRequestWhereInput = {
      ...(await reviewScope(this.db, actorId, 'view')),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  {
                    user: {
                      username: { contains: search, mode: 'insensitive' },
                    },
                  },
                  {
                    user: { email: { contains: search, mode: 'insensitive' } },
                  },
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
                ],
              },
            ],
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.db.enrollmentRequest.findMany({
        where,
        include,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.enrollmentRequest.count({ where }),
    ]);
    return { items, pagination: pagination(page, pageSize, total) };
  }
  review(
    actor: SessionActor,
    id: string,
    approve: boolean,
    dto: ReviewRequestDto,
  ) {
    return this.rbac.mutateAcademicAny(
      actor,
      [
        { module: 'enrollment_management', action: 'update' },
        { module: 'course_assignment', action: 'update' },
      ],
      async (db) => {
        const actorId = actor.id;
        const scope = await reviewScope(db, actorId, 'update');
        const request = await db.enrollmentRequest.findFirst({
          where: { id, ...scope },
        });
        if (!request)
          throw new NotFoundException('Enrollment request not found');
        if (request.status !== 'PENDING')
          throw new ConflictException('Request already reviewed');
        if (approve) await requireAcademicLearner(db, request.userId);
        const courses = await this.targets.courses(
          db,
          request.courseId,
          request.programId,
        );
        if (request.programId) {
          await lockEnrollmentRequestTarget(db, request.userId, {
            programId: request.programId,
          });
          if (approve) {
            const program = await loadPublishedProgramForRegistration(
              db,
              request.programId,
            );
            if (program.enrollmentMode === CourseEnrollmentMode.ASSIGNED_ONLY)
              throw new ForbiddenException(
                'This program requires an assignment',
              );
            await applyProgramCourseRegistration(
              db,
              request.userId,
              program.courses,
              async (courseIds) => {
                await this.targets.enrollApproved(
                  db,
                  request.userId,
                  courseIds,
                  program.id,
                  request.id,
                  actorId,
                );
              },
            );
          }
        } else if (request.courseId) {
          if (approve)
            assertCourseRegistrationAllowed(
              await loadPublishedCourseRegistrationMode(db, request.courseId),
            );
          await lockEnrollmentRequestTarget(db, request.userId, {
            courseId: request.courseId,
          });
          if (approve) {
            const existingEnrollment = await db.enrollment.findUnique({
              where: {
                userId_courseId: {
                  userId: request.userId,
                  courseId: request.courseId,
                },
              },
              select: { status: true, cancellationReason: true },
            });
            if (
              existingEnrollment?.status === 'CANCELLED' &&
              existingEnrollment.cancellationReason === 'ADMIN_MANUAL'
            ) {
              throw new ConflictException(ADMIN_MANUAL_REACTIVATION_MESSAGE);
            }
          }
        }
        const reviewed = await db.enrollmentRequest.update({
          where: { id },
          data: {
            status: approve ? 'APPROVED' : 'REJECTED',
            reviewedById: actorId,
            reviewedAt: new Date(),
            reviewNote: dto.reviewNote,
          },
          include,
        });
        if (approve && request.courseId) {
          await this.targets.enrollApproved(
            db,
            request.userId,
            courses,
            undefined,
            request.id,
            actorId,
          );
        }
        return reviewed;
      },
    );
  }
}
