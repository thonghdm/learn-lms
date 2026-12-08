import { HomeworkAssignmentStatus, Prisma } from '@prisma/client';
import { Db } from '../rbac/rbac.service';

type LegacyHomeworkCourse = {
  id: string;
  title: string;
  homeworkEnabled: boolean;
  homeworkPrompt: string | null;
  homeworkDueAt: Date | null;
  homeworkRequiredForCompletion: boolean;
  homeworkAllowResubmitBeforeReview: boolean;
  homeworkResubmitDays: number;
  homeworkGraderIds: Prisma.JsonValue;
};

export async function createLegacyDefaultHomeworkAssignment(
  db: Db,
  course: LegacyHomeworkCourse,
) {
  const graderIds = Array.isArray(course.homeworkGraderIds)
    ? course.homeworkGraderIds.filter(
        (id): id is string => typeof id === 'string',
      )
    : [];
  return db.homeworkAssignment.create({
    data: {
      courseId: course.id,
      assignmentKey: 'legacy-default',
      title: course.title,
      prompt: course.homeworkPrompt ?? '',
      status: course.homeworkEnabled
        ? HomeworkAssignmentStatus.PUBLISHED
        : HomeworkAssignmentStatus.DRAFT,
      dueAt: course.homeworkDueAt,
      requiredForCompletion: course.homeworkRequiredForCompletion,
      allowResubmitBeforeReview: course.homeworkAllowResubmitBeforeReview,
      resubmitDays: course.homeworkResubmitDays,
      graderIds,
    },
  });
}
