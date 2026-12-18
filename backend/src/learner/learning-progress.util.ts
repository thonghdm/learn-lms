import type { LearnerDashboardStatus } from './learner-dashboard.types';

export interface CourseProgressInput {
  lessonIds: string[];
  completedLessonIds: Set<string>;
  enrollmentProgress: number;
  requiredHomeworkTotal?: number;
  requiredHomeworkApproved?: number;
  requiredAssessmentsTotal?: number;
  requiredAssessmentsPassed?: number;
  requireAttendance?: boolean;
  attendanceCompleted?: boolean;
}

export interface CourseProgressResult {
  lessonCount: number;
  completedLessonCount: number;
  /** Lesson completion percentage (0..100). */
  progress: number;
  /** True only when all lessons AND all required homework assignments are satisfied. */
  completed: boolean;
  status: LearnerDashboardStatus;
  nextLessonId: string | null;
}

export interface ProgramCourseProgressEntry {
  isRequired: boolean;
  completed: boolean;
  progress: number;
  status: LearnerDashboardStatus;
}

export interface ProgramCompletionSummary {
  requiredTotal: number;
  requiredCompleted: number;
  electiveTotal: number;
  electiveRequired: number;
  electiveCompleted: number;
  targetTotal: number;
  targetCompleted: number;
  /** Program progress percentage (0..100) against required + elective target. */
  progress: number;
  /** True only when all required courses AND required elective credits are completed. */
  completed: boolean;
  status: LearnerDashboardStatus;
}

/**
 * Formula 1: Course Progress & Course Completion.
 * - Lesson progress = completedLessons / totalLessons (fallback to enrollment.progress when 0 lessons).
 * - Course is COMPLETED only when lessons are 100% done AND all required homework assignments are APPROVED.
 */
export function computeCourseProgress(
  input: CourseProgressInput,
): CourseProgressResult {
  const lessonCount = input.lessonIds.length;
  const completedLessonCount = input.lessonIds.filter((id) =>
    input.completedLessonIds.has(id),
  ).length;
  const requireAttendance = Boolean(input.requireAttendance);
  const attendanceDone =
    !requireAttendance || Boolean(input.attendanceCompleted);
  const lessonsDone = requireAttendance
    ? lessonCount === 0 || completedLessonCount === lessonCount
    : lessonCount > 0 && completedLessonCount === lessonCount;
  const requiredHomeworkTotal = input.requiredHomeworkTotal ?? 0;
  const requiredHomeworkApproved = input.requiredHomeworkApproved ?? 0;
  const homeworkDone =
    requiredHomeworkTotal === 0 ||
    requiredHomeworkApproved >= requiredHomeworkTotal;

  const requiredAssessmentsTotal = input.requiredAssessmentsTotal ?? 0;
  const requiredAssessmentsPassed = input.requiredAssessmentsPassed ?? 0;
  const assessmentsDone =
    requiredAssessmentsTotal === 0 ||
    requiredAssessmentsPassed >= requiredAssessmentsTotal;

  const completed =
    lessonsDone && homeworkDone && assessmentsDone && attendanceDone;
  const rawProgress = lessonCount > 0
    ? Math.round((completedLessonCount / lessonCount) * 100)
    : requireAttendance
      ? completed
        ? 100
        : 0
      : Math.round(input.enrollmentProgress);
  const progress = Math.max(0, Math.min(100, rawProgress));
  const started =
    completedLessonCount > 0 ||
    progress > 0 ||
    requiredHomeworkApproved > 0 ||
    requiredAssessmentsPassed > 0 ||
    Boolean(input.attendanceCompleted);
  const status: LearnerDashboardStatus = completed
    ? 'COMPLETED'
    : started
      ? 'IN_PROGRESS'
      : 'NOT_STARTED';

  const nextLessonId =
    input.lessonIds.find((id) => !input.completedLessonIds.has(id)) ?? null;

  return {
    lessonCount,
    completedLessonCount,
    progress,
    completed,
    status,
    nextLessonId,
  };
}

/**
 * Formula 2 (Program Progress) & Formula 3 (Program Completion Condition).
 * - Program progress = (completedRequired + min(completedElective, electiveRequired)) / (requiredTotal + electiveRequired).
 * - Program is COMPLETED iff courses.length > 0 AND requiredCompleted >= requiredTotal AND electiveCompleted >= electiveRequired.
 */
export function computeProgramProgress(
  courses: ProgramCourseProgressEntry[],
  electiveCreditsRequired: number,
): ProgramCompletionSummary {
  const requiredCourses = courses.filter((c) => c.isRequired);
  const electiveCourses = courses.filter((c) => !c.isRequired);

  const requiredTotal = requiredCourses.length;
  const requiredCompleted = requiredCourses.filter((c) => c.completed).length;

  const electiveTotal = electiveCourses.length;
  const electiveRequired = Math.min(
    Math.max(requiredTotal === 0 ? 1 : 0, Math.floor(electiveCreditsRequired || 0)),
    electiveTotal,
  );
  const electiveCompleted = electiveCourses.filter((c) => c.completed).length;
  const electiveCounted = Math.min(electiveCompleted, electiveRequired);

  const targetTotal = requiredTotal + electiveRequired;
  const targetCompleted = requiredCompleted + electiveCounted;

  const progress = targetTotal > 0
    ? Math.round((targetCompleted / targetTotal) * 100)
    : 0;

  const completed =
    courses.length > 0 &&
    requiredCompleted >= requiredTotal &&
    electiveCompleted >= electiveRequired;

  const anyStarted = courses.some(
    (c) => c.completed || c.progress > 0 || c.status === 'IN_PROGRESS',
  );
  const status: LearnerDashboardStatus = completed
    ? 'COMPLETED'
    : anyStarted
      ? 'IN_PROGRESS'
      : 'NOT_STARTED';

  return {
    requiredTotal,
    requiredCompleted,
    electiveTotal,
    electiveRequired,
    electiveCompleted,
    targetTotal,
    targetCompleted,
    progress: Math.max(0, Math.min(100, progress)),
    completed,
    status,
  };
}
