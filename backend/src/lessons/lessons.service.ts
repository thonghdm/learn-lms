import { visibleLearningCourse } from '../enrollments/active-enrollment';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertCoursePrerequisitesMet,
  getCourseLessonLockChecker,
} from '../progress/course-gate.util';

@Injectable()
export class LessonsService {
  constructor(private prisma: PrismaService) {}

  async create(data: any) {
    // Get the highest order for the course
    const maxOrder = await this.prisma.lesson.findFirst({
      where: { courseId: data.courseId },
      orderBy: { order: 'desc' },
      select: { order: true },
    });

    const order = maxOrder ? maxOrder.order + 1 : 1;

    return this.prisma.lesson.create({
      data: {
        ...data,
        order,
      },
    });
  }

  async findAll(
    courseId: string,
    viewer?: { id?: string; isSystemAdmin?: boolean } | null,
  ) {
    const isAdmin = viewer?.isSystemAdmin === true;
    if (!courseId && !isAdmin) {
      return [];
    }
    const lessons = await this.prisma.lesson.findMany({
      where: {
        ...(courseId ? { courseId } : {}),
        ...(isAdmin
          ? { course: { organizationId: 'default-academic' } }
          : {
              course: visibleLearningCourse(viewer?.id),
            }),
      },
      orderBy: { order: 'asc' },
    });

    if (isAdmin || !lessons.length) {
      return lessons.map((lesson) => ({
        ...lesson,
        hasVideo: Boolean(lesson.videoUrl?.trim()),
        locked: false,
      }));
    }

    const courseIds = [...new Set(lessons.map((l) => l.courseId))];
    const activeEnrollments = viewer?.id
      ? await this.prisma.enrollment.findMany({
          where: {
            userId: viewer.id,
            courseId: { in: courseIds },
            status: 'ACTIVE',
          },
          select: { courseId: true },
        })
      : [];
    const enrolledCourseIds = new Set(activeEnrollments.map((e) => e.courseId));

    const lockCheckers = new Map<string, (lessonOrder: number) => boolean>();
    if (viewer?.id) {
      await Promise.all(
        [...enrolledCourseIds].map(async (cid) => {
          lockCheckers.set(
            cid,
            await getCourseLessonLockChecker(this.prisma, viewer.id!, cid),
          );
        }),
      );
    }

    return lessons.map((lesson) => {
      const checker = lockCheckers.get(lesson.courseId);
      const locked = checker ? checker(lesson.order) : true;
      const hasVideo = Boolean(lesson.videoUrl?.trim());
      if (locked) {
        return {
          id: lesson.id,
          courseId: lesson.courseId,
          title: lesson.title,
          order: lesson.order,
          minReadMinutes: lesson.minReadMinutes,
          content: null,
          videoUrl: null,
          primaryMediaId: null,
          attachmentMediaIds: [],
          glossaryJson: [],
          hasVideo,
          locked: true,
        };
      }
      return {
        ...lesson,
        hasVideo,
        locked: false,
      };
    });
  }

  async findOne(id: string, viewer?: { id?: string; isSystemAdmin?: boolean } | null) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: id.toString() },
      include: {
        course: {
          select: {
            id: true,
            organizationId: true,
            status: true,
          },
        },
      },
    });
    const isAdmin = viewer?.isSystemAdmin === true;
    if (
      !lesson ||
      lesson.course.organizationId !== 'default-academic' ||
      (!isAdmin && lesson.course.status !== CourseStatus.PUBLISHED)
    ) {
      throw new NotFoundException('Lesson not found');
    }

    if (!isAdmin) {
      if (!viewer?.id) {
        throw new ForbiddenException(
          'Enrollment required to access lesson content',
        );
      }
      const enrollment = await this.prisma.enrollment.findUnique({
        where: {
          userId_courseId: { userId: viewer.id, courseId: lesson.courseId },
        },
        select: { status: true },
      });
      if (enrollment?.status !== 'ACTIVE') {
        throw new ForbiddenException(
          'Enrollment required to access lesson content',
        );
      }
      await assertCoursePrerequisitesMet(
        this.prisma,
        viewer.id,
        lesson.courseId,
        lesson.order,
      );
    }

    const { course: _course, ...lessonData } = lesson;
    void _course;
    return lessonData;
  }

  async update(id: string, data: any) {
    return this.prisma.lesson.update({
      where: { id: id.toString() },
      data,
    });
  }

  async remove(id: string) {
    return this.prisma.lesson.delete({
      where: { id: id.toString() },
    });
  }
}
