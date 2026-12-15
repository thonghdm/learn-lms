import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
import type { Pagination } from "./admin-org-rbac";

export type HomeworkAssignmentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type HomeworkSubmissionStatus =
  | "SUBMITTED"
  | "RETURNED"
  | "APPROVED"
  | "FAILED";
export type HomeworkReportStatus = HomeworkSubmissionStatus | "NOT_SUBMITTED";

export interface HomeworkAttempt {
  id: string;
  attemptNumber: number;
  status: HomeworkSubmissionStatus | "SUPERSEDED";
  originalName: string;
  mimeType: string;
  size: number;
  learnerNote: string | null;
  submittedAt: string;
  resubmitDueAt: string | null;
  reviewerId?: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface HomeworkSubmission {
  id: string;
  currentStatus: HomeworkSubmissionStatus;
  currentAttemptNumber: number;
  revision: number;
  additionalAttemptsGranted?: number;
  attempts: HomeworkAttempt[];
}

export interface HomeworkAttachment {
  id: string;
  displayName: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

export interface CourseHomeworkAssignment {
  locked?: boolean;
  id: string;
  lessonId: string | null;
  sessionId?: string | null;
  session?: { id: string; title: string } | null;
  title: string;
  prompt: string;
  status: HomeworkAssignmentStatus;
  availableFrom: string | null;
  dueAt: string | null;
  requiredForCompletion: boolean;
  allowResubmitBeforeReview: boolean;
  resubmitDays: number;
  maxAttempts: number | null;
  attachments: HomeworkAttachment[];
  lesson: { id: string; title: string; order: number } | null;
  submission: HomeworkSubmission | null;
}

export interface CourseHomeworkResponse {
  homeworkEnabled: boolean;
  items: CourseHomeworkAssignment[];
}

export interface AdminHomeworkAssignment {
  id: string;
  courseId: string;
  lessonId: string | null;
  sessionId?: string | null;
  session?: { id: string; title: string } | null;
  assignmentKey: string | null;
  title: string;
  prompt: string;
  status: HomeworkAssignmentStatus;
  availableFrom: string | null;
  dueAt: string | null;
  requiredForCompletion: boolean;
  allowResubmitBeforeReview: boolean;
  resubmitDays: number;
  graderIds: string[];
  maxAttempts: number | null;
  sortOrder: number;
  lesson: { id: string; title: string; order: number } | null;
  attachments: HomeworkAttachment[];
  submissionCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminHomeworkGraderOption {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  employeeCode: string | null;
  orgUnit: { id: string; code: string; nameI18n: MultiLangValue } | null;
  memberships: { role: string }[];
  userRoles: {
    role: { id: string; code: string; nameI18n: MultiLangValue };
  }[];
}

export interface AdminHomeworkSubmissionRow {
  assignment: {
    id: string;
    title: string;
    assignmentKey: string | null;
  };
  learner: {
    id: string;
    username: string;
    firstName: string | null;
    lastName: string | null;
    employeeCode: string | null;
    orgUnit: { id: string; code: string; nameI18n: MultiLangValue } | null;
  };
  status: HomeworkReportStatus;
  submission: {
    id: string;
    currentAttemptNumber: number;
    revision: number;
    canReview: boolean;
    maxAttempts: number | null;
    additionalAttemptsGranted: number;
    currentAttempt: HomeworkAttempt | null;
  } | null;
}

export interface AdminHomeworkSubmissionsResponse {
  items: AdminHomeworkSubmissionRow[];
  counts: Record<HomeworkReportStatus, number> & { total: number };
  orgUnits: { id: string; code: string; nameI18n: MultiLangValue }[];
  pagination: Pagination;
}
