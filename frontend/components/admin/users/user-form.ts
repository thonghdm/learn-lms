import type { EnterpriseUser, UserPayload } from '@/types/admin-org-rbac';
export interface UserDraft {
  firstName: string;
  lastName: string;
  employeeCode: string;
  jobTitle: string;
  phone: string;
  orgUnitId: string;
  hireDate: string;
  birthDate: string;
  leaveDate: string;
  contentLanguage: EnterpriseUser['contentLanguage'];
  mbtiType: string;
  roleIds: string[];
  canAccessConsole: boolean;
  active: boolean;
  notes: string;
  username: string;
  email: string;
  password: string;
}
const BUSINESS_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

function formatBusinessDateInput(iso?: string | null): string {
  if (!iso) return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return new Date(parsed.getTime() + BUSINESS_UTC_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
}

export function userDraft(user?: EnterpriseUser): UserDraft {
  return {
    firstName: user?.firstName ?? '',
    lastName: user?.lastName ?? '',
    employeeCode: user?.employeeCode ?? '',
    jobTitle: user?.jobTitle ?? '',
    phone: user?.phone ?? '',
    orgUnitId: user?.orgUnitId ?? '',
    hireDate: user?.hireDate?.slice(0, 10) ?? '',
    birthDate: user?.birthDate?.slice(0, 10) ?? '',
    leaveDate: formatBusinessDateInput(user?.leaveDate),
    contentLanguage: user?.contentLanguage ?? 'ALL',
    mbtiType: user?.mbtiType ?? '',
    roleIds: user?.roles.map(role => role.id) ?? [],
    canAccessConsole: user?.canAccessConsole ?? false,
    active: user?.active ?? true,
    notes: user?.notes ?? '',
    username: user?.username ?? '',
    email: user?.email ?? '',
    password: '',
  };
}
export function userPayload(form: UserDraft, creating: boolean): UserPayload {
  const empty = creating ? undefined : null;
  return {
    ...form,
    username: creating ? form.username.trim() : undefined,
    email: form.email.trim() || undefined,
    password: form.password || undefined,
    employeeCode: form.employeeCode.trim() || empty,
    orgUnitId: form.orgUnitId || empty,
    mbtiType: form.mbtiType || empty,
    hireDate: form.hireDate || empty,
    birthDate: form.birthDate || empty,
    leaveDate: form.leaveDate || empty,
    roleIds: form.roleIds.length ? form.roleIds : undefined,
  };
}
