import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
import type { PaginationMeta } from "./pagination";

export type LearnerDashboardStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED";
export type AssessmentStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "PASSED"
  | "FAILED"
  | "SCHEDULED";

export interface MandatoryCourseItem {
  courseId: string;
  title: string;
  code: string | null;
  imageUrl: string | null;
  status: LearnerDashboardStatus;
  progress: number;
  dueAt: string | null;
  overdue: boolean;
  dueSoon: boolean;
  nextLessonId: string | null;
  lessonCount: number;
  completedLessonCount: number;
}

export interface LearnerDashboard {
  learner: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    username: string;
    orgUnitNameI18n: MultiLangValue | null;
    roleNamesI18n: MultiLangValue[];
  };
  todayFocus: {
    type:
      | "OVERDUE"
      | "DUE_SOON"
      | "RETURNED_HOMEWORK"
      | "IN_PROGRESS"
      | "ALL_CLEAR";
    title: string;
    subtitle: string;
    href: string;
    courseId?: string;
    dueAt?: string;
    progress?: number;
  };
  kpis: {
    totalStudyHours: number;
    mandatoryTotal: number;
    mandatoryCompleted: number;
    mandatoryOverdue: number;
    enrolledTotal: number;
    completedTotal: number;
  };
  mandatoryGroups: Array<{
    key: string;
    sourceType: "ROLE" | "ORG_UNIT" | "DIRECT";
    labelI18n: MultiLangValue | null;
    completedCount: number;
    totalCount: number;
    courses: MandatoryCourseItem[];
  }>;
  mandatoryByDue: MandatoryCourseItem[];
  courseHistory: Array<{
    courseId: string;
    title: string;
    code: string | null;
    imageUrl: string | null;
    progress: number;
    status: LearnerDashboardStatus;
    enrolledAt: string;
    nextLessonId: string | null;
    lessonCount: number;
    completedLessonCount: number;
    hasCertificate: boolean;
  }>;
  skillDistribution: Array<{
    tagId: string;
    nameI18n: MultiLangValue;
    courseCount: number;
    completedCount: number;
    percent: number;
  }>;
  pendingHomework: Array<{
    assignmentId: string;
    courseId: string;
    courseTitle: string;
    lessonTitle?: string | null;
    lessonOrder?: number | null;
    requiredForCompletion?: boolean;
    title: string;
    status: "NOT_STARTED" | "RETURNED";
    dueAt: string | null;
    resubmitDueAt: string | null;
    reviewNote?: string | null;
  }>;
  assessments: Array<{
    id: string;
    title: string;
    courseId: string | null;
    courseTitle: string | null;
    chapterTitle?: string | null;
    chapterOrder?: number | null;
    placement: string | null;
    status: AssessmentStatus;
    overdue?: boolean;
    canTake?: boolean;
    questionCount?: number;
    totalPoints?: number;
    timeLimitMinutes?: number | null;
    attemptCount?: number;
    allowRetake?: boolean;
    additionalAttemptsGranted?: number;
    maxAttempts?: number | null;
    remainingAttempts?: number | null;
    availableFrom: string | null;
    dueAt: string | null;
    bestScore: number | null;
    passScore: number;
    graded: boolean;
  }>;
  unreadNotifications: number;
}

export interface LearnerNotificationItem {
  id: string;
  kind: string;
  subject: string;
  message: string;
  contentHtml?: string | null;
  senderName?: string | null;
  targetType?: string | null;
  pinned?: boolean;
  actionUrl?: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface LearnerNotificationsResponse {
  items: LearnerNotificationItem[];
  pagination: PaginationMeta;
  counts: {
    all: number;
    unread: number;
    totalUnread: number;
  };
}

export interface LearnerCertificateItem {
  id: string;
  source: "COURSE" | "EXTERNAL";
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED";
  title: string;
  courseId: string | null;
  courseCode: string | null;
  courseImageUrl: string | null;
  issuerName: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  reviewNote: string | null;
  hasFile: boolean;
  fileName: string | null;
  fileMimeType: string | null;
  createdAt: string;
}

export interface LearnerCertificatesResponse {
  items: LearnerCertificateItem[];
  pagination: PaginationMeta;
  counts: {
    all: number;
    course: number;
    external: number;
    pending: number;
  };
  certificationsEnabled?: boolean;
}

export interface LearnerAssessmentRow {
  id: string;
  title: string;
  courseId: string | null;
  courseTitle: string | null;
  chapterTitle: string | null;
  sessionTitle?: string | null;
  chapterOrder: number | null;
  placement: string | null;
  status: "NOT_STARTED" | "SCHEDULED" | "PASSED" | "FAILED" | "OVERDUE";
  overdue: boolean;
  canTake: boolean;
  allowRetake: boolean;
  attemptCount: number;
  remainingAttempts: number | null;
  maxAttempts: number | null;
  additionalAttemptsGranted: number;
  questionCount: number;
  totalPoints?: number;
  timeLimitMinutes: number | null;
  availableFrom: string | null;
  dueAt: string | null;
  bestScore: number | null;
  passScore: number;
  graded: boolean;
}

export interface LearnerAssessmentsResponse {
  items: LearnerAssessmentRow[];
  pagination: PaginationMeta;
  counts: {
    ALL: number;
    NOT_STARTED: number;
    SCHEDULED: number;
    PASSED: number;
    FAILED: number;
    OVERDUE: number;
  };
}

export interface LearnerHomeworkRow {
  assignmentId: string;
  courseId: string;
  courseTitle: string;
  lessonId: string | null;
  lessonTitle: string | null;
  sessionTitle?: string | null;
  lessonOrder: number | null;
  title: string;
  status:
    | "NOT_STARTED"
    | "SUBMITTED"
    | "RETURNED"
    | "APPROVED"
    | "FAILED"
    | "SCHEDULED"
    | "OVERDUE";
  overdue: boolean;
  canSubmit: boolean;
  requiredForCompletion: boolean;
  attemptCount: number;
  maxAttempts: number | null;
  availableFrom: string | null;
  dueAt: string | null;
  resubmitDueAt: string | null;
  reviewNote: string | null;
}

export interface LearnerHomeworkResponse {
  items: LearnerHomeworkRow[];
  pagination: PaginationMeta;
  counts: {
    ALL: number;
    NOT_STARTED: number;
    RETURNED: number;
    SUBMITTED: number;
    APPROVED: number;
    FAILED: number;
    SCHEDULED: number;
    OVERDUE: number;
    actionNeeded: number;
  };
}

export interface LearnerAssessmentQuestion {
  id: string;
  order: number;
  points: number;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "BOOLEAN";
  prompt: string;
  options: string[];
}

export interface LearnerAssessmentLinkedCourse {
  courseId: string;
  courseTitle: string;
  placement: "PRE_COURSE" | "CHAPTER" | "SESSION" | "POST_COURSE";
  chapterId: string | null;
  chapterTitle: string | null;
  sessionTitle?: string | null;
  chapterOrder: number | null;
  requiredForCompletion: boolean;
}

export interface LearnerAssessmentDetail {
  id: string;
  title: string;
  description: string | null;
  graded: boolean;
  passScore: number;
  totalPoints: number;
  allowRetake: boolean;
  additionalAttemptsGranted?: number;
  maxAttempts?: number | null;
  remainingAttempts?: number | null;
  answerRevealRule: "ALWAYS" | "AFTER_PASS" | "AFTER_PERFECT" | "NEVER";
  timeLimitEnabled?: boolean;
  session?: { id: string; startedAt: string; expiresAt: string } | null;
  serverTime?: string;
  timeLimitMinutes: number | null;
  availableFrom: string | null;
  dueAt: string | null;
  linkedCourse?: LearnerAssessmentLinkedCourse | null;
  lockedReason: "SCHEDULED" | "OVERDUE" | "NO_RETAKE" | null;
  canTake: boolean;
  questionCount: number;
  questions: LearnerAssessmentQuestion[];
  attempts: Array<{
    id: string;
    score: number;
    maxScore: number;
    percent: number;
    passed: boolean;
    revealAnswers?: boolean;
    legacyDetailsUnavailable?: boolean;
    submittedAt: string;
  }>;
}

export interface LearnerAssessmentSubmitResult {
  attemptId: string;
  versionId?: string | null;
  legacyDetailsUnavailable?: boolean;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passScore: number;
  graded: boolean;
  allowRetake: boolean;
  canRetake?: boolean;
  remainingAttempts?: number | null;
  answerRevealRule?: "ALWAYS" | "AFTER_PASS" | "AFTER_PERFECT" | "NEVER";
  revealAnswers: boolean;
  submittedAt: string;
  results: Array<{
    questionId: string;
    correct?: boolean;
    selectedIndices: number[];
    points: number;
    earnedPoints?: number;
    correctIndices?: number[];
    explanation?: string | null;
  }>;
}

export type CourseEnrollmentMode =
  | "PUBLIC"
  | "ASSIGNED_ONLY"
  | "APPROVAL_REQUIRED";
export type EnrollmentRequestStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface LearnerCatalogItem {
  kind: "program" | "course";
  id: string;
  code: string | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  enrollmentMode: CourseEnrollmentMode;
  requestStatus: EnrollmentRequestStatus | null;
  staged: boolean;
  pinned: boolean;
  courseCount: number;
  enrolledCourseCount: number;
  lessonCount: number;
  enrollmentCount: number;
  enrolled: boolean;
  tags: Array<{ id: string; nameI18n: MultiLangValue }>;
}

export interface LearnerCatalogResponse {
  items: LearnerCatalogItem[];
  pagination: PaginationMeta;
  counts: {
    all: number;
    program: number;
    course: number;
    enrolled: number;
    available: number;
  };
}

export interface ProgramCompletionSummary {
  requiredTotal: number;
  requiredCompleted: number;
  electiveTotal: number;
  electiveRequired: number;
  electiveCompleted: number;
  targetTotal: number;
  targetCompleted: number;
  progress: number;
  completed: boolean;
  status: LearnerDashboardStatus;
}

export interface LearnerProgramDetail {
  id: string;
  code: string | null;
  title: string;
  description: string | null;
  coverUrl: string | null;
  enrollmentMode: CourseEnrollmentMode;
  requestStatus: EnrollmentRequestStatus | null;
  staged: boolean;
  electiveCreditsRequired: number;
  courseCount: number;
  enrolledCourseCount: number;
  completedCourseCount: number;
  enrolled: boolean;
  partiallyEnrolled: boolean;
  progress: number;
  completed: boolean;
  status: LearnerDashboardStatus;
  completion: ProgramCompletionSummary;
  courses: Array<{
    courseId: string;
    code: string | null;
    title: string;
    description: string | null;
    imageUrl: string | null;
    enrollmentMode?: CourseEnrollmentMode;
    order: number;
    isRequired: boolean;
    pendingApproval?: boolean;
    enrolled: boolean;
    locked: boolean;
    lockedByCourseTitle: string | null;
    progress: number;
    completed: boolean;
    status: LearnerDashboardStatus;
    lessonCount: number;
    completedLessonCount: number;
    nextLessonId: string | null;
  }>;
}

export interface LearnerMyCourseItem {
  mandatory: boolean;
  hasCertificate: boolean;
  kind: "course";
  courseId: string;
  code: string | null;
  title: string;
  imageUrl: string | null;
  progress: number;
  status: LearnerDashboardStatus;
  enrolledAt: string;
  nextLessonId: string | null;
  lessonCount: number;
  completedLessonCount: number;
}

export interface LearnerMyProgramItem {
  waiting: "APPROVAL" | "ASSIGNMENT" | null;
  kind: "program";
  programId: string;
  code: string | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  staged: boolean;
  courseCount: number;
  completedCourseCount: number;
  progress: number;
  completed: boolean;
  status: LearnerDashboardStatus;
  completion: ProgramCompletionSummary;
}

export interface LearnerMyCoursesResponse {
  kind: "course" | "program";
  items: Array<LearnerMyCourseItem | LearnerMyProgramItem>;
  pagination: PaginationMeta;
  counts: {
    ALL: number;
    IN_PROGRESS: number;
    COMPLETED: number;
    NOT_STARTED: number;
    coursesTotal: number;
    programsTotal: number;
  };
}
