import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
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
  MIN_ANONYMOUS_COHORT,
  type FeedbackPrivacyMeta,
  type FeedbackScope,
  isAnonymousCohortSuppressed,
  scopedFeedbackUserWhere,
} from './feedback-privacy';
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

      if (
        existingReview &&
        dto.anonymous !== undefined &&
        dto.anonymous !== existingReview.anonymous
      ) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: 'ANONYMITY_IMMUTABLE',
          message: 'Anonymity setting cannot be changed after initial submission',
        });
      }

      const effectiveAnonymous = existingReview
        ? existingReview.anonymous
        : Boolean(dto.anonymous);

      return tx.courseReview.upsert({
        where: { userId_courseId: { userId, courseId } },
        create: {
          courseId,
          userId,
          rating: dto.rating,
          comment: normalizedComment,
          anonymous: effectiveAnonymous,
        },
        update: {
          rating: dto.rating,
          comment: normalizedComment,
          anonymous: effectiveAnonymous,
        },
      });
    });

    return this.serializeLearnerReview(saved);
  }

  async getAdminCourseReviews(
    courseId: string,
    query: AdminCourseReviewsQueryDto,
    scope?: FeedbackScope,
  ) {
    await academicCourse(this.prisma, courseId);

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));
    const ratingFilter = query.rating;

    const rows = await this.prisma.courseReview.findMany({
      where: {
        courseId,
        user: scopedFeedbackUserWhere(scope),
      },
      select: {
        id: true,
        userId: true,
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
    });

    const identified = rows.filter((row) => !row.anonymous);
    const anonymous = rows.filter((row) => row.anonymous);
    const distinctAnonTotal = new Set(anonymous.map((row) => row.userId)).size;
    const overallAnonSuppressed = isAnonymousCohortSuppressed(distinctAnonTotal) ||
      (distinctAnonTotal > 0 && Boolean(scope?.allowedOrgUnitIds));

    const buildDistribution = (items: typeof rows) => {
      const dist: Record<'1' | '2' | '3' | '4' | '5', number> = {
        '1': 0,
        '2': 0,
        '3': 0,
        '4': 0,
        '5': 0,
      };
      for (const item of items) {
        const key = String(item.rating) as keyof typeof dist;
        if (key in dist) {
          dist[key] += 1;
        }
      }
      return dist;
    };

    const roundAverage = (items: typeof rows) => {
      if (items.length === 0) return 0;
      const sum = items.reduce((acc, item) => acc + item.rating, 0);
      return Math.round((sum / items.length) * 100) / 100;
    };

    let distributionSuppressed = false;
    let summary: {
      totalReviews: number | null;
      averageRating: number | null;
      anonymousCount: number | null;
      distribution: Record<'1' | '2' | '3' | '4' | '5', number> | null;
    };

    if (overallAnonSuppressed) {
      if (identified.length === 0) {
        distributionSuppressed = true;
        summary = {
          totalReviews: null,
          averageRating: null,
          anonymousCount: null,
          distribution: null,
        };
      } else {
        summary = {
          totalReviews: identified.length,
          averageRating: roundAverage(identified),
          anonymousCount: null,
          distribution: buildDistribution(identified),
        };
      }
    } else {
      const allVisible = [...identified, ...anonymous];
      let distribution: Record<'1' | '2' | '3' | '4' | '5', number> | null =
        buildDistribution(allVisible);

      if (distinctAnonTotal >= MIN_ANONYMOUS_COHORT) {
        for (const star of [1, 2, 3, 4, 5]) {
          const anonBucketUsers = new Set(
            anonymous
              .filter((item) => item.rating === star)
              .map((item) => item.userId),
          ).size;
          if (isAnonymousCohortSuppressed(anonBucketUsers)) {
            distributionSuppressed = true;
            distribution = null;
            break;
          }
        }
      }

      summary = {
        totalReviews: allVisible.length,
        averageRating: roundAverage(allVisible),
        anonymousCount: distinctAnonTotal,
        distribution,
      };
    }

    const filteredIdentified = (
      ratingFilter
        ? identified.filter((row) => row.rating === ratingFilter)
        : identified
    ).sort(
      (a, b) =>
        b.updatedAt.getTime() - a.updatedAt.getTime() ||
        a.id.localeCompare(b.id),
    );

    const filteredAnon = ratingFilter
      ? anonymous.filter((row) => row.rating === ratingFilter)
      : anonymous;
    const distinctFilteredAnon = new Set(
      filteredAnon.map((row) => row.userId),
    ).size;
    const listAnonymousSuppressed =
      overallAnonSuppressed ||
      distributionSuppressed || isAnonymousCohortSuppressed(distinctFilteredAnon);

    const orderedAnon = listAnonymousSuppressed
      ? []
      : [...filteredAnon].sort(
          (a, b) =>
            b.rating - a.rating ||
            (a.comment ?? '').localeCompare(b.comment ?? ''),
        );

    const visibleList = [...filteredIdentified, ...orderedAnon];
    const totalFiltered = visibleList.length;
    const pagedRows = visibleList.slice(
      (page - 1) * pageSize,
      page * pageSize,
    );

    const privacy: FeedbackPrivacyMeta = {
      minimumCohortSize: MIN_ANONYMOUS_COHORT,
      anonymousSuppressed: overallAnonSuppressed,
      listAnonymousSuppressed,
      distributionSuppressed,
      reason:
        overallAnonSuppressed ||
        listAnonymousSuppressed ||
        distributionSuppressed
          ? 'COHORT_TOO_SMALL'
          : null,
    };

    return {
      summary,
      privacy,
      items: pagedRows.map((row) =>
        row.anonymous
          ? {
              id: null,
              courseId: row.courseId,
              rating: row.rating,
              comment: null,
              anonymous: true,
              reviewer: null,
              createdAt: null,
              updatedAt: null,
            }
          : {
              id: row.id,
              courseId: row.courseId,
              rating: row.rating,
              comment: row.comment,
              anonymous: false,
              reviewer: row.user,
              createdAt: row.createdAt.toISOString(),
              updatedAt: row.updatedAt.toISOString(),
            },
      ),
      pagination: pagination(page, pageSize, totalFiltered),
    };
  }
}
