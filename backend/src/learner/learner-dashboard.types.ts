export type LearnerDashboardStatus =
  'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export type AssessmentStatus =
  'NOT_STARTED' | 'IN_PROGRESS' | 'PASSED' | 'FAILED' | 'SCHEDULED';

export type TodayFocusType =
  'OVERDUE' | 'DUE_SOON' | 'RETURNED_HOMEWORK' | 'IN_PROGRESS' | 'ALL_CLEAR';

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

export interface MandatoryGroup {
  key: string;
  sourceType: 'ROLE' | 'ORG_UNIT' | 'DIRECT';
  labelI18n: unknown | null;
  completedCount: number;
  totalCount: number;
  courses: MandatoryCourseItem[];
}

export interface LearnerDashboard {
  learner: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    username: string;
    orgUnitNameI18n: unknown | null;
    roleNamesI18n: unknown[];
  };
  todayFocus: {
    type: TodayFocusType;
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
  mandatoryGroups: MandatoryGroup[];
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
    hasCertificate?: boolean;
  }>;
  skillDistribution: Array<{
    tagId: string;
    nameI18n: unknown;
    courseCount: number;
    completedCount: number;
    percent: number;
  }>;
  pendingHomework: Array<{
    assignmentId: string;
    courseId: string;
    courseTitle: string;
    lessonTitle: string | null;
    lessonOrder: number | null;
    requiredForCompletion: boolean;
    title: string;
    status: 'NOT_STARTED' | 'RETURNED';
    dueAt: string | null;
    resubmitDueAt: string | null;
    reviewNote: string | null;
  }>;
  assessments: Array<{
    id: string;
    title: string;
    courseId: string | null;
    courseTitle: string | null;
    chapterTitle: string | null;
    chapterOrder: number | null;
    placement: string | null;
    status: AssessmentStatus;
    overdue: boolean;
    canTake?: boolean;
    questionCount: number;
    totalPoints?: number;
    timeLimitMinutes: number | null;
    attemptCount: number;
    allowRetake: boolean;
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
