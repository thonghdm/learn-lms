import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';

export async function lockAcademicCourse(db: Prisma.TransactionClient, id: string) {
  // Serialize lifecycle writes and block concurrent inserts referencing this
  // course until the hard-delete dependency checks and delete finish.
  const [course] = await db.$queryRaw<
    Array<{ id: string; status: CourseStatus; deliveryMode: string; publishedAt: Date | null }>
  >`
    SELECT "id", "status", "deliveryMode", "publishedAt"
    FROM "Course"
    WHERE "id" = ${id} AND "organizationId" = 'default-academic'
    FOR UPDATE
  `;
  if (!course) throw new NotFoundException('Course not found');
  return course;
}

export function resolveCourseStatus(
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

export async function publicationUpdate(
  db: Prisma.TransactionClient,
  course: Awaited<ReturnType<typeof lockAcademicCourse>>,
  status: CourseStatus,
) {
  const isPublic = status === CourseStatus.PUBLISHED;
  if (isPublic && course.status !== CourseStatus.PUBLISHED && course.deliveryMode === 'ONLINE') {
    await assertNoEmptyChaptersForPublish(db, course.id);
  }

  return {
    status,
    isPublic,
    publishedAt: isPublic && !course.publishedAt ? new Date() : course.publishedAt,
  };
}

async function assertNoEmptyChaptersForPublish(db: Prisma.TransactionClient, courseId: string) {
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

export async function deleteUnusedAcademicCourse(db: Prisma.TransactionClient, id: string) {
  await lockAcademicCourse(db, id);
  const course = await db.course.findUniqueOrThrow({
    where: { id },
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

  return db.course.delete({
    where: { id },
  });
}
