import type {
  AdminCourseItem,
  AdminCourseLessonSummary,
  CourseStatus,
} from "@/types";
import type { MediaAsset, Tag } from "./admin-tags-media";
import type { Pagination } from "./admin-org-rbac";
import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
export type DeliveryMode = "ONLINE" | "OFFLINE";
export type EnrollmentMode = "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
export type CreationMethod = "MANUAL" | "AI";
export type AiFeature =
  "COURSE_WIZARD" | "QUESTION_GEN" | "VECTORIZE" | "STUDY_COACH";
export type CourseTag = Pick<Tag, "id" | "nameI18n">;
export interface CourseBuilderItem extends AdminCourseItem {
  deliveryMode: DeliveryMode;
  enrollmentMode: EnrollmentMode;
  creationMethod: CreationMethod;
  primaryLanguage: string;
  certificationEnabled: boolean;
  trainingHours?: number | null;
  requireAttendanceForCompletion: boolean;
  certificateTemplateId: string | null;
  surveyTemplateId: string | null;
  learnerDisplayOrder: number;
  publishedAt: string | null;
  tags: CourseTag[];
}
export interface Chapter extends AdminCourseLessonSummary {
  description: string | null;
  content: string | null;
  minReadMinutes: number;
  videoCompletionPercent: number;
  videoDurationSeconds: number | null;
  glossaryJson: GlossaryEntry[];
  primaryMediaId: string | null;
  attachmentMediaIds: string[];
  primaryMedia: MediaAsset | null;
  attachments: MediaAsset[];
  vectorizedAt: string | null;
  contentHash: string | null;
}
export interface GlossaryEntry {
  term: string;
  definition: string;
}
export interface HomeworkSettings {
  homeworkEnabled: boolean;
  homeworkPrompt: string | null;
  homeworkDueAt: string | null;
  homeworkRequiredForCompletion: boolean;
  homeworkAllowResubmitBeforeReview: boolean;
  homeworkResubmitDays: number;
  homeworkGraderIds: string[];
}
export interface CourseBuilderDetail
  extends CourseBuilderItem, HomeworkSettings {
  lessons: Chapter[];
  offlineSessions?: { id: string; title: string; status: string }[];
  unvectorizedCount: number;
  structureProtected?: boolean;
}
export interface CourseSettingsPayload {
  title: string;
  code: string;
  description: string;
  imageUrl: string;
  price: number;
  instructorId: string;
  status: CourseStatus;
  isPublic: boolean;
  enrollmentMode: EnrollmentMode;
  primaryLanguage: string;
  certificationEnabled: boolean;
  trainingHours?: number | null;
  requireAttendanceForCompletion: boolean;
  certificateTemplateId: string | null;
  surveyTemplateId: string | null;
  tagIds: string[];
}
export interface ChapterPayload {
  title: string;
  description: string;
  content: string;
  videoUrl: string;
  minReadMinutes: number;
  videoCompletionPercent: number;
  videoDurationSeconds: number | null;
  glossaryJson: GlossaryEntry[];
  primaryMediaId: string | null;
  attachmentMediaIds: string[];
}
export interface CourseMediaFolders {
  coursesFolderId: string;
  courseFolderId: string;
  materialsFolderId: string;
  attachmentsFolderId: string;
  courseFolderName: string;
  pathLabel: string;
}
export interface ChapterImportMediaMatch {
  id: string;
  originalName: string;
  mimeType: string;
}
export interface ChapterImportPreviewRow {
  rowNumber: number;
  title: string;
  description: string;
  minReadMinutes: number;
  videoCompletionPercent: number;
  content: string;
  primaryMediaInput: string;
  primaryMediaMatchMode: "explicit" | "auto" | "none";
  primaryMedia: ChapterImportMediaMatch | null;
  attachmentInputs: string[];
  attachments: ChapterImportMediaMatch[];
  errors: string[];
  valid: boolean;
}
export interface ChapterImportPreview {
  filename: string;
  folders: CourseMediaFolders;
  summary: {
    total: number;
    valid: number;
    errors: number;
    autoMatched: number;
    explicitMatched: number;
    unmatchedMaterial: number;
  };
  canCommit: boolean;
  rows: ChapterImportPreviewRow[];
}
export interface ProgramCourse {
  courseId: string;
  order: number;
  isRequired: boolean;
  course: Pick<AdminCourseItem, "id" | "title" | "status">;
}
export interface LearningProgram {
  id: string;
  code: string | null;
  title: string;
  description: string | null;
  coverUrl: string | null;
  status: CourseStatus;
  enrollmentMode: EnrollmentMode;
  certificateTemplateId: string | null;
  staged: boolean;
  electiveCreditsRequired: number;
  pinned: boolean;
  learnerOrder: number;
  courses: ProgramCourse[];
  _count: { courses: number };
  requiredCount: number;
  electiveCount: number;
  totalCourses: number;
  createdAt: string;
  updatedAt: string;
}
export type ProgramStatusCounts = Record<CourseStatus, number> & {
  total: number;
};
export interface ProgramListResponse extends PageResponse<LearningProgram> {
  counts: ProgramStatusCounts;
}
export interface ProgramCourseOption {
  id: string;
  code: string | null;
  title: string;
  status: CourseStatus;
  tags: CourseTag[];
}
export interface ProgramPayload {
  code: string;
  title: string;
  description: string;
  coverUrl: string;
  status: CourseStatus;
  enrollmentMode: EnrollmentMode;
  certificateTemplateId: string | null;
  staged?: boolean;
  electiveCreditsRequired?: number;
  courses: { courseId: string; order: number; isRequired: boolean }[];
}
export interface PageResponse<T> {
  capabilities?: { create: boolean; update: boolean; delete: boolean };
  items: T[];
  pagination: Pagination;
}
export interface PersonSummary {
  id: string;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}
export type AssignmentPolicy =
  "AUTO_ENROLL" | "SELF_ENROLL" | "APPROVAL_REQUIRED";
export interface AssignmentCourseOption {
  id: string;
  code: string | null;
  title: string;
  coverUrl: string | null;
  status: CourseStatus;
  lessonCount: number;
  tags: CourseTag[];
}
export interface AssignmentProgramOption {
  id: string;
  code: string | null;
  title: string;
  coverUrl: string | null;
  status: CourseStatus;
  enrollmentMode: EnrollmentMode;
  courseCount: number;
}
export interface AssignmentOrgUnitOption {
  id: string;
  code: string;
  nameI18n: MultiLangValue;
  parentId: string | null;
  memberCount: number;
}
export interface AssignmentRoleOption {
  id: string;
  code: string;
  nameI18n: MultiLangValue;
  level: number;
  memberCount: number;
}
export interface AssignmentUserOption {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  employeeCode: string | null;
  orgUnitId: string | null;
  orgUnitPathIds: string[];
  roleIds: string[];
}
export interface CourseAssignmentOptions {
  orgUnits: AssignmentOrgUnitOption[];
  roles: AssignmentRoleOption[];
  users: AssignmentUserOption[];
  courses?: AssignmentCourseOption[];
  programs?: AssignmentProgramOption[];
}
export interface CreatedAssignmentRule {
  id: string;
  courseId: string | null;
  programId: string | null;
  course: { id: string; title: string; code: string | null } | null;
  program: { id: string; title: string; code: string | null } | null;
}
export interface AssignmentCreateResponse {
  rule?: CreatedAssignmentRule;
  rules: CreatedAssignmentRule[];
  createdCount: number;
  matchedUserCount: number;
  enrolledCount: number;
}
export interface AssignmentRule {
  id: string;
  courseId: string | null;
  programId: string | null;
  targetType: "GROUP" | "INDIVIDUAL";
  policy: AssignmentPolicy;
  course: { id: string; title: string; code: string | null } | null;
  program: { id: string; title: string; code: string | null } | null;
  targets: {
    orgUnits: { id: string; nameI18n: MultiLangValue }[];
    roles: { id: string; nameI18n: MultiLangValue }[];
    users: PersonSummary[];
  };
  matchedUserCount: number;
  dueAt: string | null;
  note: string | null;
  revision: number;
  updatedAt?: string;
}
export interface AssignmentPayload {
  courseId?: string;
  courseIds?: string[];
  programId?: string;
  programIds?: string[];
  targetType: "GROUP" | "INDIVIDUAL";
  orgUnitIds: string[];
  roleIds: string[];
  userIds: string[];
  policy: AssignmentPolicy;
  dueAt?: string;
  note: string;
}
export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export interface EnrollmentRequest {
  id: string;
  status: RequestStatus;
  reason: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  user: PersonSummary;
  reviewer: PersonSummary | null;
  course: { id: string; title: string } | null;
  program: { id: string; title: string } | null;
}
export interface AiUsage {
  totalTokens: number;
  totalPoints: number;
  byFeature: Partial<
    Record<AiFeature, { totalTokens: number; totalPoints: number }>
  >;
  logs: {
    id: string;
    feature: AiFeature;
    model: string;
    totalTokens: number;
    points: number;
    createdAt: string;
  }[];
}
