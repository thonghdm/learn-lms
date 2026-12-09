import { Injectable, NotFoundException } from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paginateArray, type PaginationQuery } from '../common/pagination';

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

type LearnerCourseStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

function stripHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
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
    const type = query.type === 'program' || query.type === 'course' ? query.type : 'all';
    const enrollmentFilter =
      userId && (query.enrollment === 'enrolled' || query.enrollment === 'available')
        ? query.enrollment
        : 'all';
    const sort =
      query.sort === 'lessons' || query.sort === 'alphabetical' ? query.sort : 'popular';
    const q = (query.q ?? '').trim().toLowerCase();

    const [programs, courses, enrollments] = await Promise.all([
      this.db.learningProgram.findMany({
        where: { status: CourseStatus.PUBLISHED },
        orderBy: [{ pinned: 'desc' }, { learnerOrder: 'asc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          coverUrl: true,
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
          author: { select: { id: true, username: true } },
          _count: { select: { lessons: true, enrollments: true } },
          courseTags: {
            select: { tag: { select: { id: true, nameI18n: true } } },
          },
        },
      }),
      userId
        ? this.db.enrollment.findMany({
            where: { userId, status: 'active' },
            select: { courseId: true, progress: true },
          })
        : Promise.resolve([]),
    ]);

    const enrolledSet = new Set(enrollments.map((e) => e.courseId));

    const programItems = programs.map((program) => {
      const courseIds = program.courses.map((c) => c.courseId);
      const enrolledCount = courseIds.filter((id) => enrolledSet.has(id)).length;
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
        staged: program.staged,
        pinned: program.pinned,
        courseCount: courseIds.length,
        enrolledCourseCount: enrolledCount,
        lessonCount: totalLessons,
        enrollmentCount: maxEnrollments,
        enrolled: courseIds.length > 0 && enrolledCount > 0,
        tags: [] as Array<{ id: string; nameI18n: unknown }>,
      };
    });

    const courseItems = courses.map((course) => ({
      kind: 'course' as const,
      id: course.id,
      code: course.code,
      title: course.title,
      description: course.description,
      imageUrl: course.imageUrl,
      staged: false,
      pinned: false,
      courseCount: 1,
      enrolledCourseCount: enrolledSet.has(course.id) ? 1 : 0,
      lessonCount: course._count.lessons,
      enrollmentCount: course._count.enrollments,
      enrolled: enrolledSet.has(course.id),
      tags: course.courseTags.map(({ tag }) => ({ id: tag.id, nameI18n: tag.nameI18n })),
    }));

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
      if (sort === 'lessons') return b.lessonCount - a.lessonCount || a.title.localeCompare(b.title);
      // default 'popular': programs first when type==='all', then by enrollmentCount
      if (type === 'all' && a.kind !== b.kind) return a.kind === 'program' ? -1 : 1;
      return b.enrollmentCount - a.enrollmentCount || a.title.localeCompare(b.title);
    });

    const { items, pagination } = paginateArray(filtered, query, { defaultPageSize: 12 });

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
    const [enrollments, videoProgress] =
      userId && courseIds.length > 0
        ? await Promise.all([
            this.db.enrollment.findMany({
              where: { userId, status: 'active', courseId: { in: courseIds } },
              select: { courseId: true, progress: true },
            }),
            this.db.videoProgress.findMany({
              where: { userId, courseId: { in: courseIds }, completed: true },
              select: { courseId: true, lessonId: true },
            }),
          ])
        : [[], []];

    const enrollmentByCourse = new Map(enrollments.map((e) => [e.courseId, e]));
    const completedLessonsByCourse = new Map<string, Set<string>>();
    for (const row of videoProgress) {
      const set = completedLessonsByCourse.get(row.courseId) ?? new Set<string>();
      set.add(row.lessonId);
      completedLessonsByCourse.set(row.courseId, set);
    }

    let firstBlockingRequiredTitle: string | null = null;
    const courses = program.courses.map((item) => {
      const course = item.course;
      const enrollment = enrollmentByCourse.get(course.id);
      const completedSet = completedLessonsByCourse.get(course.id) ?? new Set<string>();
      const lessonCount = course.lessons.length;
      const completedLessonCount = course.lessons.filter((l) => completedSet.has(l.id)).length;
      const rawProgress =
        lessonCount > 0
          ? Math.round((completedLessonCount / lessonCount) * 100)
          : Math.round(enrollment?.progress ?? 0);
      const progress = Math.max(0, Math.min(100, rawProgress));
      const status: LearnerCourseStatus =
        progress >= 100 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
      const nextLessonId = course.lessons.find((l) => !completedSet.has(l.id))?.id ?? null;

      const locked = Boolean(program.staged && firstBlockingRequiredTitle !== null);
      const lockedByCourseTitle = locked ? firstBlockingRequiredTitle : null;

      if (program.staged && item.isRequired && status !== 'COMPLETED' && firstBlockingRequiredTitle === null) {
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
        progress,
        status,
        lessonCount,
        completedLessonCount,
        nextLessonId,
      };
    });

    const enrolledCourseCount = courses.filter((c) => c.enrolled).length;
    const completedCourseCount = courses.filter((c) => c.status === 'COMPLETED').length;
    const overallProgress =
      courses.length > 0
        ? Math.round((completedCourseCount / courses.length) * 100)
        : 0;

    return {
      id: program.id,
      code: program.code,
      title: program.title,
      description: program.description,
      coverUrl: program.coverUrl,
      staged: program.staged,
      electiveCreditsRequired: program.electiveCreditsRequired,
      courseCount: courses.length,
      enrolledCourseCount,
      completedCourseCount,
      enrolled: courses.length > 0 && enrolledCourseCount === courses.length,
      partiallyEnrolled: enrolledCourseCount > 0 && enrolledCourseCount < courses.length,
      progress: overallProgress,
      courses,
    };
  }

  async enrollInProgram(userId: string, programId: string) {
    const program = await this.db.learningProgram.findFirst({
      where: { id: programId, status: CourseStatus.PUBLISHED },
      select: {
        id: true,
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

    const courseIds = program.courses.map((c) => c.courseId);
    if (courseIds.length > 0) {
      await this.db.enrollment.createMany({
        data: courseIds.map((courseId) => ({
          userId,
          courseId,
          status: 'active',
          progress: 0,
        })),
        skipDuplicates: true,
      });
    }

    return {
      programId: program.id,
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
          status: 'active',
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
        orderBy: [{ pinned: 'desc' }, { learnerOrder: 'asc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          code: true,
          title: true,
          description: true,
          coverUrl: true,
          staged: true,
          courses: {
            where: {
              course: {
                organizationId: ACADEMIC_ORGANIZATION_ID,
                status: CourseStatus.PUBLISHED,
              },
            },
            orderBy: { order: 'asc' },
            select: { courseId: true },
          },
        },
      }),
    ]);

    const enrolledCourseIds = enrollments.map((e) => e.courseId);
    const videoProgress =
      enrolledCourseIds.length > 0
        ? await this.db.videoProgress.findMany({
            where: { userId, courseId: { in: enrolledCourseIds }, completed: true },
            select: { courseId: true, lessonId: true },
          })
        : [];

    const completedByCourse = new Map<string, Set<string>>();
    for (const row of videoProgress) {
      const set = completedByCourse.get(row.courseId) ?? new Set<string>();
      set.add(row.lessonId);
      completedByCourse.set(row.courseId, set);
    }

    const courseItems = enrollments.map((enrollment) => {
      const completedSet = completedByCourse.get(enrollment.courseId) ?? new Set<string>();
      const lessonCount = enrollment.course.lessons.length;
      const completedLessonCount = enrollment.course.lessons.filter((l) =>
        completedSet.has(l.id),
      ).length;
      const rawProgress =
        lessonCount > 0
          ? Math.round((completedLessonCount / lessonCount) * 100)
          : Math.round(enrollment.progress);
      const progress = Math.max(0, Math.min(100, rawProgress));
      const status: LearnerCourseStatus =
        progress >= 100 ? 'COMPLETED' : progress > 0 ? 'IN_PROGRESS' : 'NOT_STARTED';
      const nextLessonId =
        enrollment.course.lessons.find((l) => !completedSet.has(l.id))?.id ?? null;

      return {
        kind: 'course' as const,
        courseId: enrollment.courseId,
        code: enrollment.course.code,
        title: enrollment.course.title,
        imageUrl: enrollment.course.imageUrl,
        progress,
        status,
        enrolledAt: enrollment.createdAt.toISOString(),
        nextLessonId,
        lessonCount,
        completedLessonCount,
      };
    });

    const courseStatusMap = new Map(courseItems.map((c) => [c.courseId, c]));

    const programItems = programs
      .map((program) => {
        const totalCourses = program.courses.length;
        const enrolledCourses = program.courses
          .map((c) => courseStatusMap.get(c.courseId))
          .filter((item): item is NonNullable<typeof item> => Boolean(item));
        if (enrolledCourses.length === 0) return null;
        const completedCourseCount = enrolledCourses.filter((c) => c.status === 'COMPLETED').length;
        const progress =
          totalCourses > 0 ? Math.round((completedCourseCount / totalCourses) * 100) : 0;
        const status: LearnerCourseStatus =
          totalCourses > 0 && completedCourseCount >= totalCourses
            ? 'COMPLETED'
            : enrolledCourses.some((c) => c.progress > 0)
              ? 'IN_PROGRESS'
              : 'NOT_STARTED';
        return {
          kind: 'program' as const,
          programId: program.id,
          code: program.code,
          title: program.title,
          description: program.description,
          imageUrl: program.coverUrl,
          staged: program.staged,
          courseCount: totalCourses,
          completedCourseCount,
          progress,
          status,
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

    const { items, pagination } = paginateArray(filtered, query, { defaultPageSize: 12 });

    return {
      kind,
      items,
      pagination,
      counts,
    };
  }
}
