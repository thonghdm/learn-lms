import type { CourseHomeworkAssignment } from "@/types/course-homework";

export function canLearnerSubmit(
  homeworkEnabled: boolean,
  assignment: CourseHomeworkAssignment,
): boolean {
  if (
    assignment.locked ||
    !homeworkEnabled ||
    assignment.status !== "PUBLISHED"
  )
    return false;
  const now = Date.now();
  if (
    assignment.availableFrom &&
    new Date(assignment.availableFrom).getTime() > now
  ) {
    return false;
  }
  const submission = assignment.submission;
  if (!submission) {
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (
    submission.currentStatus === "APPROVED" ||
    submission.currentStatus === "FAILED"
  ) {
    return false;
  }
  const maxAllowed =
    assignment.maxAttempts === null
      ? null
      : assignment.maxAttempts + (submission.additionalAttemptsGranted ?? 0);
  if (maxAllowed !== null && submission.currentAttemptNumber >= maxAllowed) {
    return false;
  }
  if (submission.currentStatus === "SUBMITTED") {
    if (!assignment.allowResubmitBeforeReview) return false;
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (submission.currentStatus === "RETURNED") {
    const currentAttempt = submission.attempts.at(-1);
    if (
      currentAttempt?.resubmitDueAt &&
      new Date(currentAttempt.resubmitDueAt).getTime() < now
    ) {
      return false;
    }
    return true;
  }
  return false;
}
