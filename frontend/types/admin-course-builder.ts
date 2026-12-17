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

export type AssignmentPreviewActionType = "EDIT" | "DELETE";

export type PrimaryProtectionCategory =
  | "COMPLETED_OR_CERTIFIED"
  | "OFFLINE_ACTIVE_OR_ATTENDED"
  | "OFFLINE_REGISTERED_SEAT"
  | "ACTIVE_ASSESSMENT_TIMER"
  | "ASSESSMENT_ATTEMPT"
  | "HOMEWORK_SUBMISSION"
  | "IN_PROGRESS_LEARNING"
  | "OTHER_ACTIVE_SOURCE"
  | "LEGACY_UNKNOWN"
  | "ADMIN_MANUAL_EXCLUDED";

export type PairOutcome =
  | "POTENTIAL_NEW_GRANT"
  | "REVOKE_CANDIDATE"
  | "PROTECTED_OTHER_SOURCE"
  | "PROTECTED_LEGACY_UNKNOWN"
  | "PROTECTED_LEARNING"
  | "EXCLUDED_ADMIN_MANUAL"
  | "DEADLINE_CHANGE"
  | "PENDING_REQUEST_AFFECTED"
  | "UNCHANGED"
  | "NO_ACCESS_CHANGE";

export interface AssignmentPreviewSummary {
  ruleId: string;
  ruleRevision: number;
  actionType: AssignmentPreviewActionType;
  targetContentType: "COURSE" | "PROGRAM";
  targetContentId: string;
  targetContentTitle: string;
  audience: {
    currentEligibleUsers: number;
    proposedEligibleUsers: number;
    addedUsers: number;
    removedUsers: number;
    unchangedUsers: number;
  };
  courses: {
    totalCoveredCourses: number;
    publishedCourses: number;
    draftCourses: number;
    archivedCourses: number;
    addedCourseIds: string[];
    removedCourseIds: string[];
  };
  pairs: {
    totalAffectedPairs: number;
    uniqueAffectedEmployees: number;
    existingActiveEnrollments: number;
    potentialNewGrants: number;
    potentiallyRevocable: number;
    protectedByOtherValidSource: number;
    protectedByLegacyUnknown: number;
    protectedByLearning: number;
    excludedAdminManual: number;
    effectiveDeadlineChanges: number;
    affectedPendingRequests: number;
    unchangedPairs: number;
  };
  protectionBreakdown: Record<PrimaryProtectionCategory, number>;
  sourceBreakdown: {
    COURSE_ASSIGNMENT: number;
    PROGRAM_ASSIGNMENT: number;
    APPROVAL_REQUEST: number;
    SELF_ENROLLMENT: number;
    ADMIN_MANUAL: number;
    MANUAL_RETENTION: number;
    LEGACY_UNKNOWN: number;
  };
  offlineImpact: {
    registeredSeatPairs: number;
    activeOrAttendedPairs: number;
    totalAffectedSessions: number;
  };
  requiredConfirmPermissions: string[];
}

export interface AssignmentChangePreviewResponse {
  previewId: string;
  ruleId: string;
  actionType: AssignmentPreviewActionType;
  ruleRevision: number;
  previewHash: string;
  proposedPayloadHash: string;
  proposedPayload: Record<string, unknown>;
  summary: AssignmentPreviewSummary;
  totalPairs: number;
  expiresAt: string;
  validatedAt: string | null;
  createdAt: string;
  executionEnabled: boolean;
}

export type DeleteAssignmentMode =
  | "DELETE_RULE_KEEP_ENROLLMENTS"
  | "DELETE_RULE_REVOKE_ELIGIBLE";

export type AssignmentOperationStatus =
  | "PENDING"
  | "READY"
  | "PROCESSING"
  | "RETRY_PENDING"
  | "NEEDS_REVIEW"
  | "COMPLETED"
  | "FAILED"
  | "CANCELLED";

export type EditRemovalMode = "RETAIN_ENROLLMENTS" | "REVOKE_ELIGIBLE";

export interface AssignmentOperationResponse {
  id: string;
  organizationId: string;
  type: "DEADLINE_RECONCILE" | DeleteAssignmentMode | "EDIT_RULE";
  ruleId: string | null;
  targetRuleId: string | null;
  previewId: string | null;
  previewHash: string | null;
  actionMode: DeleteAssignmentMode | EditRemovalMode | null;
  offlineSeatConsent: boolean;
  status: AssignmentOperationStatus;
  manifestSealed: boolean;
  totalItems: number;
  progress: {
    totalItems: number;
    resolvedItems: number;
    pending: number;
    processing: number;
    retrying: number;
    applied: number;
    retained: number;
    protected: number;
    skipped: number;
    failed: number;
  };
  failureCode: string | null;
  failureMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RemainingImpactPreviewResponse {
  operationId: string;
  type: string;
  status: AssignmentOperationStatus;
  failureCode: string | null;
  remainingCount: number;
  remainingPreviewHash: string;
  requiresRenewedOfflineConsent: boolean;
  newlyAddedOfflineSeats: Array<{
    userId: string;
    courseId: string;
    enrollmentId: string | null;
    sessionIds: string[];
  }>;
  attendedDriftPairs: Array<{
    userId: string;
    courseId: string;
    sessionIds: string[];
  }>;
}

export interface AdminEnrollmentItem {
  id: string;
  userId: string;
  courseId: string;
  status: "ACTIVE" | "CANCELLED";
  cancellationReason:
    | "ADMIN_MANUAL"
    | "SMART_REVOKE"
    | "LEARNER_SELF"
    | "LEGACY_UNKNOWN"
    | null;
  cancelledAt: string | null;
  cancelledById: string | null;
  progress: number;
  dueAt: string | null;
  independentDueAt: string | null;
  updatedAt: string;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    username: string;
    email: string;
    employeeCode: string | null;
    active: boolean;
    orgUnit: {
      id: string;
      code: string;
      nameI18n: MultiLangValue;
    } | null;
  };
  course: {
    id: string;
    code: string | null;
    title: string;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    deliveryMode: "ONLINE" | "OFFLINE";
    enrollmentMode: "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
  };
  activeSources: Array<{
    id: string;
    sourceType: string;
    sourceKey: string;
    assignmentRuleId: string | null;
    programId: string | null;
    grantedAt: string;
  }>;
  hasProtectedLearning: boolean;
  registeredOfflineSessionIds: string[];
  attendedOfflineSessionIds: string[];
}

export interface AssignmentPreviewItemRow {
  userId: string;
  courseId: string;
  user: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    employeeCode: string | null;
    orgUnit: { id: string; nameI18n: MultiLangValue } | null;
  } | null;
  course: { id: string; code: string | null; title: string } | null;
  pairOutcome: PairOutcome;
  primaryProtectionCategory: PrimaryProtectionCategory | null;
  protectionReasons: string[];
  validOtherSources: string[];
  currentDueAt: string | null;
  proposedDueAt: string | null;
  effectiveDeadlineChanged: boolean;
  pendingRequestIds: string[];
  offlineSessionIds: string[];
}
