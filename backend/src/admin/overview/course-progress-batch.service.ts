import { Injectable } from '@nestjs/common';
import { offlineAttendanceStates } from '../../learner/offline-progress';
import { PrismaService } from '../../prisma/prisma.service';
import type { LearnerDashboardStatus } from '../../learner/learner-dashboard.types';
import { computeCourseProgress } from '../../learner/learning-progress.util';

export interface EnrollmentToEvaluate {
  id: string;
  userId: string;
  courseId: string;
  progress: number;
  dueAt: Date | null;
}

export interface EvaluatedEnrollment {
  progress: number;
  completed: boolean;
  status: LearnerDashboardStatus;
  overdue: boolean;
}

/**
 * Evaluates many enrollments with the same `computeCourseProgress` used by the
 * learner dashboard, using a fixed number of queries (no per-user/course loops).
 */
@Injectable()
export class CourseProgressBatchService {
  constructor(private readonly db: PrismaService) {}

  async evaluateEnrollments(
    enrollments: EnrollmentToEvaluate[],
    now = new Date(),
  ): Promise<Map<string, EvaluatedEnrollment>> {
    const result = new Map<string, EvaluatedEnrollment>();
    if (!enrollments.length) return result;
    const userIds = [...new Set(enrollments.map((e) => e.userId))];
    const courseIds = [...new Set(enrollments.map((e) => e.courseId))];

    const [lessons, videoProgress, homework, links, attendance] =
      await Promise.all([
        this.db.lesson.findMany({
          where: { courseId: { in: courseIds } },
          select: { id: true, courseId: true },
        }),
        this.db.videoProgress.findMany({
          where: {
            userId: { in: userIds },
            courseId: { in: courseIds },
            completed: true,
          },
          select: { userId: true, courseId: true, lessonId: true },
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
              where: { userId: { in: userIds }, currentStatus: 'APPROVED' },
              select: { userId: true },
            },
          },
        }),
        this.db.courseAssessmentLink.findMany({
          where: {
            courseId: { in: courseIds },
            requiredForCompletion: true,
            assessment: { status: 'PUBLISHED' },
          },
          select: {
            courseId: true,
            assessmentId: true,
            assessment: {
              select: {
                attempts: {
                  where: { userId: { in: userIds }, passed: true },
                  select: { userId: true },
                },
              },
            },
          },
        }),
        offlineAttendanceStates(this.db, userIds, courseIds),
      ]);

    const lessonsByCourse = new Map<string, string[]>();
    for (const l of lessons) {
      const list = lessonsByCourse.get(l.courseId) ?? [];
      list.push(l.id);
      lessonsByCourse.set(l.courseId, list);
    }
    const completedLessons = new Map<string, Set<string>>();
    for (const v of videoProgress) {
      const key = `${v.userId}:${v.courseId}`;
      const set = completedLessons.get(key) ?? new Set<string>();
      set.add(v.lessonId);
      completedLessons.set(key, set);
    }
    const homeworkByCourse = new Map<string, { approvedBy: Set<string>[] }>();
    for (const h of homework) {
      const entry = homeworkByCourse.get(h.courseId) ?? { approvedBy: [] };
      entry.approvedBy.push(new Set(h.submissions.map((s) => s.userId)));
      homeworkByCourse.set(h.courseId, entry);
    }
    const assessmentsByCourse = new Map<string, { passedBy: Set<string>[] }>();
    for (const link of links) {
      const entry = assessmentsByCourse.get(link.courseId) ?? { passedBy: [] };
      entry.passedBy.push(
        new Set(link.assessment.attempts.map((a) => a.userId)),
      );
      assessmentsByCourse.set(link.courseId, entry);
    }

    for (const e of enrollments) {
      const hw = homeworkByCourse.get(e.courseId)?.approvedBy ?? [];
      const quiz = assessmentsByCourse.get(e.courseId)?.passedBy ?? [];
      const computed = computeCourseProgress({
        attendanceCompleted: attendance.get(`${e.userId}:${e.courseId}`),
        lessonIds: lessonsByCourse.get(e.courseId) ?? [],
        completedLessonIds:
          completedLessons.get(`${e.userId}:${e.courseId}`) ?? new Set(),
        enrollmentProgress: e.progress,
        requiredHomeworkTotal: hw.length,
        requiredHomeworkApproved: hw.filter((s) => s.has(e.userId)).length,
        requiredAssessmentsTotal: quiz.length,
        requiredAssessmentsPassed: quiz.filter((s) => s.has(e.userId)).length,
      });
      result.set(e.id, {
        progress: computed.progress,
        completed: computed.completed,
        status: computed.status,
        overdue:
          !computed.completed &&
          e.dueAt !== null &&
          e.dueAt.getTime() < now.getTime(),
      });
    }
    return result;
  }
}
