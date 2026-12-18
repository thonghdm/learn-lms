import api from "@/lib/api";
import type {
  PageResponse,
  CourseBuilderDetail,
  CourseSettingsPayload,
} from "@/types/admin-course-builder";
import type { Locale } from "@/lib/i18n/types";
import type { MultiLangValue } from "@/components/admin/shared/MultiLangInput";
export const deliveryModes = ["ONLINE", "OFFLINE"] as const;
export const enrollmentModes = [
  "PUBLIC",
  "ASSIGNED_ONLY",
  "APPROVAL_REQUIRED",
] as const;
export const courseStatuses = ["DRAFT", "PUBLISHED", "ARCHIVED"] as const;
export const assignmentPolicies = [
  "AUTO_ENROLL",
  "SELF_ENROLL",
  "APPROVAL_REQUIRED",
] as const;
export const requestStatuses = ["PENDING", "APPROVED", "REJECTED"] as const;
export const courseListTabs = [
  "courses",
  "programs",
  "course-assignments",
  "program-assignments",
  "enrollment-requests",
  "enrollments",
] as const;
export function localDateTime(iso: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
export function moveItem<T>(items: T[], from: number, to: number) {
  if (to < 0 || to >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export async function allPages<T>(
  url: string,
  signal?: AbortSignal,
): Promise<T[]> {
  const load = async (page: number) =>
    (
      await api.get<PageResponse<T>>(url, {
        params: { page, pageSize: 50 },
        signal,
      })
    ).data;
  const first = await load(1);
  const pages = await Promise.all(
    Array.from(
      { length: Math.max(0, first.pagination.totalPages - 1) },
      (_, index) => load(index + 2),
    ),
  );
  return [...first.items, ...pages.flatMap((page) => page.items)];
}
export function settingsFor(
  course?: CourseBuilderDetail,
): CourseSettingsPayload {
  return {
    title: course?.title ?? "",
    code: course?.code ?? "",
    description: course?.description ?? "",
    imageUrl: course?.imageUrl ?? "",
    price: course?.price ?? 0,
    instructorId: course?.authorId ?? "",
    status: course?.status ?? "DRAFT",
    isPublic: course?.isPublic ?? false,
    enrollmentMode: course?.enrollmentMode ?? "PUBLIC",
    primaryLanguage: course?.primaryLanguage ?? "vi",
    trainingHours: course?.trainingHours ?? null,
    certificationEnabled: course?.certificationEnabled ?? false,
    requireAttendanceForCompletion:
      course?.requireAttendanceForCompletion ?? false,
    certificateTemplateId: course?.certificateTemplateId ?? null,
    surveyTemplateId: course?.surveyTemplateId ?? null,
    tagIds: course?.tags.map((tag) => tag.id) ?? [],
  };
}
export function languageOptions(labels: Record<Locale, string>) {
  return (["vi", "zh-TW", "en"] as const).map((value) => ({
    value,
    label: labels[value],
  }));
}
export function hasUnsavedChanges(before: unknown, after: unknown) {
  return JSON.stringify(before) !== JSON.stringify(after);
}
export function generateCourseCode(): string {
  return `CRS-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}
export function displayCourseCode(
  code: string | null | undefined,
  id: string,
): string {
  const clean = code?.trim();
  if (clean) return clean;
  return `CRS-${id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}
export type NamedChoice = { id: string; nameI18n: MultiLangValue };
