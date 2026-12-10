import { offlineAttendanceStates } from './offline-progress';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CourseEnrollmentMode,
  CourseStatus,
  EnrollmentRequestStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paginateArray, type PaginationQuery } from '../common/pagination';
import {
  computeCourseProgress,
  computeProgramProgress,
} from './learning-progress.util';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export interface CatalogQuery extends PaginationQuery {
  type?: 'all' | 'program' | 'course';
  enrollment?: 'all' | 'enrolled' | 'available';
  q?: string;
  sort?: 'popular' | 'lessons' | 'alphabetical';
}

export interface MyCoursesQuery extends PaginationQuery {
  kind?: 'course' | 'program';
  status?: 'ALL' | 'IN_PROGRESS' | 'COMPLETED' | 'NOT_STARTED';
  q?: string;
}

function stripHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tagMatchesQuery(nameI18n: unknown, q: string): boolean {
  if (!nameI18n || typeof nameI18n !== 'object') return false;
  return Object.values(nameI18n as Record<string, unknown>).some(
    (val) => typeof val === 'string' && val.toLowerCase().includes(q),
  );
}

@Injectable()
export class LearnerCatalogService {
  constructor(private readonly db: PrismaService) {}

  async getCatalog(userId: string | null, query: CatalogQuery) {
    const type =
      query.type === 'program' || query.type === 'course' ? query.type : 'all';
    const enrollmentFilter =
      userId &&
      (query.enrollment === 'enrolled' || query.enrollment === 'available')
        ? query.enrollment
        : 'all';
    const sort =
      query.sort === 'lessons' || query.sort === 'alphabetical'
        ? query.sort
        : 'popular';
    const q = (query.q ?? '').trim().toLowerCase();

    const [programs, courses, enrollments, enrollmentRequests] =
      await Promise.all([
        this.db.learningProgram.findMany({
          where: { status: CourseStatus.PUBLISHED },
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
                  status: CourseStatus.PUBLISHED,
                },
              },
              orderBy: { order: 'asc' },
              select: {
                courseId: true,
                isRequired: true,
                course: {
                  select: {
                    _count: { select: { lessons: true, enrollments: true } },
                  },
                },
              },
            },
          },
        }),
        this.db.course.findMany({
          where: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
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
            _count: { select: { lessons: true, enrollments: true } },
            courseTags: {
              select: { tag: { select: { id: true, nameI18n: true } } },
            },
          },
        }),
        userId
          ? this.db.enrollment.findMany({
              where: { userId, status: 'ACTIVE' },
              select: { courseId: true, progress: true },
            })
          : Promise.resolve([]),
        userId
          ? this.db.enrollmentRequest.findMany({
              where: { userId },
              orderBy: { createdAt: 'desc' },
              select: { courseId: true, programId: true, status: true },
            })
          : Promise.resolve([]),
      ]);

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
          requestStatus: enrolled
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
      })
      .filter(
        (item) =>
          item.enrollmentMode !== CourseEnrollmentMode.ASSIGNED_ONLY ||
          item.enrolled,
      );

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
      })
      .filter(
        (item) =>
          item.enrollmentMode !== CourseEnrollmentMode.ASSIGNED_ONLY ||
          item.enrolled,
      );

    const allItems = [...programItems, ...courseItems];

    const matchesSearch = (item: (typeof allItems)[number]) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.code?.toLowerCase().includes(q) ?? false) ||
        stripHtml(item.description).toLowerCase().includes(q) ||
        item.tags.some((tag) => tagMatchesQuery(tag.nameI18n, q))
      );
    };

    const searchMatched = allItems.filter(matchesSearch);
    const counts = {
      all: searchMatched.length,
      program: searchMatched.filter((i) => i.kind === 'program').length,
      course: searchMatched.filter((i) => i.kind === 'course').length,
      enrolled: searchMatched.filter((i) => i.enrolled).length,
      available: searchMatched.filter((i) => !i.enrolled).length,
    };

    const filtered = searchMatched.filter((item) => {
      if (type !== 'all' && item.kind !== type) return false;
      if (enrollmentFilter === 'enrolled' && !item.enrolled) return false;
      if (enrollmentFilter === 'available' && item.enrolled) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (sort === 'alphabetical') return a.title.localeCompare(b.title);
      if (sort === 'lessons')
        return b.lessonCount - a.lessonCount || a.title.localeCompare(b.title);
      // default 'popular': programs first when type==='all', then by enrollmentCount
      if (type === 'all' && a.kind !== b.kind)
        return a.kind === 'program' ? -1 : 1;
      return (
        b.enrollmentCount - a.enrollmentCount || a.title.localeCompare(b.title)
      );
    });

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });

    return {
      items,
      pagination,
      counts,
    };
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
            course: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              status: CourseStatus.PUBLISHED,
            },
          },
          orderBy: { order: 'asc' },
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
                lessons: {
                  orderBy: { order: 'asc' },
                  select: { id: true },
                },
                _count: { select: { lessons: true, enrollments: true } },
              },
            },
          },
        },
      },
    });

    if (!program) {
      throw new NotFoundException('Learning program not found');
    }

    const courseIds = program.courses.map((item) => item.course.id);
    const [
      enrollments,
      videoProgress,
      requiredHomework,
      requiredAssessmentLinks,
    ] =
      userId && courseIds.length > 0
        ? await Promise.all([
            this.db.enrollment.findMany({
              where: { userId, status: 'ACTIVE', courseId: { in: courseIds } },
              select: { courseId: true, progress: true },
            }),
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
          ])
        : [[], [], [], []];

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
    const attendance = await offlineAttendanceStates(
      this.db,
      userId ? [userId] : [],
      courseIds,
    );
    const courses = program.courses.map((item) => {
      const course = item.course;
      const enrollment = enrollmentByCourse.get(course.id);
      const hwStats = homeworkStatsByCourse.get(course.id);
      const quizStats = assessmentStatsByCourse.get(course.id);
      const stats = computeCourseProgress({
        attendanceCompleted: attendance.get(`${userId}:${course.id}`),
        lessonIds: course.lessons.map((l) => l.id),
        completedLessonIds:
          completedLessonsByCourse.get(course.id) ?? new Set<string>(),
        enrollmentProgress: enrollment?.progress ?? 0,
        requiredHomeworkTotal: hwStats?.total ?? 0,
        requiredHomeworkApproved: hwStats?.approved ?? 0,
        requiredAssessmentsTotal: quizStats?.total ?? 0,
        requiredAssessmentsPassed: quizStats?.passed ?? 0,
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
        order: item.order,
        isRequired: item.isRequired,
        enrolled: Boolean(enrollment),
        locked,
        lockedByCourseTitle,
        progress: stats.progress,
        completed: stats.completed,
        status: stats.status,
        lessonCount: stats.lessonCount,
        completedLessonCount: stats.completedLessonCount,
        nextLessonId: stats.nextLessonId,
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
          orderBy: { createdAt: 'desc' },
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
    const program = await this.db.learningProgram.findFirst({
      where: { id: programId, status: CourseStatus.PUBLISHED },
      select: {
        id: true,
        enrollmentMode: true,
        courses: {
          where: {
            course: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              status: CourseStatus.PUBLISHED,
            },
          },
          select: { courseId: true },
        },
      },
    });

    if (!program) {
      throw new NotFoundException('Learning program not found');
    }

    if (program.enrollmentMode === CourseEnrollmentMode.ASSIGNED_ONLY) {
      throw new ForbiddenException(
        'This program is assigned-only and cannot be self-enrolled',
      );
    }

    const courseIds = program.courses.map((c) => c.courseId);

    if (program.enrollmentMode === CourseEnrollmentMode.APPROVAL_REQUIRED) {
      const existingPending = await this.db.enrollmentRequest.findFirst({
        where: {
          userId,
          programId: program.id,
          status: EnrollmentRequestStatus.PENDING,
        },
        select: { id: true },
      });
      if (!existingPending) {
        await this.db.enrollmentRequest.create({
          data: {
            userId,
            programId: program.id,
            status: EnrollmentRequestStatus.PENDING,
          },
        });
      }
      return {
        programId: program.id,
        status: 'PENDING' as const,
        totalCourses: courseIds.length,
      };
    }

    if (courseIds.length > 0) {
      await this.db.enrollment.createMany({
        data: courseIds.map((courseId) => ({
          userId,
          courseId,
          status: 'ACTIVE',
          progress: 0,
        })),
        skipDuplicates: true,
      });
    }

    return {
      programId: program.id,
      status: 'ENROLLED' as const,
      totalCourses: courseIds.length,
    };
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

    const [enrollments, programs] = await Promise.all([
      this.db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            status: CourseStatus.PUBLISHED,
          },
        },
        orderBy: { createdAt: 'desc' },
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
              lessons: { orderBy: { order: 'asc' }, select: { id: true } },
            },
          },
        },
      }),
      this.db.learningProgram.findMany({
        where: { status: CourseStatus.PUBLISHED },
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
          staged: true,
          electiveCreditsRequired: true,
          courses: {
            where: {
              course: {
                organizationId: ACADEMIC_ORGANIZATION_ID,
                status: CourseStatus.PUBLISHED,
              },
            },
            orderBy: { order: 'asc' },
            select: { courseId: true, isRequired: true },
          },
        },
      }),
    ]);

    const enrolledCourseIds = enrollments.map((e) => e.courseId);
    const [videoProgress, requiredHomework, requiredAssessmentLinks] =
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
          ])
        : [[], [], []];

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

    const attendance = await offlineAttendanceStates(
      this.db,
      [userId],
      enrollments.map((e) => e.courseId),
    );
    const courseItems = enrollments.map((enrollment) => {
      const hwStats = homeworkStatsByCourse.get(enrollment.courseId);
      const quizStats = assessmentStatsByCourse.get(enrollment.courseId);
      const stats = computeCourseProgress({
        attendanceCompleted: attendance.get(`${userId}:${enrollment.courseId}`),
        lessonIds: enrollment.course.lessons.map((l) => l.id),
        completedLessonIds:
          completedByCourse.get(enrollment.courseId) ?? new Set<string>(),
        enrollmentProgress: enrollment.progress,
        requiredHomeworkTotal: hwStats?.total ?? 0,
        requiredHomeworkApproved: hwStats?.approved ?? 0,
        requiredAssessmentsTotal: quizStats?.total ?? 0,
        requiredAssessmentsPassed: quizStats?.passed ?? 0,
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
        if (!hasAnyEnrollment) return null;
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
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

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
      programsTotal: programItems.length,
    };

    const filtered =
      statusFilter === 'ALL'
        ? searched
        : searched.filter((item) => item.status === statusFilter);

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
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
