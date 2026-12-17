import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";

export type RbacAction =
  | "view"
  | "create"
  | "update"
  | "review"
  | "publish"
  | "delete";
export type RbacModule =
  | "employee"
  | "org_unit"
  | "role"
  | "course"
  | "course_assignment"
  | "enrollment_management"
  | "course_homework"
  | "quiz"
  | "quiz_assignment"
  | "tag"
  | "media"
  | "site_settings"
  | "notification_settings"
  | "audit_log"
  | "email_log"
  | "certificate"
  | "announcement"
  | "dashboard"
  | "personality_question"
  | "personality_assessment"
  | "personality_report"
  | "personality_settings";
export type PermissionMatrix = Partial<
  Record<RbacModule, Partial<Record<RbacAction, boolean>>>
>;
export type ModuleMatrix = Record<RbacModule, RbacAction[]>;
export interface Pagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
export interface EnterpriseRole {
  id: string;
  code: string;
  nameI18n: MultiLangValue;
  level: number;
  isSystemAdmin: boolean;
  isDefault: boolean;
  permissions: PermissionMatrix;
  userCount?: number;
}
export interface RolesResponse {
  items: EnterpriseRole[];
  modules: ModuleMatrix;
}
export interface OrgUnit {
  id: string;
  code: string;
  nameI18n: MultiLangValue;
  type: "DEPARTMENT" | "BRANCH";
  parentId: string | null;
  address: string | null;
  phone: string | null;
  active: boolean;
  sortOrder: number;
  managerUserId: string | null;
  memberCount: number;
  manager: {
    id: string;
    username: string;
    firstName: string | null;
    lastName: string | null;
    jobTitle: string | null;
  } | null;
  children?: OrgUnit[];
}
export interface OrgUnitsResponse {
  tree: OrgUnit[];
  items: OrgUnit[];
  pagination: Pagination;
}
export interface OrgUnitTransfer {
  id: string;
  fromOrgUnitId: string | null;
  toOrgUnitId: string;
  startDate: string;
  endDate: string | null;
  status: "SCHEDULED" | "ACTIVE" | "COMPLETED" | "CANCELLED";
  note?: string | null;
  fromOrgUnit?: {
    id: string;
    code: string;
    nameI18n: MultiLangValue;
    active?: boolean;
  } | null;
  toOrgUnit?: {
    id: string;
    code: string;
    nameI18n: MultiLangValue;
    active?: boolean;
  } | null;
}
export interface OrgUnitMember {
  id: string;
  username: string;
  firstName: string | null;
  lastName: string | null;
  employeeCode: string | null;
  jobTitle: string | null;
  mbtiType: string | null;
  active: boolean;
  activeTransfer: OrgUnitTransfer | null;
  scheduledTransfer?: OrgUnitTransfer | null;
  scheduledTransfers?: OrgUnitTransfer[];
}
export interface OrgUnitMembersResponse {
  orgUnitId: string;
  mbtiEnabled: boolean;
  mbtiSummary: { introvert: number; extrovert: number; unassessed: number };
  members: OrgUnitMember[];
}
export interface EnterpriseUser {
  id: string;
  username: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  employeeCode: string | null;
  jobTitle: string | null;
  phone: string | null;
  hireDate: string | null;
  birthDate: string | null;
  leaveDate: string | null;
  contentLanguage: "ALL" | "vi" | "zh-TW" | "en";
  mbtiType: string | null;
  canAccessConsole: boolean;
  active: boolean;
  notes: string | null;
  orgUnitId: string | null;
  orgUnit: OrgUnit | null;
  roles: EnterpriseRole[];
  createdAt: string;
  updatedAt: string;
}
export interface UsersResponse {
  items: EnterpriseUser[];
  pagination: Pagination;
  quota: {
    used: number;
    limit: number;
    activeCount: number;
    suspendedCount: number;
    totalCount: number;
  };
  mbti: {
    tested: number;
    untested: number;
    extrovertCount: number;
    introvertCount: number;
  };
}
export interface UserPayload {
  role?: "student" | "instructor" | "admin";
  username?: string;
  email?: string;
  password?: string;
  firstName?: string;
  lastName?: string;
  employeeCode?: string | null;
  jobTitle?: string | null;
  phone?: string | null;
  hireDate?: string | null;
  birthDate?: string | null;
  leaveDate?: string | null;
  contentLanguage?: EnterpriseUser["contentLanguage"];
  mbtiType?: string | null;
  canAccessConsole?: boolean;
  active?: boolean;
  notes?: string | null;
  orgUnitId?: string | null;
  roleIds?: string[];
}
export interface ImportResult {
  results: { row: number; success: boolean; id?: string; error?: string }[];
  created?: number;
  succeeded?: number;
  failed: number;
}
export const RBAC_ACTIONS: RbacAction[] = [
  "view",
  "create",
  "update",
  "review",
  "publish",
  "delete",
];
export const MBTI_TYPES = [
  "INTJ",
  "INTP",
  "ENTJ",
  "ENTP",
  "INFJ",
  "INFP",
  "ENFJ",
  "ENFP",
  "ISTJ",
  "ISFJ",
  "ESTJ",
  "ESFJ",
  "ISTP",
  "ISFP",
  "ESTP",
  "ESFP",
];
