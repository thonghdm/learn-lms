import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseEnrollmentMode, Prisma } from '@prisma/client';
import { lockEnrollmentRequestTarget } from '../../enrollments/pending-enrollment-request';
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
import { hasPermission, RbacService } from '../../rbac/rbac.service';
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
  async list(query: RequestsQueryDto) {
    const { page = 1, pageSize = 10, search, status } = query;
    const where: Prisma.EnrollmentRequestWhereInput = {
      OR: [
        { programId: null, course: { organizationId: 'default-academic' } },
        {
          courseId: null,
          program: {
            courses: {
              none: { course: { organizationId: { not: 'default-academic' } } },
            },
          },
        },
        { courseId: null, programId: null, status: { not: 'PENDING' } },
      ],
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
  review(actorId: string, id: string, approve: boolean, dto: ReviewRequestDto) {
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      if (!hasPermission(actor, 'course_assignment', 'update'))
        throw new ForbiddenException('Permission denied');
      const request = await db.enrollmentRequest.findUnique({ where: { id } });
      if (!request) throw new NotFoundException('Enrollment request not found');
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
            throw new ForbiddenException('This program requires an assignment');
          await applyProgramCourseRegistration(
            db,
            request.userId,
            program.courses,
            async (courseIds) => {
              const schedule = await this.targets.findEarliestDueRuleForUser(
                db,
                request.userId,
                courseIds,
                program.id,
              );
              await this.targets.enroll(
                db,
                [{ id: request.userId }],
                courseIds,
                {
                  ...schedule,
                  preserveEnrollmentStatus: true,
                },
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
        const earliestRule = await this.targets.findEarliestDueRuleForUser(
          db,
          request.userId,
          courses,
        );
        await this.targets.enroll(
          db,
          [{ id: request.userId }],
          courses,
          earliestRule ?? undefined,
        );
      }
      return reviewed;
    });
  }
}
