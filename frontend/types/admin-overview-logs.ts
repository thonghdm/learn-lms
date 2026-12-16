import type { Pagination } from "./admin-org-rbac";
export type MultiName = Partial<Record<"vi" | "zh-TW" | "en", string>>;
export interface OverviewSummary {
  orgHeadline: {
    totalUsers: number;
    totalOrgUnits: number;
    totalRoles: number;
  };
  aiTokens: {
    usedPoints: number;
    quotaPoints: number;
    breakdownByFeature: { feature: string; points: number; tokens: number }[];
    trend7d: { date: string; points: number }[];
  };
  mediaStorage: {
    totalBytes: number;
    limitBytes: number;
    breakdown: {
      media: number;
      videoTranscode: number;
      homeworkSignature: number;
      export: number;
    };
  };
  videoStreaming: {
    totalMinutes: number;
    videoMinutes: number;
    audioMinutes: number;
    activeViewers: number;
    periodStart: string;
    periodEnd: string;
  };
  security: {
    failedLogins24h: number;
    distinctFailedIps24h: number;
    writeEvents7d: number;
  };
  orgSnapshot: {
    byRole: { roleId: string; roleNameI18n: MultiName; count: number }[];
    byUnit: { unitId: string; unitNameI18n: MultiName; count: number }[];
    totals: {
      totalUsers: number;
      units: number;
      roles: number;
      activeUsers: number;
      suspendedUsers: number;
    };
  };
  activeUsersChart: Record<
    "day" | "week" | "month",
    { label: string; count: number }[]
  >;
  trainingKpis: {
    totalEnrollments: number;
    completedEnrollments: number;
    completionRate: number;
    totalAttempts: number;
    passedAttempts: number;
    passRate: number;
    averageScore: number;
    activeLearnersToday: number;
    topUnits: {
      id: string;
      nameI18n: MultiName;
      memberCount: number;
      completionRate: number;
    }[];
  };
  actionAlerts: {
    pendingCertificates: number;
    pendingEnrollments: number;
    failedLogins24h: number;
  };
  reportingTimezone?: string;
  capabilities?: {
    viewOperationalTelemetry: boolean;
  };
}
export type ReportTab =
  "progress" | "assessments" | "units" | "repeat-views" | "satisfaction";
interface LearnerRow {
  userId: string;
  username: string;
  email: string;
  employeeCode: string | null;
  orgUnitName: MultiName | null;
}
export interface ProgressRow extends LearnerRow {
  enrollmentId: string;
  courseId: string;
  courseTitle: string;
  enrollmentType: "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
  chapterId: string | null;
  chapterTitle: string | null;
  progress: number;
  status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED";
  watchTime: number;
}
export interface AssessmentReportRow extends LearnerRow {
  id: string;
  assessmentId: string;
  assessmentTitle: string;
  score: number;
  maxScore: number;
  passed: boolean;
  submittedAt: string;
}
export interface UnitReportRow {
  unitId: string;
  unitNameI18n: MultiName;
  orgUnitName: MultiName;
  employeeCode: null;
  totalUsers: number;
  totalEnrollments: number;
  completedEnrollments: number;
  averageProgress: number;
}
export interface RepeatViewRow extends LearnerRow {
  id: string;
  courseId: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
  viewCount: number;
  watchTime: number;
  completed: boolean;
}
export interface SatisfactionRow {
  id?: string | null;
  courseId: string;
  courseTitle: string;
  employeeCode: string | null;
  orgUnitName: MultiName | null;
  rating: number | null;
  npsScore: number | null;
  submittedAt: string | null;
}
export interface ReportMap {
  progress: {
    summary: { total: number; completed: number; averageProgress: number };
    items: ProgressRow[];
  };
  assessments: {
    summary: { totalAttempts: number; passed: number; averageScore: number };
    items: AssessmentReportRow[];
  };
  units: { summary: { total: number }; items: UnitReportRow[] };
  "repeat-views": {
    summary: { total: number; totalViews: number };
    items: RepeatViewRow[];
  };
  satisfaction: {
    summary: {
      averageRating: number | null;
      npsScore: number | null;
      totalResponses: number | null;
    };
    privacy?: {
      minimumCohortSize: number;
      anonymousSuppressed: boolean;
      reason: "COHORT_TOO_SMALL" | null;
    };
    items: SatisfactionRow[];
  };
}
export type LearningReport<T extends ReportTab = ReportTab> = ReportMap[T] & {
  pagination: Pagination;
  privacy?: {
    minimumCohortSize: number;
    anonymousSuppressed: boolean;
    reason: "COHORT_TOO_SMALL" | null;
  };
};
export type EmailStatus =
  "pending" | "sending" | "sent" | "failed" | "cancelled" | "disabled";
export type DeliveryStatus = "delivered" | "bounced" | "complained";
export interface EmailLog {
  id: string;
  organizationId: string;
  userId: string | null;
  recipient: string;
  kind: string;
  cycleId: string | null;
  invitationId: string | null;
  dedupeKey: string;
  subject: string;
  message: string;
  readAt: string | null;
  emailStatus: EmailStatus;
  smtpResponse: string | null;
  deliveryStatus: DeliveryStatus | null;
  attempts: number;
  nextAttemptAt: string;
  lockedAt: string | null;
  lastError: string | null;
  createdAt: string;
}
export interface EmailLogsResponse {
  summary: { sent: number; failed: number; delivered: number; bounced: number };
  canRetry?: boolean;
  emailEnabled?: boolean;
  items: EmailLog[];
  pagination: Pagination;
}
