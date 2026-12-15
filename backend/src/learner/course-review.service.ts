import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { lockTransactionKey } from '../prisma/transaction-lock';
import {
  CourseCompletionService,
  type CourseCompletionFailureReason,
} from '../progress/course-completion.service';
import {
  academic,
  academicCourse,
  pagination,
} from '../admin/courses/course-builder.helpers';
import {
  type AdminCourseReviewsQueryDto,
  type UpsertCourseReviewDto,
} from './course-review.dto';

@Injectable()
export class CourseReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  private serializeLearnerReview(review: {
    id: string;
    courseId: string;
    rating: number;
    comment: string | null;
    anonymous: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: review.id,
      courseId: review.courseId,
      rating: review.rating,
      comment: review.comment,
      anonymous: review.anonymous,
      createdAt: review.createdAt.toISOString(),
      updatedAt: review.updatedAt.toISOString(),
    };
  }

  async getLearnerReviewState(
    userId: string,
    courseId: string,
  ): Promise<{
    eligible: boolean;
    courseCompleted: boolean;
    reason: CourseCompletionFailureReason | null;
    review: ReturnType<CourseReviewService['serializeLearnerReview']> | null;
  }> {
    const course = await this.prisma.course.findFirst({
      where: {
        id: courseId,
        organizationId: academic,
        status: 'PUBLISHED',
      },
      select: { id: true },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const [evaluation, existingReview] = await Promise.all([
      this.completion.evaluateCourseCompletion(this.prisma, userId, courseId),
      this.prisma.courseReview.findUnique({
        where: { userId_courseId: { userId, courseId } },
      }),
    ]);

    return {
      eligible: evaluation.eligible || Boolean(existingReview),
      courseCompleted: evaluation.eligible,
      reason: evaluation.reason,
      review: existingReview
        ? this.serializeLearnerReview(existingReview)
        : null,
    };
  }

  async upsertLearnerReview(
    userId: string,
    courseId: string,
    dto: UpsertCourseReviewDto,
  ) {
    const normalizedComment =
      typeof dto.comment === 'string' && dto.comment.trim()
        ? dto.comment.trim()
        : null;
    const anonymous = Boolean(dto.anonymous);

    const saved = await this.prisma.$transaction(async (tx) => {
      await lockTransactionKey(tx, 'course-review', userId, courseId);

      const course = await tx.course.findFirst({
        where: {
          id: courseId,
          organizationId: academic,
          status: 'PUBLISHED',
        },
        select: { id: true },
      });
      if (!course) {
        throw new NotFoundException('Course not found');
      }

      const [evaluation, existingReview] = await Promise.all([
        this.completion.evaluateCourseCompletion(tx, userId, courseId),
        tx.courseReview.findUnique({
          where: { userId_courseId: { userId, courseId } },
        }),
      ]);

      if (evaluation.reason === 'INACTIVE_USER') {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'INACTIVE_USER',
          message: 'Active academic account and membership required',
        });
      }

      if (!evaluation.eligible && !existingReview) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          code: 'COURSE_NOT_COMPLETED',
          message: 'Complete all course requirements before reviewing',
        });
      }

      return tx.courseReview.upsert({
        where: { userId_courseId: { userId, courseId } },
        create: {
          courseId,
          userId,
          rating: dto.rating,
          comment: normalizedComment,
          anonymous,
        },
        update: {
          rating: dto.rating,
          comment: normalizedComment,
          anonymous,
        },
      });
    });

    return this.serializeLearnerReview(saved);
  }

  async getAdminCourseReviews(
    courseId: string,
    query: AdminCourseReviewsQueryDto,
  ) {
    await academicCourse(this.prisma, courseId);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));
    const ratingFilter = query.rating;

    const listWhere: Prisma.CourseReviewWhereInput = {
      courseId,
      ...(ratingFilter ? { rating: ratingFilter } : {}),
    };

    const [aggregate, groupedByRating, anonymousCount, totalFiltered, rows] =
      await Promise.all([
        this.prisma.courseReview.aggregate({
          where: { courseId },
          _count: { _all: true },
          _avg: { rating: true },
        }),
        this.prisma.courseReview.groupBy({
          by: ['rating'],
          where: { courseId },
          _count: { _all: true },
        }),
        this.prisma.courseReview.count({
          where: { courseId, anonymous: true },
        }),
        this.prisma.courseReview.count({ where: listWhere }),
        this.prisma.courseReview.findMany({
          where: listWhere,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            courseId: true,
            rating: true,
            comment: true,
            anonymous: true,
            createdAt: true,
            updatedAt: true,
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                firstName: true,
                lastName: true,
                employeeCode: true,
              },
            },
          },
        }),
      ]);

    const distribution: Record<'1' | '2' | '3' | '4' | '5', number> = {
      '1': 0,
      '2': 0,
      '3': 0,
      '4': 0,
      '5': 0,
    };
    for (const bucket of groupedByRating) {
      const key = String(bucket.rating) as keyof typeof distribution;
      if (key in distribution) {
        distribution[key] = bucket._count._all;
      }
    }

    const totalReviews = aggregate._count._all;
    const averageRating =
      totalReviews > 0 && aggregate._avg.rating !== null
        ? Math.round(aggregate._avg.rating * 100) / 100
        : 0;

    return {
      summary: {
        totalReviews,
        averageRating,
        anonymousCount,
        distribution,
      },
      items: rows.map((row) => ({
        id: row.id,
        courseId: row.courseId,
        rating: row.rating,
        comment: row.comment,
        anonymous: row.anonymous,
        reviewer: row.anonymous ? null : row.user,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      })),
      pagination: pagination(page, pageSize, totalFiltered),
    };
  }
}
