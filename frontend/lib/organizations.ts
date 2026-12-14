import { HttpResponseError } from "./api-error";
import { handleUnauthorizedResponse } from "./auth-client";

export const modules = [
  "teams",
  "assessments",
  "certifications",
  "reminders",
  "reports",
] as const;
export const moduleNames: Record<string, string> = {
  teams: "Teams & training",
  assessments: "Quizzes",
  certifications: "Certifications",
  reminders: "Reminders",
  reports: "Progress reports",
};
export const learningModes = [
  {
    value: "professional",
    label: "Professional",
    description: "Team training, assessments, and reporting",
  },
  {
    value: "academic",
    label: "Academic",
    description: "Course completion and certificates",
  },
];
export interface Organization {
  id: string;
  name: string;
  mode: string;
  timezone: string;
  modules: string[];
  role: string;
  email?: { enabled: boolean; configured: boolean };
}
export interface Member {
  id: string;
  userId: string;
  role: string;
  active: boolean;
  departmentId: string | null;
  user: { username: string; email: string };
}
export interface Department {
  id: string;
  name: string;
}
export interface Team {
  id: string;
  name: string;
  departmentId: string | null;
  members: { membershipId: string; isManager: boolean }[];
}
export interface Question {
  type: string;
  prompt: string;
  options: string[];
  correctIndex?: number;
}
export interface Quiz {
  passPercent: number;
  maxAttempts: number | null;
  questions: Question[];
}
export interface CourseLesson {
  id?: string;
  title: string;
  content?: string;
  videoUrl?: string | null;
}
export interface Course {
  id: string;
  title: string;
  description: string;
  lessons: CourseLesson[];
  quiz: Quiz | null;
  certificationEnabled: boolean;
  validityMonths: number | null;
  renewalMode: string;
  canEdit: boolean;
}
export interface Certificate {
  id: string;
  courseTitle: string;
  userId: string;
  issuedAt: string | null;
  expiresAt: string | null;
  legacy: boolean;
  user?: { username: string };
}
export interface Cycle {
  id: string;
  assignmentId: string;
  sequence: number;
  mode: string;
  dueAt: string | null;
  completedAt: string | null;
  completedLessons: string[];
  snapshot: Omit<Course, "id" | "canEdit">;
  assignment: { cancelledAt: string | null };
  attempts: { id: string; score: number; passed: boolean }[];
  certificate: Certificate | null;
}
export interface Notice {
  id: string;
  subject: string;
  message: string;
  createdAt: string;
  readAt: string | null;
}
export interface Delivery {
  id: string;
  recipient: string;
  subject: string;
  emailStatus: string;
  attempts: number;
  lastError: string | null;
}
export interface ReportRow {
  assignmentId: string;
  employee: string;
  course: string;
  progress: number;
  status: string;
  certification: string;
  dueAt: string | null;
  expiresAt: string | null;
  quizScore: number | null;
  cycle: number;
  department: string;
  teams: string;
}
export interface Report {
  rows: ReportRow[];
  summary: {
    total: number;
    completed: number;
    overdue: number;
    expired: number;
  };
}
export async function organizationRequest<T>(
  token: string,
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const timeout = AbortSignal.timeout(15_000);
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001"}/organizations${path}`,
    {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
  ).catch((error: unknown) => {
    if (error instanceof TypeError)
      throw new DOMException(error.message, "NetworkError");
    throw error;
  });
  if (!response.ok) {
    const error = await response.json().catch((error: unknown) => {
      if (signal?.aborted || timeout.aborted) throw error;
      return {};
    });
    const serverMessage = Array.isArray(error.message)
      ? error.message
          .filter(
            (item: unknown): item is string =>
              typeof item === "string" && Boolean(item.trim()),
          )
          .join(". ")
      : typeof error.message === "string"
        ? error.message.trim()
        : "";
    if (response.status === 401) {
      void handleUnauthorizedResponse();
    }
    throw new HttpResponseError(response.status, serverMessage || undefined);
  }
  return response.json();
}
export function displayDate(
  value: string | null,
  timezone = "UTC",
  intlTag = "en",
) {
  return value
    ? new Intl.DateTimeFormat(intlTag, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: timezone,
      }).format(new Date(value))
    : "—";
}
export const control =
  "mt-1.5 block min-h-9 [@media(pointer:coarse)]:min-h-11 w-full rounded-md border border-input bg-card px-3 py-1.5 text-base font-normal text-foreground transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50 md:text-sm";
export const fieldLabel = "block text-sm font-semibold text-foreground";
export const check = "size-4 shrink-0 accent-primary";
export const panel = "rounded-xl border bg-card text-card-foreground space-y-4 p-5 sm:p-6";
