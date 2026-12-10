import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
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
        { course: { organizationId: 'default-academic' } },
        { programId: { not: null } },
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
      const request = await db.enrollmentRequest.findUnique({ where: { id } });
      if (!request) throw new NotFoundException('Enrollment request not found');
      if (request.status !== 'PENDING')
        throw new ConflictException('Request already reviewed');
      const courses = await this.targets.courses(
        db,
        request.courseId,
        request.programId,
      );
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
      if (approve) {
        const earliestRule = await this.targets.findEarliestDueRuleForUser(
          db,
          request.userId,
          courses,
          request.programId,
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
