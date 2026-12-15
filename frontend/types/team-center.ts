export type LocalizedName = Record<string, string> | null;
export interface TeamUnit {
  id: string;
  code: string;
  nameI18n: LocalizedName;
  type: string;
  parentId: string | null;
}
export interface TeamScopeSummary {
  hasAccess: boolean;
  canAccessConsole: boolean;
  hasDashboardAccess: boolean;
  hasAttendanceAccess: boolean;
  hasCertificatesAccess: boolean;
  proctoredSessionCount: number;
  managedRootUnits: TeamUnit[];
  managedUnitIds: string[];
  totalUnits: number;
  totalEmployees: number;
}
export interface TeamFilters {
  units: TeamUnit[];
  courses: { id: string; title: string; code: string | null }[];
}
export interface UnitTreeRow {
  id: string;
  orgUnitId: string;
  code: string;
  nameI18n: LocalizedName;
  isDirectRow: boolean;
  depth: number;
  employeeCount: number;
  requiredEnrollments: number;
  completedEnrollments: number;
  notCompletedEnrollments: number;
  completionRate: number;
  overdueEnrollments: number;
  averageProgress: number;
  children: UnitTreeRow[];
}
export interface UnitReportSummary {
  completionRate: number;
  distinctEmployees: number;
  totalEnrollments: number;
  completedEnrollments: number;
  overdueEnrollments: number;
  averageProgress: number;
}
export interface UnitReportResponse {
  summary: UnitReportSummary;
  tree: UnitTreeRow[];
}
export interface TeamPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface PagedTeamResponse<T, S> {
  items: T[];
  summary: S;
  pagination: TeamPagination;
}
export interface RepeatViewsItem {
  id: string;
  userId: string;
  username: string;
  email: string;
  employeeCode: string | null;
  orgUnitName: LocalizedName;
  courseId: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
  viewCount: number;
  watchTime: number;
  completed: boolean;
}
export type RepeatViewsReportResponse = PagedTeamResponse<
  RepeatViewsItem,
  { total: number; totalViews: number }
>;
export interface SatisfactionItem {
  id: string | null;
  userId: string | null;
  username: string | null;
  email: string | null;
  employeeCode: string | null;
  orgUnitName: LocalizedName;
  anonymous: boolean;
  courseId: string;
  courseTitle: string;
  rating: number | null;
  comment: string | null;
  npsScore: number | null;
  npsCategory: string | null;
  submittedAt: string | null;
}
export type SatisfactionReportResponse = PagedTeamResponse<
  SatisfactionItem,
  {
    averageRating: number | null;
    npsScore: number | null;
    totalResponses: number | null;
  }
> & {
  privacy?: {
    minimumCohortSize: number;
    anonymousSuppressed: boolean;
    reason: "COHORT_TOO_SMALL" | null;
  };
};
export type CertificateStatus = "PENDING" | "APPROVED" | "REJECTED";
export type CertificateSource = "COURSE" | "EXTERNAL";
export interface TeamCertificateItem {
  id: string;
  userId: string;
  courseId: string | null;
  courseTitle: string;
  source: CertificateSource;
  approvalStatus: CertificateStatus;
  createdAt: string;
  issuedAt: string | null;
  expiresAt: string | null;
  isSelf: boolean;
  canReview: boolean;
  user: {
    id: string;
    username: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    employeeCode: string | null;
    orgUnit: { nameI18n: LocalizedName } | null;
  };
}
export interface TeamCertificatesResponse {
  items: TeamCertificateItem[];
  pagination: TeamPagination;
  counts: Record<CertificateStatus, number>;
  certificationsEnabled?: boolean;
}
export interface TeamCertificatePreview {
  template: {
    id: string;
    nameI18n: LocalizedName;
    backgroundUrl: string | null;
    configJson: unknown;
  } | null;
  approvalStatus: CertificateStatus;
  certificationsEnabled?: boolean;
  values: {
    studentName: string;
    employeeCode: string | null;
    orgUnitNameI18n: LocalizedName;
    courseTitle: string;
    courseHours: number | null;
    issuedAt: string | null;
    expiresAt: string | null;
    certificateCode: string;
  };
}
export interface TeamQuery {
  orgUnitId?: string;
  courseId?: string;
  search?: string;
  minViews?: number;
  page?: number;
  pageSize?: number;
  source?: CertificateSource | "ALL";
  status?: CertificateStatus | "ALL";
}
export type TeamReportName = "units" | "repeat-views" | "satisfaction";
