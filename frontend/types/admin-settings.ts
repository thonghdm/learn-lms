import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
import type { PageResponse, PersonSummary } from "./admin-course-builder";

export type WatermarkStyle = "DIAGONAL_TILE" | "CENTER" | "IMAGE";
export type WatermarkOpacity = "LIGHT" | "MEDIUM" | "DARK";
export type WatermarkField = "employeeCode" | "fullName" | "viewDate" | "image";
export type TemplateStatus = "ACTIVE" | "ARCHIVED";
export type CertificateApprovalStatus = "PENDING" | "APPROVED" | "REJECTED";
export type AnnouncementTargetType = "ALL" | "CUSTOM";
export type AnnouncementStatus =
  "DRAFT" | "SCHEDULED" | "PUBLISHED" | "UNPUBLISHED";

export const WATERMARK_STYLES: readonly WatermarkStyle[] = [
  "DIAGONAL_TILE",
  "CENTER",
  "IMAGE",
];

export const WATERMARK_OPACITIES: readonly WatermarkOpacity[] = [
  "LIGHT",
  "MEDIUM",
  "DARK",
];

export const WATERMARK_FIELDS: readonly WatermarkField[] = [
  "employeeCode",
  "fullName",
  "viewDate",
  "image",
];

export const APPROVAL_STATUSES: readonly CertificateApprovalStatus[] = [
  "PENDING",
  "APPROVED",
  "REJECTED",
];

export const ANNOUNCEMENT_STATUSES: readonly AnnouncementStatus[] = [
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
  "UNPUBLISHED",
];

export const ANNOUNCEMENT_MAX_HTML = 30_000;
export const WATERMARK_MAX_CUSTOM_TEXT = 40;
export const MAX_NOTIFICATION_EMAILS = 10;

export interface SiteSettings {
  id: string;
  siteName: string;
  companySubdomain: string | null;
  showLogo: boolean;
  showLegacyOrganizationsNav: boolean;
  logoUrl: string | null;
  defaultCourseCoverUrl: string | null;
  defaultProgramCoverUrl: string | null;
  mbtiEnabled: boolean;
  myCoursesDefaultTab: "PROGRAMS" | "COURSES";
  videoIdleTimeoutSeconds: number;
  watermarkEnabled: boolean;
  watermarkStyle: WatermarkStyle;
  watermarkOpacity: WatermarkOpacity;
  watermarkFields: WatermarkField[];
  watermarkCustomText: string | null;
  watermarkImageUrl: string | null;
  autoIssueCertificates: boolean;
  updatedAt: string;
  capabilities?: {
    create?: boolean;
    update?: boolean;
    delete?: boolean;
  };
}

export interface SiteSettingsPayload {
  siteName: string;
  companySubdomain: string | null;
  showLogo: boolean;
  showLegacyOrganizationsNav: boolean;
  logoUrl: string | null;
  defaultCourseCoverUrl: string | null;
  defaultProgramCoverUrl: string | null;
  mbtiEnabled: boolean;
  myCoursesDefaultTab: "PROGRAMS" | "COURSES";
  videoIdleTimeoutSeconds: number;
  watermarkEnabled: boolean;
  watermarkStyle: WatermarkStyle;
  watermarkOpacity: WatermarkOpacity;
  watermarkFields: WatermarkField[];
  watermarkCustomText: string | null;
  watermarkImageUrl: string | null;
  expectedUpdatedAt?: string;
}

export type PublicSiteSettings = Omit<
  SiteSettings,
  "id" | "updatedAt" | "autoIssueCertificates"
>;

export interface NotificationSettings {
  id: string;
  courseExpiring: boolean;
  certificateExpiring: boolean;
  announcementPublished: boolean;
  homeworkRejected: boolean;
  enrollmentPending: boolean;
  enrollmentApproved: boolean;
  enrollmentRejected: boolean;
  courseReminderDaysBefore: number;
  certReminderDaysBefore: number;
  bccContactEmailEnabled: boolean;
  notificationEmails: string[];
  updatedAt: string;
}

export type NotificationSettingsPayload = Omit<
  NotificationSettings,
  "id" | "updatedAt"
>;

export type NotificationEventKey =
  | "courseExpiring"
  | "certificateExpiring"
  | "announcementPublished"
  | "homeworkRejected"
  | "enrollmentPending"
  | "enrollmentApproved"
  | "enrollmentRejected";

export const NOTIFICATION_EVENT_KEYS: readonly NotificationEventKey[] = [
  "courseExpiring",
  "certificateExpiring",
  "announcementPublished",
  "homeworkRejected",
  "enrollmentPending",
  "enrollmentApproved",
  "enrollmentRejected",
];

export interface CertificateSettings {
  autoIssueCertificates: boolean;
}

export interface CertificateTemplate {
  id: string;
  nameI18n: MultiLangValue;
  isDefault: boolean;
  status: TemplateStatus;
  backgroundUrl: string | null;
  configJson: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CertificateTemplatePayload {
  nameI18n: MultiLangValue;
  backgroundUrl?: string | null;
  configJson?: Record<string, unknown>;
}

export type SurveyQuestionType =
  | "RATING"
  | "TEXT"
  | "CHOICE"
  | "SINGLE_CHOICE"
  | "MULTIPLE_CHOICE"
  | "SCALE"
  | "NPS";

export const SURVEY_QUESTION_TYPES: readonly SurveyQuestionType[] = [
  "RATING",
  "TEXT",
  "CHOICE",
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "SCALE",
  "NPS",
];

export interface SurveyQuestionItem {
  id?: string;
  prompt: string;
  type: SurveyQuestionType;
  required: boolean;
  options?: string[];
}

export interface SurveyTemplate {
  id: string;
  nameI18n: MultiLangValue;
  isDefault: boolean;
  status: TemplateStatus;
  questionsJson: SurveyQuestionItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SurveyTemplatePayload {
  nameI18n: MultiLangValue;
  questionsJson: SurveyQuestionItem[];
}

export interface CertificateApprovalItem {
  id: string;
  organizationId: string;
  userId: string;
  user: PersonSummary;
  courseId: string;
  courseTitle: string;
  approvalStatus: CertificateApprovalStatus;
  approvedById: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  issuedAt: string | null;
  expiresAt: string | null;
  isSelf?: boolean;
}

export type CertificateApprovalsResponse =
  PageResponse<CertificateApprovalItem> & {
    counts: Record<CertificateApprovalStatus, number>;
    certificationsEnabled?: boolean;
  };

export interface CertificatePreviewResponse {
  template: CertificateTemplate | null;
  approvalStatus: CertificateApprovalStatus;
  certificationsEnabled?: boolean;
  values: {
    studentName: string;
    employeeCode: string | null;
    orgUnitNameI18n: MultiLangValue | null;
    courseTitle: string;
    courseHours: number | null;
    issuedAt: string | null;
    expiresAt: string | null;
    certificateCode: string;
  };
}

export interface AnnouncementItem {
  id: string;
  title: string;
  contentHtml: string;
  targetType: AnnouncementTargetType;
  targetOrgUnitIds: string[];
  targetRoleIds: string[];
  targetUserIds: string[];
  status: AnnouncementStatus;
  scheduledAt: string | null;
  expiresAt: string | null;
  pinned: boolean;
  sendEmail: boolean;
  publishedAt: string | null;
  createdById: string | null;
  creator: PersonSummary | null;
  targets: {
    orgUnits: { id: string; nameI18n: MultiLangValue }[];
    roles: { id: string; nameI18n: MultiLangValue }[];
    users: AnnouncementTargetUser[];
  };
  createdAt: string;
  updatedAt: string;
}

export interface AnnouncementTargetUser {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  employeeCode: string | null;
}

export interface AnnouncementTargetOptions {
  orgUnits: {
    id: string;
    code: string;
    nameI18n: MultiLangValue;
    parentId: string | null;
  }[];
  roles: {
    id: string;
    code: string;
    nameI18n: MultiLangValue;
    level: number;
  }[];
  users: AnnouncementTargetUser[];
  capabilities?: {
    canTargetAll: boolean;
    canTargetRoles: boolean;
  };
}

export interface AnnouncementPayload {
  title: string;
  contentHtml: string;
  targetType: AnnouncementTargetType;
  targetOrgUnitIds?: string[];
  targetRoleIds?: string[];
  targetUserIds?: string[];
  scheduledAt: string | null;
  expiresAt: string | null;
  pinned: boolean;
  sendEmail: boolean;
  publishNow: boolean;
}

export type AnnouncementsResponse = PageResponse<AnnouncementItem> & {
  counts: Record<AnnouncementStatus, number> & { total: number };
};
