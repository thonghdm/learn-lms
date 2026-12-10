import { CourseBuilderService } from './courses/course-builder.service';
import { Db, RbacService } from '../rbac/rbac.service';
import {
  contentSnapshot,
  validateTags,
} from './courses/course-builder.helpers';
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { CreateCourseDto } from '../courses/dto/create-course.dto';
import { UpdateCourseDto } from '../courses/dto/update-course.dto';
import { courseDisplayOrder } from '../courses/course-display-order';
import { CreateLessonDto } from '../lessons/dto/create-lesson.dto';
import {
  AdminCourseSort,
  AdminCoursesQueryDto,
} from './dto/admin-courses-query.dto';

const COURSE_AUTHOR_SELECT = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

const ADMIN_COURSE_INCLUDE = {
  courseTags: { include: { tag: { select: { id: true, nameI18n: true } } } },
  author: { select: COURSE_AUTHOR_SELECT },
  _count: {
    select: {
      lessons: true,
      offlineSessions: true,
      enrollments: true,
      assignments: true,
      assignmentRules: true,
      enrollmentRequests: { where: { status: 'PENDING' as const } },
    },
  },
} as const;

function normalizeCourseCode(code?: string | null): string | null {
  if (code === undefined || code === null) return null;
  const trimmed = code.trim().toUpperCase();
  return trimmed.length ? trimmed : null;
}

function resolveCourseStatus(
  status?: CourseStatus,
  isPublished?: boolean,
  fallback: CourseStatus = CourseStatus.DRAFT,
): CourseStatus {
  if (status) return status;
  if (typeof isPublished === 'boolean') {
    return isPublished ? CourseStatus.PUBLISHED : CourseStatus.DRAFT;
  }
  return fallback;
}

function resolveCourseOrderBy(
  sort?: AdminCourseSort,
): Prisma.CourseOrderByWithRelationInput[] {
  switch (sort) {
    case 'created_desc':
      return [{ createdAt: 'desc' }, { id: 'asc' }];
    case 'title_asc':
      return [{ title: 'asc' }, { updatedAt: 'desc' }];
    case 'title_desc':
      return [{ title: 'desc' }, { updatedAt: 'desc' }];
    case 'updated_desc':
      return [{ updatedAt: 'desc' }, { createdAt: 'desc' }];
    default:
      return courseDisplayOrder;
  }
}

@Injectable()
export class AdminService {
  constructor(
    private prisma: PrismaService,
    private readonly builder: CourseBuilderService,
    private readonly rbac: RbacService,
  ) {}

  private formatAdminCourse<
    T extends {
      status: CourseStatus;
      isPublic: boolean;
      author: {
        id: string;
        username: string;
        email: string;
        firstName: string | null;
        lastName: string | null;
      };
      courseTags: { tag: { id: string; nameI18n: Prisma.JsonValue } }[];
      _count?: {
        lessons: number;
        enrollments: number;
        assignments: number;
        assignmentRules?: number;
        enrollmentRequests?: number;
      };
    },
  >(course: T) {
    const enrollments = course._count?.enrollments ?? 0;
    const assignments = course._count?.assignments ?? 0;
    const assignmentRules = course._count?.assignmentRules ?? 0;
    const pendingRequests = course._count?.enrollmentRequests ?? 0;
    return {
      ...course,
      tags: course.courseTags.map((link) => link.tag),
      instructor: course.author,
      isPublished: course.status === CourseStatus.PUBLISHED,
      canDelete:
        enrollments === 0 &&
        assignments === 0 &&
        assignmentRules === 0 &&
        pendingRequests === 0,
    };
  }

  private async ensureUniqueCourseCode(
    code: string | null,
    excludeId?: string,
  ) {
    if (!code) return;
    const existing = await this.prisma.course.findFirst({
      where: {
        code,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Course code "${code}" is already in use.`);
    }
  }

  private async buildDuplicateCourseCode(
    sourceCode: string | null,
  ): Promise<string | null> {
    if (!sourceCode) return null;
    const base = `${sourceCode.slice(0, 40)}-COPY`;
    for (let suffix = 1; suffix <= 99; suffix++) {
      const candidate = suffix === 1 ? base : `${base}-${suffix}`;
      const existing = await this.prisma.course.findUnique({
        where: { code: candidate },
        select: { id: true },
      });
      if (!existing) return candidate;
    }
    return null;
  }

  async getAllCourses(query: AdminCoursesQueryDto = {}) {
    const baseWhere: Prisma.CourseWhereInput = {
      organizationId: 'default-academic',
    };
    const where: Prisma.CourseWhereInput = { ...baseWhere };

    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.instructorId) {
      where.authorId = query.instructorId;
    }
    if (query.search) {
      where.OR = [
        { title: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    for (const key of [
      'deliveryMode',
      'enrollmentMode',
      'creationMethod',
      'primaryLanguage',
    ] as const) {
      if (query[key]) Object.assign(where, { [key]: query[key] });
    }
    if (query.tagId) where.courseTags = { some: { tagId: query.tagId } };
    const orderBy = resolveCourseOrderBy(query.sort);
    const shouldPaginate =
      query.paginated === 'true' ||
      query.page !== undefined ||
      query.pageSize !== undefined;

    if (!shouldPaginate) {
      const courses = await this.prisma.course.findMany({
        where,
        include: {
          ...ADMIN_COURSE_INCLUDE,
          lessons: { orderBy: { order: 'asc' } },
        },
        orderBy,
      });
      return courses.map((course) => this.formatAdminCourse(course));
    }

    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, query.pageSize ?? 10));
    const skip = (page - 1) * pageSize;

    const [total, items, groupedCounts] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        include: ADMIN_COURSE_INCLUDE,
        orderBy,
        skip,
        take: pageSize,
      }),
      this.prisma.course.groupBy({
        by: ['status'],
        where: baseWhere,
        _count: { _all: true },
      }),
    ]);

    const counts = { all: 0, published: 0, draft: 0, archived: 0 };
    for (const row of groupedCounts) {
      const n = row._count._all;
      counts.all += n;
      if (row.status === CourseStatus.PUBLISHED) counts.published = n;
      if (row.status === CourseStatus.DRAFT) counts.draft = n;
      if (row.status === CourseStatus.ARCHIVED) counts.archived = n;
    }

    return {
      items: items.map((course) => this.formatAdminCourse(course)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      counts,
    };
  }

  async getCourseById(id: string) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        ...ADMIN_COURSE_INCLUDE,
        lessons: { orderBy: { order: 'asc' } },
      },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return {
      ...this.formatAdminCourse(course),
      ...(await this.builder.detail(id)),
    };
  }

  async createCourse(createCourseDto: CreateCourseDto) {
    const {
      instructorId,
      isPublished,
      status: requestedStatus,
      code: rawCode,
      tagIds,
      ...courseData
    } = createCourseDto;

    const author = await this.prisma.user.findUnique({
      where: { id: instructorId },
    });
    if (!author) {
      throw new NotFoundException('Author not found');
    }

    const code = normalizeCourseCode(rawCode);
    await this.ensureUniqueCourseCode(code);

    if (
      courseData.requireAttendanceForCompletion &&
      courseData.deliveryMode !== 'OFFLINE'
    )
      throw new BadRequestException(
        'Attendance completion requires an OFFLINE course',
      );
    if (
      courseData.trainingHours != null &&
      courseData.deliveryMode !== 'OFFLINE'
    )
      throw new BadRequestException('Training hours require an OFFLINE course');
    const status = resolveCourseStatus(
      requestedStatus,
      isPublished,
      CourseStatus.DRAFT,
    );
    const course = await this.rbac.mutate(async (db) => {
      await validateTags(db, tagIds);
      const created = await db.course.create({
        data: {
          code,
          deliveryMode: courseData.deliveryMode,
          enrollmentMode: courseData.enrollmentMode,
          primaryLanguage: courseData.primaryLanguage,
          trainingHours: courseData.trainingHours,
          certificationEnabled: courseData.certificationEnabled,
          requireAttendanceForCompletion: false,
          certificateTemplateId: courseData.certificateTemplateId,
          surveyTemplateId: courseData.surveyTemplateId,
          courseTags: { create: (tagIds ?? []).map((tagId) => ({ tagId })) },
          publishedAt: status === CourseStatus.PUBLISHED ? new Date() : null,
          status,
          isPublic: status === CourseStatus.PUBLISHED,
          organizationId: 'default-academic',
          title: courseData.title.trim(),
          imageUrl: courseData.imageUrl?.trim() || null,
          description: courseData.description.trim(),
          price: courseData.price ?? 0,
          authorId: instructorId,
        },
        include: ADMIN_COURSE_INCLUDE,
      });
      await createLegacyDefaultHomeworkAssignment(db, created);
      return created;
    });

    return this.formatAdminCourse(course);
  }

  async updateCourse(id: string, updateDto: UpdateCourseDto) {
    return this.rbac.mutate(async (db) => {
      const course = await db.course.findFirst({
        where: { id, organizationId: 'default-academic' },
      });

      if (!course) {
        throw new NotFoundException('Course not found');
      }

      const {
        instructorId,
        isPublished,
        status: requestedStatus,
        code: rawCode,
        imageUrl,
        tagIds,
        deliveryMode,
        ...rest
      } = updateDto;

      if (deliveryMode !== undefined && deliveryMode !== course.deliveryMode)
        throw new BadRequestException('deliveryMode is immutable');
      if (
        rest.requireAttendanceForCompletion &&
        course.deliveryMode !== 'OFFLINE'
      )
        throw new BadRequestException(
          'Attendance completion requires an OFFLINE course',
        );
      if (rest.trainingHours != null && course.deliveryMode !== 'OFFLINE')
        throw new BadRequestException(
          'Training hours require an OFFLINE course',
        );
      const data: Prisma.CourseUpdateInput = {};
      if (rest.trainingHours !== undefined)
        data.trainingHours = rest.trainingHours;
      for (const key of [
        'enrollmentMode',
        'primaryLanguage',
        'certificationEnabled',
        'certificateTemplateId',
        'surveyTemplateId',
      ] as const) {
        if (rest[key] !== undefined) Object.assign(data, { [key]: rest[key] });
      }
      if (rest.title !== undefined) data.title = rest.title.trim();
      if (rest.description !== undefined)
        data.description = rest.description.trim();
      if (rest.price !== undefined) data.price = rest.price;
      if (imageUrl !== undefined) data.imageUrl = imageUrl.trim() || null;

      if (rawCode !== undefined) {
        const normalizedCode = normalizeCourseCode(rawCode);
        await this.ensureUniqueCourseCode(normalizedCode, id);
        data.code = normalizedCode;
      }

      if (instructorId !== undefined) {
        const author = await this.prisma.user.findUnique({
          where: { id: instructorId },
        });
        if (!author) {
          throw new NotFoundException('Author not found');
        }
        data.author = { connect: { id: instructorId } };
      }

      if (requestedStatus !== undefined || isPublished !== undefined) {
        const nextStatus = resolveCourseStatus(
          requestedStatus,
          isPublished,
          course.status,
        );
        if (
          nextStatus === CourseStatus.PUBLISHED &&
          course.status !== CourseStatus.PUBLISHED &&
          course.deliveryMode === 'ONLINE'
        ) {
          await this.assertNoEmptyChaptersForPublish(db, id);
        }
        data.status = nextStatus;
        data.isPublic = nextStatus === CourseStatus.PUBLISHED;
        if (nextStatus === CourseStatus.PUBLISHED && !course.publishedAt)
          data.publishedAt = new Date();
      }

      await validateTags(db, tagIds);
      if (tagIds !== undefined) {
        await db.courseTag.deleteMany({ where: { courseId: id } });
        data.courseTags = { create: tagIds.map((tagId) => ({ tagId })) };
      }
      const updated = await db.course.update({
        where: { id },
        data,
        include: ADMIN_COURSE_INCLUDE,
      });

      return this.formatAdminCourse(updated);
    });
  }

  private async assertNoEmptyChaptersForPublish(db: Db, courseId: string) {
    const lessons = await db.lesson.findMany({
      where: { courseId },
      select: {
        title: true,
        content: true,
        videoUrl: true,
        primaryMediaId: true,
      },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    const emptyTitles = lessons
      .filter((lesson) => {
        if (lesson.primaryMediaId || lesson.videoUrl?.trim()) return false;
        const plain = (lesson.content ?? '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .trim();
        return plain.length === 0;
      })
      .map((lesson) => lesson.title);

    if (emptyTitles.length > 0) {
      const sample = emptyTitles.slice(0, 3).join(', ');
      const suffix =
        emptyTitles.length > 3 ? ` (+${emptyTitles.length - 3})` : '';
      throw new BadRequestException(
        `Không thể xuất bản: có ${emptyTitles.length} chương chưa có tài liệu hoặc nội dung (${sample}${suffix}).`,
      );
    }
  }

  async updateCourseStatus(id: string, status: CourseStatus) {
    return this.rbac.mutate(async (db) => {
      const course = await db.course.findFirst({
        where: { id, organizationId: 'default-academic' },
      });

      if (!course) {
        throw new NotFoundException('Course not found');
      }

      if (
        status === CourseStatus.PUBLISHED &&
        course.status !== CourseStatus.PUBLISHED &&
        course.deliveryMode === 'ONLINE'
      ) {
        await this.assertNoEmptyChaptersForPublish(db, id);
      }

      const updated = await db.course.update({
        where: { id },
        data: {
          status,
          isPublic: status === CourseStatus.PUBLISHED,
          publishedAt:
            status === CourseStatus.PUBLISHED && !course.publishedAt
              ? new Date()
              : course.publishedAt,
        },
        include: ADMIN_COURSE_INCLUDE,
      });

      return this.formatAdminCourse(updated);
    });
  }

  async duplicateCourse(id: string) {
    const source = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        lessons: { orderBy: { order: 'asc' } },
      },
    });

    if (!source) {
      throw new NotFoundException('Course not found');
    }

    const copyCode = await this.buildDuplicateCourseCode(source.code);

    const duplicated = await this.prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          code: copyCode,
          status: CourseStatus.DRAFT,
          isPublic: false,
          organizationId: 'default-academic',
          title: `${source.title} (Copy)`.slice(0, 200),
          description: source.description,
          imageUrl: source.imageUrl,
          price: source.price,
          authorId: source.authorId,
          lessons: {
            create: source.lessons.map((lesson) => ({
              title: lesson.title,
              content: lesson.content,
              videoUrl: lesson.videoUrl,
              order: lesson.order,
            })),
          },
        },
        include: ADMIN_COURSE_INCLUDE,
      });
      await createLegacyDefaultHomeworkAssignment(tx, created);
      return created;
    });

    return this.formatAdminCourse(duplicated);
  }

  async deleteCourse(id: string): Promise<void> {
    return this.rbac.mutate(async (db) => {
      const course = await db.course.findFirst({
        where: { id, organizationId: 'default-academic' },
        include: {
          _count: {
            select: {
              enrollments: true,
              assignments: true,
              assignmentRules: true,
              enrollmentRequests: { where: { status: 'PENDING' } },
            },
          },
        },
      });

      if (!course) {
        throw new NotFoundException('Course not found');
      }

      if (
        course._count.enrollments > 0 ||
        course._count.assignments > 0 ||
        course._count.assignmentRules > 0 ||
        course._count.enrollmentRequests > 0
      ) {
        throw new ConflictException(
          'Cannot delete a course that already has learners or training assignments. Archive it instead to preserve learning records.',
        );
      }

      const [attachmentCount, attemptFileCount] = await Promise.all([
        db.homeworkAssignmentAttachment.count({
          where: { assignment: { courseId: id } },
        }),
        db.homeworkSubmissionAttempt.count({
          where: { submission: { assignment: { courseId: id } } },
        }),
      ]);
      if (attachmentCount || attemptFileCount)
        throw new ConflictException(
          'Delete homework files explicitly before deleting this course. Archive it instead to preserve learning records.',
        );

      await db.course.delete({
        where: { id },
      });
    });
  }

  async getAllLessons() {
    return this.prisma.lesson.findMany({
      where: { course: { organizationId: 'default-academic' } },
      include: {
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });
  }

  async createLesson(createLessonDto: CreateLessonDto) {
    const { courseId, ...lessonData } = createLessonDto;

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    // Get the next order number for lessons in this course
    const lessonsCount = await this.prisma.lesson.count({
      where: { courseId: courseId },
    });

    return this.prisma.lesson.create({
      data: {
        title: lessonData.title,
        content: lessonData.description, // Map description to content
        videoUrl: lessonData.videoUrl,
        order: lessonsCount + 1, // Auto-increment order
        courseId: courseId,
      },
      include: {
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });
  }

  async updateLesson(id: string, updateData: any) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    if (updateData.courseId) {
      const course = await this.prisma.course.findUnique({
        where: { id: updateData.courseId },
      });
      if (!course) {
        throw new NotFoundException('Course not found');
      }
    }

    const hash = contentSnapshot({ ...lesson, ...updateData }).hash;
    updateData = {
      ...updateData,
      contentHash: hash,
      ...(hash !== lesson.contentHash ? { vectorizedAt: null } : {}),
    };
    return this.prisma.lesson.update({
      where: { id },
      data: updateData,
      include: {
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });
  }

  async deleteLesson(id: string): Promise<void> {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    await this.prisma.lesson.delete({
      where: { id },
    });
  }

  async getDashboardStats() {
    const [users, courses, lessons, enrollments] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.course.count(),
      this.prisma.lesson.count(),
      this.prisma.enrollment.count(),
    ]);
    return { users, courses, lessons, enrollments };
  }
}
