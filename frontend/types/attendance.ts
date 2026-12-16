import type { TeamPagination, LocalizedName } from "./team-center";
export type SessionStatus =
  "SCHEDULED" | "CHECK_IN_OPEN" | "CHECK_OUT_OPEN" | "CLOSED" | "CANCELLED";
export type AttendanceStatus =
  "REGISTERED" | "CHECKED_IN" | "CHECKED_OUT" | "ABSENT" | "CANCELLED";
export interface OfflineSession {
  id: string;
  courseId: string;
  title: string;
  location: string | null;
  note?: string | null;
  startsAt: string;
  endsAt: string;
  serverNow: string;
  capacity: number | null;
  proctorUserId: string;
  requireLearnerSignature: boolean;
  requireCheckOut: boolean;
  status: SessionStatus;
  proctorSigned: boolean;
  proctorSignedAt: string | null;
  registeredCount: number;
  remainingSeats: number | null;
  presentCount: number;
  checkedInCount: number;
  checkedOutCount: number;
  absentCount: number;
  canStartCheckIn: boolean;
  expired: boolean;
  course?: {
    id: string;
    title: string;
    code?: string | null;
    learnerDisplayOrder?: number;
    createdAt?: string;
    deliveryMode: string;
    timezone?: string;
  };
  proctor?: {
    id: string;
    username: string;
    firstName?: string | null;
    lastName?: string | null;
  };
  myStatus?: AttendanceStatus | null;
}
export interface SessionInput {
  title: string;
  location: string;
  note?: string | null;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  proctorUserId: string;
  requireLearnerSignature: boolean;
  requireCheckOut: boolean;
}
export interface AttendanceQr {
  serverNow: string;
  token: string;
  phase: "IN" | "OUT";
  expiresAt: string;
  refreshAfterSeconds: number;
  scanUrl: string;
}
export interface AttendanceResolve {
  session: OfflineSession;
  phase: "IN" | "OUT";
  requireLearnerSignature: boolean;
  status: AttendanceStatus;
}
export interface AttendanceRosterItem {
  id: string;
  userId: string;
  status: AttendanceStatus;
  learnerSigned: boolean;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  user: {
    id: string;
    username: string;
    firstName: string | null;
    lastName: string | null;
    employeeCode: string | null;
    orgUnit: { nameI18n: LocalizedName } | null;
  };
}
export interface AttendanceRoster {
  summary: {
    expected: number;
    present: number;
    absent: number;
    checkedOut: number;
  };
  sessionMeta: OfflineSession;
  items: AttendanceRosterItem[];
  pagination: TeamPagination;
}

export interface SessionOptions {
  permissions?: { create: boolean; update: boolean; delete: boolean };
  users: {
    id: string;
    username: string;
    firstName?: string | null;
    lastName?: string | null;
    employeeCode: string | null;
    orgUnitId?: string | null;
    orgUnit?: { id: string; nameI18n: LocalizedName } | null;
    isEnrolled?: boolean;
  }[];
  units: {
    id: string;
    code: string;
    nameI18n: LocalizedName;
    parentId?: string | null;
  }[];
}
