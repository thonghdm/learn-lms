import { visibleLearningCourse } from '../enrollments/active-enrollment';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { contentSnapshot } from '../admin/courses/course-builder.helpers';
import { finalizeTemporaryMediaAssets } from '../admin/media/media-finalization.helper';
import {
  assertCourseStructureEditable,
  assertSafeCourseUrl,
  deleteAcademicLessonSafe,
  lockAcademicCourse,
} from '../courses/academic-course-lifecycle';
import {
  assertCoursePrerequisitesMet,
  getCourseLessonLockChecker,
} from '../progress/course-gate.util';

@Injectable()
export class LessonsService {
  constructor(private prisma: PrismaService) {}

  async create(data: any, actorId?: string) {
    const courseId = typeof data?.courseId === 'string' ? data.courseId : '';
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    if (!courseId || !title || title.length > 200) {
      throw new BadRequestException(
        'Valid courseId and title (1..200) are required',
      );
    }
    assertSafeCourseUrl(data?.videoUrl, 'video');
    const content =
      typeof data?.content === 'string'
        ? data.content
        : typeof data?.description === 'string'
          ? data.description
          : undefined;
    const description =
      typeof data?.description === 'string' ? data.description : undefined;
    const videoUrl =
      typeof data?.videoUrl === 'string'
        ? data.videoUrl.trim() || null
        : undefined;

    return this.prisma.$transaction(async (tx) => {
      const course = await lockAcademicCourse(tx, courseId);
      await assertCourseStructureEditable(tx, course);
      await finalizeTemporaryMediaAssets(
        tx,
        actorId,
        { texts: [content, videoUrl, description] },
        { courseId },
      );
      const maxOrder = await tx.lesson.findFirst({
        where: { courseId },
        orderBy: { order: 'desc' },
        select: { order: true },
      });
      const order = maxOrder ? maxOrder.order + 1 : 1;

      return tx.lesson.create({
        data: {
          title,
          content,
          description,
          videoUrl,
          courseId,
          order,
          contentHash: contentSnapshot({ title, description, content }).hash,
        },
      });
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

  async findOne(
    id: string,
    viewer?: { id?: string; isSystemAdmin?: boolean } | null,
  ) {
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

  async update(id: string, data: any, actorId?: string) {
    let title: string | undefined;
    if (data?.title !== undefined) {
      title = typeof data.title === 'string' ? data.title.trim() : '';
      if (!title || title.length > 200) {
        throw new BadRequestException('Lesson title must be 1..200 characters');
      }
    }
    assertSafeCourseUrl(data?.videoUrl, 'video');

    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({
        where: { id: id.toString() },
      });
      if (!lesson) {
        throw new NotFoundException('Lesson not found');
      }
      if (data?.courseId && data.courseId !== lesson.courseId) {
        throw new BadRequestException(
          'Moving a lesson across courses is not supported',
        );
      }
      const course = await lockAcademicCourse(tx, lesson.courseId);

      const safeUpdate: Prisma.LessonUpdateInput = {};
      if (title !== undefined) safeUpdate.title = title;
      if (data?.content !== undefined) safeUpdate.content = data.content;
      if (data?.description !== undefined)
        safeUpdate.description = data.description;
      if (data?.videoUrl !== undefined) {
        safeUpdate.videoUrl =
          typeof data.videoUrl === 'string'
            ? data.videoUrl.trim() || null
            : null;
      }

      const substantiveChanged =
        (safeUpdate.content !== undefined &&
          safeUpdate.content !== lesson.content) ||
        (safeUpdate.videoUrl !== undefined &&
          safeUpdate.videoUrl !== lesson.videoUrl);
      if (substantiveChanged) {
        await assertCourseStructureEditable(tx, course);
      }
      await finalizeTemporaryMediaAssets(
        tx,
        actorId,
        {
          texts: [
            typeof safeUpdate.content === 'string' ? safeUpdate.content : undefined,
            typeof safeUpdate.videoUrl === 'string' ? safeUpdate.videoUrl : undefined,
            typeof safeUpdate.description === 'string'
              ? safeUpdate.description
              : undefined,
          ],
        },
        { courseId: lesson.courseId },
      );

      const hash = contentSnapshot({
        title: (safeUpdate.title as string | undefined) ?? lesson.title,
        description:
          (safeUpdate.description as string | null | undefined) ??
          lesson.description,
        content:
          (safeUpdate.content as string | null | undefined) ?? lesson.content,
        glossaryJson: lesson.glossaryJson,
      }).hash;
      safeUpdate.contentHash = hash;
      if (hash !== lesson.contentHash) {
        safeUpdate.vectorizedAt = null;
      }

      return tx.lesson.update({
        where: { id: id.toString() },
        data: safeUpdate,
      });
    });
  }

  async remove(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({
        where: { id: id.toString() },
        select: { id: true, courseId: true },
      });
      if (!lesson) {
        throw new NotFoundException('Lesson not found');
      }
      return deleteAcademicLessonSafe(tx, lesson.courseId, lesson.id);
    });
  }
}
