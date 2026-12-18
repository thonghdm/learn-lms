import { assignmentAudience, mandatoryCourseIds } from '../enrollments/mandatory-course';
import { visibleLearningCourse } from '../enrollments/active-enrollment';
import { requireAcademicLearner } from '../enrollments/course-registration-policy';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CourseEnrollmentMode,
  CourseStatus,
  EnrollmentRequestStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { selectCatalogPage } from './catalog-page';
import { courseDisplayOrder } from '../courses/course-display-order';
import { ensurePendingEnrollmentRequest, lockEnrollmentRequestTarget } from '../enrollments/pending-enrollment-request';
import { applyProgramCourseRegistration, loadPublishedProgramForRegistration } from '../enrollments/program-registration';
import { paginateArray, type PaginationQuery } from '../common/pagination';
import {
  computeCourseProgress,
  computeProgramProgress,
} from './learning-progress.util';
import { fetchQualifyingAttendanceCourseIds } from '../progress/attendance-completion.helper';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export interface CatalogQuery extends PaginationQuery {
  type?: 'all' | 'program' | 'course';
  enrollment?: 'all' | 'enrolled' | 'available';
  q?: string;
  sort?: 'display_order' | 'popular' | 'lessons' | 'alphabetical';
}

export interface MyCoursesQuery extends PaginationQuery {
  kind?: 'course' | 'program';
  status?: 'ALL' | 'IN_PROGRESS' | 'COMPLETED' | 'NOT_STARTED';
  q?: string;
}

@Injectable()
export class LearnerCatalogService {
  constructor(private readonly db: PrismaService) {}

  async getCatalog(userId: string | null, query: CatalogQuery) {
    return this.db.$transaction(async (db) => {
      const { keys, counts, pagination } = await selectCatalogPage(db, userId, query);
      const courseIds = keys.filter(({ kind }) => kind === 'course').map(({ id }) => id);
      const programIds = keys.filter(({ kind }) => kind === 'program').map(({ id }) => id);
      if (!keys.length) return { items: [], counts, pagination };

      const [programs, courses] = await Promise.all([
        db.learningProgram.findMany({
          where: { id: { in: programIds }, status: CourseStatus.PUBLISHED },
          orderBy: [
            { pinned: 'desc' },
            { learnerOrder: 'asc' },
            { updatedAt: 'desc' },
          ],
          select: {
            id: true,
            code: true,
            title: true,
            description: true,
            coverUrl: true,
            enrollmentMode: true,
            staged: true,
            pinned: true,
            learnerOrder: true,
            courses: {
              where: {
                course: {
                  organizationId: ACADEMIC_ORGANIZATION_ID,
                  isPublic: true,
                  status: CourseStatus.PUBLISHED,
                },
              },
              orderBy: { order: 'asc' },
              select: {
                courseId: true,
                isRequired: true,
                course: {
                  select: {
                    _count: { select: { lessons: true, enrollments: { where: { status: 'ACTIVE' } } } },
                  },
                },
              },
            },
          },
        }),
        db.course.findMany({
          where: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            id: { in: courseIds },
            isPublic: true,
            status: CourseStatus.PUBLISHED,
          },
          select: {
            id: true,
            code: true,
            title: true,
            description: true,
            imageUrl: true,
            enrollmentMode: true,
            author: { select: { id: true, username: true } },
            _count: { select: { lessons: true, enrollments: { where: { status: 'ACTIVE' } } } },
            courseTags: {
              select: { tag: { select: { id: true, nameI18n: true } } },
            },
          },
        }),
      ]);

      const relatedCourseIds = [...new Set([...courseIds, ...programs.flatMap((program) => program.courses.map(({ courseId }) => courseId))])];
      const [enrollments, enrollmentRequests] = userId
        ? await Promise.all([
          db.enrollment.findMany({
            where: { userId, status: 'ACTIVE', courseId: { in: relatedCourseIds } },
            select: { courseId: true },
          }),
          db.enrollmentRequest.findMany({
            where: { userId, OR: [{ courseId: { in: courseIds } }, { programId: { in: programIds } }] },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: { courseId: true, programId: true, status: true },
          }),
        ])
        : [[], []];

      const enrolledSet = new Set(enrollments.map((e) => e.courseId));
      const requestByCourse = new Map<string, EnrollmentRequestStatus>();
      const requestByProgram = new Map<string, EnrollmentRequestStatus>();
      for (const req of enrollmentRequests) {
        if (req.courseId && !requestByCourse.has(req.courseId)) {
          requestByCourse.set(req.courseId, req.status);
        }
        if (req.programId && !requestByProgram.has(req.programId)) {
          requestByProgram.set(req.programId, req.status);
        }
      }

      const programItems = programs
        .map((program) => {
          const courseIds = program.courses.map((c) => c.courseId);
          const enrolledCount = courseIds.filter((id) =>
            enrolledSet.has(id),
          ).length;
          const enrolled = courseIds.length > 0 && enrolledCount > 0;
          const totalLessons = program.courses.reduce(
            (sum, item) => sum + item.course._count.lessons,
            0,
          );
          const maxEnrollments = program.courses.reduce(
            (max, item) => Math.max(max, item.course._count.enrollments),
            0,
          );
          return {
            kind: 'program' as const,
            id: program.id,
            code: program.code,
            title: program.title,
            description: program.description,
            imageUrl: program.coverUrl,
            enrollmentMode: program.enrollmentMode,
            requestStatus: enrolled && enrolledCount === courseIds.length
              ? null
              : (requestByProgram.get(program.id) ?? null),
            staged: program.staged,
            pinned: program.pinned,
            courseCount: courseIds.length,
            enrolledCourseCount: enrolledCount,
            lessonCount: totalLessons,
            enrollmentCount: maxEnrollments,
            enrolled,
            tags: [] as Array<{ id: string; nameI18n: unknown }>,
          };
        });

      const courseItems = courses
        .map((course) => {
          const enrolled = enrolledSet.has(course.id);
          return {
            kind: 'course' as const,
            id: course.id,
            code: course.code,
            title: course.title,
            description: course.description,
            imageUrl: course.imageUrl,
            enrollmentMode: course.enrollmentMode,
            requestStatus: enrolled
              ? null
              : (requestByCourse.get(course.id) ?? null),
            staged: false,
            pinned: false,
            courseCount: 1,
            enrolledCourseCount: enrolled ? 1 : 0,
            lessonCount: course._count.lessons,
            enrollmentCount: course._count.enrollments,
            enrolled,
            tags: course.courseTags.map(({ tag }) => ({
              id: tag.id,
              nameI18n: tag.nameI18n,
            })),
          };
        });

      const programsById = new Map(programItems.map((item) => [item.id, item]));
      const coursesById = new Map(courseItems.map((item) => [item.id, item]));
      const items = keys.flatMap(({ id, kind }) => {
        const item = (kind === 'program' ? programsById : coursesById).get(id);
        return item ? [item] : [];
      });
      return { items, counts, pagination };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  }

  async getProgramDetail(programId: string, userId: string | null) {
    const program = await this.db.learningProgram.findFirst({
      where: { id: programId, status: CourseStatus.PUBLISHED },
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        coverUrl: true,
        enrollmentMode: true,
        staged: true,
        electiveCreditsRequired: true,
        courses: {
          where: {
            course: visibleLearningCourse(userId),
          },
          orderBy: [{ order: 'asc' }, { courseId: 'asc' }],
          select: {
            order: true,
            isRequired: true,
            course: {
              select: {
                id: true,
                code: true,
                title: true,
                description: true,
                imageUrl: true,
                enrollmentMode: true,
                deliveryMode: true,
                requireAttendanceForCompletion: true,
                lessons: {
                  orderBy: { order: 'asc' },
                  select: { id: true },
                },
              },
            },
          },
        },
      },
    });

    if (!program) {
      throw new NotFoundException('Learning program not found');
    }

    const visibleIds = program.courses.map((item) => item.course.id);
    const enrollments = userId && visibleIds.length
      ? await this.db.enrollment.findMany({
          where: { userId, status: 'ACTIVE', courseId: { in: visibleIds } },
          select: { courseId: true, progress: true },
        })
      : [];
    const pending = userId && visibleIds.length
      ? await this.db.enrollmentRequest.findMany({
          where: { userId, courseId: { in: visibleIds }, status: 'PENDING' },
          select: { courseId: true },
        })
      : [];
    const pendingIds = new Set(pending.map(({ courseId }) => courseId));
    const courseIds = enrollments.map(({ courseId }) => courseId);
    const [
      videoProgress,
      requiredHomework,
      requiredAssessmentLinks,
      attendedCourseIds,
    ] =
      userId && courseIds.length > 0
        ? await Promise.all([
            this.db.videoProgress.findMany({
              where: { userId, courseId: { in: courseIds }, completed: true },
              select: { courseId: true, lessonId: true },
            }),
            this.db.homeworkAssignment.findMany({
              where: {
                courseId: { in: courseIds },
                status: 'PUBLISHED',
                requiredForCompletion: true,
              },
              select: {
                id: true,
                courseId: true,
                submissions: {
                  where: { userId, currentStatus: 'APPROVED' },
                  select: { id: true },
                },
              },
            }),
            this.db.courseAssessmentLink.findMany({
              where: {
                courseId: { in: courseIds },
                requiredForCompletion: true,
                assessment: { status: 'PUBLISHED' },
              },
              select: { courseId: true, assessmentId: true },
            }),
            fetchQualifyingAttendanceCourseIds(this.db, userId, courseIds),
          ])
        : [[], [], [], new Set<string>()];

    const requiredAssessmentIds = [
      ...new Set(requiredAssessmentLinks.map((l) => l.assessmentId)),
    ];
    const passedAssessments =
      userId && requiredAssessmentIds.length > 0
        ? await this.db.assessmentAttempt.findMany({
            where: {
              userId,
              assessmentId: { in: requiredAssessmentIds },
              passed: true,
            },
            select: { assessmentId: true },
          })
        : [];
    const passedAssessmentSet = new Set(
      passedAssessments.map((a) => a.assessmentId),
    );
    const assessmentStatsByCourse = this.groupAssessmentStats(
      requiredAssessmentLinks,
      passedAssessmentSet,
    );

    const enrollmentByCourse = new Map(enrollments.map((e) => [e.courseId, e]));
    const completedLessonsByCourse = new Map<string, Set<string>>();
    for (const row of videoProgress) {
      const set =
        completedLessonsByCourse.get(row.courseId) ?? new Set<string>();
      set.add(row.lessonId);
      completedLessonsByCourse.set(row.courseId, set);
    }
    const homeworkStatsByCourse = this.groupHomeworkStats(requiredHomework);

    let firstBlockingRequiredTitle: string | null = null;
    const courses = program.courses.map((item) => {
      const course = item.course;
      const enrollment = enrollmentByCourse.get(course.id);
      const hwStats = homeworkStatsByCourse.get(course.id);
      const quizStats = assessmentStatsByCourse.get(course.id);
      const stats = computeCourseProgress({
        lessonIds: course.lessons.map((l) => l.id),
        completedLessonIds:
          completedLessonsByCourse.get(course.id) ?? new Set<string>(),
        enrollmentProgress: enrollment?.progress ?? 0,
        requiredHomeworkTotal: hwStats?.total ?? 0,
        requiredHomeworkApproved: hwStats?.approved ?? 0,
        requiredAssessmentsTotal: quizStats?.total ?? 0,
        requiredAssessmentsPassed: quizStats?.passed ?? 0,
        requireAttendance:
          course.deliveryMode === 'OFFLINE' &&
          course.requireAttendanceForCompletion,
        attendanceCompleted: attendedCourseIds.has(course.id),
      });

      const locked = Boolean(
        program.staged &&
        !stats.completed &&
        firstBlockingRequiredTitle !== null,
      );
      const lockedByCourseTitle = locked ? firstBlockingRequiredTitle : null;

      if (
        program.staged &&
        item.isRequired &&
        !stats.completed &&
        firstBlockingRequiredTitle === null
      ) {
        firstBlockingRequiredTitle = course.title;
      }

      return {
        courseId: course.id,
        code: course.code,
        title: course.title,
        description: course.description,
        imageUrl: course.imageUrl,
        enrollmentMode: course.enrollmentMode,
        order: item.order,
        isRequired: item.isRequired,
        enrolled: Boolean(enrollment),
        pendingApproval: !enrollment && course.enrollmentMode === 'APPROVAL_REQUIRED' && pendingIds.has(course.id),
        locked,
        lockedByCourseTitle,
        progress: stats.progress,
        completed: stats.completed,
        status: stats.status,
        lessonCount: stats.lessonCount,
        completedLessonCount: stats.completedLessonCount,
        nextLessonId: enrollment && !locked ? stats.nextLessonId : null,
      };
    });

    const enrolledCourseCount = courses.filter((c) => c.enrolled).length;
    const completedCourseCount = courses.filter((c) => c.completed).length;
    const completion = computeProgramProgress(
      courses,
      program.electiveCreditsRequired,
    );

    const latestRequest = userId
      ? await this.db.enrollmentRequest.findFirst({
          where: { userId, programId: program.id },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: { status: true },
        })
      : null;

    const enrolled =
      courses.length > 0 && enrolledCourseCount === courses.length;

    return {
      id: program.id,
      code: program.code,
      title: program.title,
      description: program.description,
      coverUrl: program.coverUrl,
      enrollmentMode: program.enrollmentMode,
      requestStatus: enrolled ? null : (latestRequest?.status ?? null),
      staged: program.staged,
      electiveCreditsRequired: program.electiveCreditsRequired,
      courseCount: courses.length,
      enrolledCourseCount,
      completedCourseCount,
      enrolled,
      partiallyEnrolled:
        enrolledCourseCount > 0 && enrolledCourseCount < courses.length,
      progress: completion.progress,
      completed: completion.completed,
      status: completion.status,
      completion,
      courses,
    };
  }

  async enrollInProgram(userId: string, programId: string) {
    return this.db.$transaction(async (db) => {
      await requireAcademicLearner(db, userId);
      await lockEnrollmentRequestTarget(db, userId, { programId });
      const program = await loadPublishedProgramForRegistration(db, programId);
      if (program.enrollmentMode === CourseEnrollmentMode.ASSIGNED_ONLY) {
        throw new ForbiddenException('This program is assigned-only and cannot be self-enrolled');
      }

      const result = { programId, totalCourses: program.courses.length };
      if (program.enrollmentMode === CourseEnrollmentMode.APPROVAL_REQUIRED) {
        const approved = await db.enrollmentRequest.findFirst({
          where: { userId, programId, status: EnrollmentRequestStatus.APPROVED },
          select: { id: true },
        });
        if (!approved) {
          await ensurePendingEnrollmentRequest(db, userId, { programId });
          return { ...result, status: 'PENDING' as const };
        }
      }

      await applyProgramCourseRegistration(db, userId, program.courses);
      const enrolledCourseCount = await db.enrollment.count({
        where: { userId, status: 'ACTIVE', courseId: { in: program.courses.map(({ courseId }) => courseId) } },
      });
      return { ...result, status: 'ENROLLED' as const, enrolledCourseCount };
    });
  }

  async getMyCourses(userId: string, query: MyCoursesQuery) {
    const kind = query.kind === 'program' ? 'program' : 'course';
    const statusFilter =
      query.status === 'IN_PROGRESS' ||
      query.status === 'COMPLETED' ||
      query.status === 'NOT_STARTED'
        ? query.status
        : 'ALL';
    const q = (query.q ?? '').trim().toLowerCase();

    const audience = await assignmentAudience(this.db, userId);
    const pending = { userId, status: EnrollmentRequestStatus.PENDING };
    const visible = visibleLearningCourse(userId);
    const pendingCourse = {
      ...visible,
      enrollmentMode: CourseEnrollmentMode.APPROVAL_REQUIRED,
      enrollmentRequests: { some: pending },
    };
    const programWhere: Prisma.LearningProgramWhereInput = {
      status: CourseStatus.PUBLISHED,
      OR: [
        { courses: { some: { course: {
          ...visible,
          enrollments: { some: { userId, status: 'ACTIVE' } },
        } } } },
        { enrollmentRequests: { some: pending } },
        { assignmentRules: { some: audience } },
        {
          enrollmentRequests: { some: { userId, status: 'APPROVED' } },
          courses: {
            some: {
              course: { OR: [pendingCourse, { ...visible, enrollmentMode: 'ASSIGNED_ONLY' }] },
            },
          },
        },
      ],
    };
    const [enrollments, programs, programCount] = await Promise.all([
      this.db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: visibleLearningCourse(userId),
        },
        orderBy: courseDisplayOrder.map((order) => ({ course: order })),
        select: {
          courseId: true,
          progress: true,
          createdAt: true,
          course: {
            select: {
              id: true,
              code: true,
              title: true,
              imageUrl: true,
              deliveryMode: true,
              requireAttendanceForCompletion: true,
              lessons: { orderBy: { order: 'asc' }, select: { id: true } },
            },
          },
        },
      }),
      kind === 'course' ? [] : this.db.learningProgram.findMany({
        where: programWhere,
        orderBy: [
          { pinned: 'desc' },
          { learnerOrder: 'asc' },
          { updatedAt: 'desc' },
          { id: 'asc' },
        ],
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          coverUrl: true,
          staged: true,
          electiveCreditsRequired: true,
          enrollmentRequests: { where: pending, select: { id: true }, take: 1 },
          assignmentRules: { where: { ...audience, policy: 'SELF_ENROLL' }, select: { id: true }, take: 1 },
          enrollmentMode: true,
          courses: {
            where: {
              course: visibleLearningCourse(userId),
            },
            orderBy: { order: 'asc' },
            select: {
              courseId: true,
              isRequired: true,
              course: { select: {
                enrollmentMode: true,
                enrollmentRequests: { where: pending, select: { id: true }, take: 1 },
              } },
            },
          },
        },
      }),
      kind === 'course' ? this.db.learningProgram.count({ where: programWhere }) : null,
    ]);

    const enrolledCourseIds = enrollments.map((e) => e.courseId);
    const [
      videoProgress,
      requiredHomework,
      requiredAssessmentLinks,
      attendedCourseIds,
    ] =
      enrolledCourseIds.length > 0
        ? await Promise.all([
            this.db.videoProgress.findMany({
              where: {
                userId,
                courseId: { in: enrolledCourseIds },
                completed: true,
              },
              select: { courseId: true, lessonId: true },
            }),
            this.db.homeworkAssignment.findMany({
              where: {
                courseId: { in: enrolledCourseIds },
                status: 'PUBLISHED',
                requiredForCompletion: true,
              },
              select: {
                id: true,
                courseId: true,
                submissions: {
                  where: { userId, currentStatus: 'APPROVED' },
                  select: { id: true },
                },
              },
            }),
            this.db.courseAssessmentLink.findMany({
              where: {
                courseId: { in: enrolledCourseIds },
                requiredForCompletion: true,
                assessment: { status: 'PUBLISHED' },
              },
              select: { courseId: true, assessmentId: true },
            }),
            fetchQualifyingAttendanceCourseIds(
              this.db,
              userId,
              enrolledCourseIds,
            ),
          ])
        : [[], [], [], new Set<string>()];

    const myRequiredAssessmentIds = [
      ...new Set(requiredAssessmentLinks.map((l) => l.assessmentId)),
    ];
    const myPassedAssessments =
      myRequiredAssessmentIds.length > 0
        ? await this.db.assessmentAttempt.findMany({
            where: {
              userId,
              assessmentId: { in: myRequiredAssessmentIds },
              passed: true,
            },
            select: { assessmentId: true },
          })
        : [];
    const myPassedAssessmentSet = new Set(
      myPassedAssessments.map((a) => a.assessmentId),
    );
    const assessmentStatsByCourse = this.groupAssessmentStats(
      requiredAssessmentLinks,
      myPassedAssessmentSet,
    );

    const completedByCourse = new Map<string, Set<string>>();
    for (const row of videoProgress) {
      const set = completedByCourse.get(row.courseId) ?? new Set<string>();
      set.add(row.lessonId);
      completedByCourse.set(row.courseId, set);
    }
    const homeworkStatsByCourse = this.groupHomeworkStats(requiredHomework);

    const courseItems = enrollments.map((enrollment) => {
      const hwStats = homeworkStatsByCourse.get(enrollment.courseId);
      const quizStats = assessmentStatsByCourse.get(enrollment.courseId);
      const stats = computeCourseProgress({
        lessonIds: enrollment.course.lessons.map((l) => l.id),
        completedLessonIds:
          completedByCourse.get(enrollment.courseId) ?? new Set<string>(),
        enrollmentProgress: enrollment.progress,
        requiredHomeworkTotal: hwStats?.total ?? 0,
        requiredHomeworkApproved: hwStats?.approved ?? 0,
        requiredAssessmentsTotal: quizStats?.total ?? 0,
        requiredAssessmentsPassed: quizStats?.passed ?? 0,
        requireAttendance:
          enrollment.course.deliveryMode === 'OFFLINE' &&
          enrollment.course.requireAttendanceForCompletion,
        attendanceCompleted: attendedCourseIds.has(enrollment.courseId),
      });

      return {
        kind: 'course' as const,
        courseId: enrollment.courseId,
        code: enrollment.course.code,
        title: enrollment.course.title,
        imageUrl: enrollment.course.imageUrl,
        progress: stats.progress,
        completed: stats.completed,
        status: stats.status,
        enrolledAt: enrollment.createdAt.toISOString(),
        nextLessonId: stats.nextLessonId,
        lessonCount: stats.lessonCount,
        completedLessonCount: stats.completedLessonCount,
      };
    });

    const courseStatusMap = new Map(courseItems.map((c) => [c.courseId, c]));

    const programItems = programs
      .map((program) => {
        const hasAnyEnrollment = program.courses.some((c) =>
          courseStatusMap.has(c.courseId),
        );
        const fullyEnrolled = hasAnyEnrollment && program.courses.every(({ courseId }) => courseStatusMap.has(courseId));
        const selfRegistration = program.assignmentRules.length > 0 && program.enrollmentMode !== 'ASSIGNED_ONLY';
        const pendingApproval = (!fullyEnrolled && program.enrollmentRequests.length > 0) ||
          program.courses.some(({ courseId, course }) =>
            !courseStatusMap.has(courseId) && course.enrollmentMode === 'APPROVAL_REQUIRED' &&
            course.enrollmentRequests.length > 0,
          );
        const entries = program.courses.map((c) => {
          const enrolled = courseStatusMap.get(c.courseId);
          return {
            isRequired: c.isRequired,
            completed: enrolled?.completed ?? false,
            progress: enrolled?.progress ?? 0,
            status: enrolled?.status ?? ('NOT_STARTED' as const),
          };
        });
        const completion = computeProgramProgress(
          entries,
          program.electiveCreditsRequired,
        );
        const completedCourseCount = entries.filter((e) => e.completed).length;

        return {
          kind: 'program' as const,
          programId: program.id,
          waiting: pendingApproval ? 'APPROVAL' as const : !hasAnyEnrollment && !selfRegistration ? 'ASSIGNMENT' as const : null,
          code: program.code,
          title: program.title,
          description: program.description,
          imageUrl: program.coverUrl,
          staged: program.staged,
          courseCount: program.courses.length,
          completedCourseCount,
          progress: completion.progress,
          completed: completion.completed,
          status: completion.status,
          completion,
        };
      });

    const activePool = kind === 'program' ? programItems : courseItems;
    const searched = activePool.filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.code?.toLowerCase().includes(q) ?? false)
      );
    });

    const counts = {
      ALL: searched.length,
      IN_PROGRESS: searched.filter((i) => i.status === 'IN_PROGRESS').length,
      COMPLETED: searched.filter((i) => i.status === 'COMPLETED').length,
      NOT_STARTED: searched.filter((i) => i.status === 'NOT_STARTED').length,
      coursesTotal: courseItems.length,
      programsTotal: programCount ?? programItems.length,
    };

    const filtered =
      statusFilter === 'ALL'
        ? searched
        : searched.filter((item) => item.status === statusFilter);

    const { items: page, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });
    const courseIds = page.flatMap((item) => item.kind === 'course' ? [item.courseId] : []);
    const [mandatory, certificates] = await Promise.all([
      mandatoryCourseIds(this.db, userId, courseIds, audience),
      courseIds.length ? this.db.certificate.findMany({
        where: {
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId,
          courseId: { in: courseIds },
          approvalStatus: 'APPROVED',
        },
        select: { courseId: true },
      }) : [],
    ]);
    const certified = new Set(certificates.map(({ courseId }) => courseId));
    const items = page.map((item) => item.kind === 'program' ? item : {
      ...item,
      mandatory: mandatory.has(item.courseId),
      hasCertificate: certified.has(item.courseId),
    });

    return {
      kind,
      items,
      pagination,
      counts,
    };
  }

  private groupAssessmentStats(
    links: Array<{ courseId: string; assessmentId: string }>,
    passedSet: Set<string>,
  ) {
    const byCourse = new Map<string, Set<string>>();
    for (const link of links) {
      const set = byCourse.get(link.courseId) ?? new Set<string>();
      set.add(link.assessmentId);
      byCourse.set(link.courseId, set);
    }
    const map = new Map<string, { total: number; passed: number }>();
    for (const [courseId, ids] of byCourse.entries()) {
      let passed = 0;
      for (const id of ids) {
        if (passedSet.has(id)) passed += 1;
      }
      map.set(courseId, { total: ids.size, passed });
    }
    return map;
  }

  private groupHomeworkStats(
    rows: Array<{ courseId: string; submissions: Array<{ id: string }> }>,
  ) {
    const map = new Map<string, { total: number; approved: number }>();
    for (const row of rows) {
      const current = map.get(row.courseId) ?? { total: 0, approved: 0 };
      current.total += 1;
      if (row.submissions.length > 0) current.approved += 1;
      map.set(row.courseId, current);
    }
    return map;
  }
}
