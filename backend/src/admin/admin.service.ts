import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { CreateCourseDto } from '../courses/dto/create-course.dto';
import { UpdateCourseDto } from '../courses/dto/update-course.dto';
import { CreateLessonDto } from '../lessons/dto/create-lesson.dto';
import { AdminCourseSort, AdminCoursesQueryDto } from './dto/admin-courses-query.dto';
import * as bcrypt from 'bcrypt';

const COURSE_AUTHOR_SELECT = {
  id: true,
  username: true,
  email: true,
  firstName: true,
  lastName: true,
} as const;

const ADMIN_COURSE_INCLUDE = {
  author: { select: COURSE_AUTHOR_SELECT },
  _count: { select: { lessons: true, enrollments: true, assignments: true } },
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

function resolveCourseOrderBy(sort?: AdminCourseSort): Prisma.CourseOrderByWithRelationInput[] {
  switch (sort) {
    case 'created_desc':
      return [{ createdAt: 'desc' }, { id: 'asc' }];
    case 'title_asc':
      return [{ title: 'asc' }, { updatedAt: 'desc' }];
    case 'title_desc':
      return [{ title: 'desc' }, { updatedAt: 'desc' }];
    case 'updated_desc':
    default:
      return [{ updatedAt: 'desc' }, { createdAt: 'desc' }];
  }
}

@Injectable()
export class AdminService {
  constructor(private prisma: PrismaService) {}

  async getAllUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        username: true,
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async createUser(createUserDto: CreateUserDto) {
    const { email, password, role, username } = createUserDto;

    // Check if user already exists
    const userExists = await this.prisma.user.findFirst({
      where: {
        OR: [
          { email },
          { username },
        ],
      },
    });

    if (userExists) {
      throw new BadRequestException(
        'User with this email or username already exists',
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await this.prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        role: role || 'student',
        memberships: { create: { organizationId: 'default-academic', role: role === 'admin' ? 'admin' : role === 'instructor' ? 'instructor' : 'learner' } },
        username,
      },
    });

    // Remove password from response
    const { password: _, ...result } = user;
    return result;
  }

  async updateUser(id: string, updateData: any) {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (updateData.password) {
      updateData.password = await bcrypt.hash(updateData.password, 10);
    }

    return this.prisma.user.update({
      where: { id },
      data: updateData,
    });
  }

  async deleteUser(id: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    await this.prisma.user.delete({
      where: { id },
    });
  }

  private formatAdminCourse<
    T extends {
      status: CourseStatus;
      isPublic: boolean;
      author: { id: string; username: string; email: string; firstName: string | null; lastName: string | null };
      _count?: { lessons: number; enrollments: number; assignments: number };
    },
  >(course: T) {
    const enrollments = course._count?.enrollments ?? 0;
    const assignments = course._count?.assignments ?? 0;
    return {
      ...course,
      instructor: course.author,
      isPublished: course.status === CourseStatus.PUBLISHED,
      canDelete: enrollments === 0 && assignments === 0,
    };
  }

  private async ensureUniqueCourseCode(code: string | null, excludeId?: string) {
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

  private async buildDuplicateCourseCode(sourceCode: string | null): Promise<string | null> {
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
    const baseWhere: Prisma.CourseWhereInput = { organizationId: 'default-academic' };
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

    const orderBy = resolveCourseOrderBy(query.sort);
    const shouldPaginate =
      query.paginated === 'true' || query.page !== undefined || query.pageSize !== undefined;

    if (!shouldPaginate) {
      const courses = await this.prisma.course.findMany({
        where,
        include: {
          ...ADMIN_COURSE_INCLUDE,
          lessons: { orderBy: { order: 'asc' } },
        },
        orderBy,
      });
      return courses.map(course => this.formatAdminCourse(course));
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
      items: items.map(course => this.formatAdminCourse(course)),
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
        lessons: {
          orderBy: { order: 'asc' },
          select: {
            id: true,
            title: true,
            order: true,
            videoUrl: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return this.formatAdminCourse(course);
  }

  async createCourse(createCourseDto: CreateCourseDto) {
    const { instructorId, isPublished, status: requestedStatus, code: rawCode, ...courseData } =
      createCourseDto;

    const author = await this.prisma.user.findUnique({
      where: { id: instructorId },
    });
    if (!author) {
      throw new NotFoundException('Author not found');
    }

    const code = normalizeCourseCode(rawCode);
    await this.ensureUniqueCourseCode(code);

    const status = resolveCourseStatus(requestedStatus, isPublished, CourseStatus.DRAFT);
    const course = await this.prisma.course.create({
      data: {
        code,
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

    return this.formatAdminCourse(course);
  }

  async updateCourse(id: string, updateDto: UpdateCourseDto) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const { instructorId, isPublished, status: requestedStatus, code: rawCode, imageUrl, ...rest } =
      updateDto;

    const data: Prisma.CourseUpdateInput = {};
    if (rest.title !== undefined) data.title = rest.title.trim();
    if (rest.description !== undefined) data.description = rest.description.trim();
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
      const nextStatus = resolveCourseStatus(requestedStatus, isPublished, course.status);
      data.status = nextStatus;
      data.isPublic = nextStatus === CourseStatus.PUBLISHED;
    }

    const updated = await this.prisma.course.update({
      where: { id },
      data,
      include: ADMIN_COURSE_INCLUDE,
    });

    return this.formatAdminCourse(updated);
  }

  async updateCourseStatus(id: string, status: CourseStatus) {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const updated = await this.prisma.course.update({
      where: { id },
      data: {
        status,
        isPublic: status === CourseStatus.PUBLISHED,
      },
      include: ADMIN_COURSE_INCLUDE,
    });

    return this.formatAdminCourse(updated);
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

    const duplicated = await this.prisma.$transaction(async tx => {
      return tx.course.create({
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
            create: source.lessons.map(lesson => ({
              title: lesson.title,
              content: lesson.content,
              videoUrl: lesson.videoUrl,
              order: lesson.order,
            })),
          },
        },
        include: ADMIN_COURSE_INCLUDE,
      });
    });

    return this.formatAdminCourse(duplicated);
  }

  async deleteCourse(id: string): Promise<void> {
    const course = await this.prisma.course.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        _count: {
          select: { enrollments: true, assignments: true },
        },
      },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    if (course._count.enrollments > 0 || course._count.assignments > 0) {
      throw new ConflictException(
        'Cannot delete a course that already has learners or training assignments. Archive it instead to preserve learning records.',
      );
    }

    await this.prisma.course.delete({
      where: { id },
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
