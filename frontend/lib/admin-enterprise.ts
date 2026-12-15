import { classifyApiError } from "./api-error";
import { downloadBlob } from "./blob-utils";
import { isAxiosError } from "axios";
import type { Messages } from "@/lib/i18n";
import type { EnterpriseUser, OrgUnit } from "@/types/admin-org-rbac";

const errorDetails = new Map<
  string,
  keyof Messages["common"]["admin"]["errorDetails"]
>([
  ["Code required", "unitCodeRequired"],
  ["nameI18n requires at least one language", "nameRequired"],
  ["nameI18n must be an object", "nameRequired"],
  ["Parent unit not found", "parentMissing"],
  ["Circular org-unit ancestry", "parentCycle"],
  ["Choose managerAccount or managerUserId", "managerChoice"],
  ["Unit has children or assigned users", "unitInUse"],
  ["Offline course required", "offlineCourseRequired"],
  ["startsAt must be before endsAt", "sessionDates"],
  ["Session list changed. Reload and try again.", "sessionOrderChanged"],
  ["Only scheduled sessions can be edited", "sessionEditClosed"],
  ["Capacity is below registered count", "sessionCapacity"],
]);

export function enterpriseError(error: unknown, t: Messages): string {
  const response = isAxiosError<{
    message?: unknown;
    code?: unknown;
    emptyChapters?: unknown;
  }>(error)
    ? error.response
    : undefined;
  const status = response?.status;
  const code =
    typeof response?.data?.code === "string" ? response.data.code : undefined;
  if (code === "COURSE_STRUCTURE_PROTECTED")
    return t.courseBuilder.structureProtectedError;
  if (code === "COURSE_PUBLISH_NO_CHAPTERS")
    return t.courseBuilder.publishNoChaptersError;
  if (code === "COURSE_PUBLISH_EMPTY_CHAPTERS") {
    const chapters = Array.isArray(response?.data?.emptyChapters)
      ? response.data.emptyChapters.filter(
          (item): item is string => typeof item === "string",
        )
      : [];
    return t.courseBuilder.publishEmptyChaptersError(chapters);
  }
  if (code === "COURSE_DUPLICATE_MEDIA_RESTRICTED")
    return t.courses.toasts.duplicateMediaRestricted;
  if (code === "COURSE_PUBLIC_REQUIRES_PUBLISHED")
    return t.courseBuilder.publicRequiresPublishedError;
  if (status === 400 || status === 409) {
    const message = response?.data?.message;
    if (message === "Session has linked coursework")
      return t.offlineCourseAdmin.sessionHasCoursework;
    const messages = Array.isArray(message) ? message : [message];
    const details = new Set<string>();
    for (const item of messages) {
      const key = typeof item === "string" ? errorDetails.get(item) : undefined;
      if (key) details.add(t.common.admin.errorDetails[key]);
    }
    if (details.size) return [...details].join(" ");
  }
  if (status === 401) return t.common.admin.unauthorized;
  if (status === 403) return t.common.admin.forbidden;
  if (status === 404) return t.common.admin.notFound;
  if (status === 409) return t.common.admin.conflict;
  if (status === 400) return t.common.admin.invalid;
  const { kind } = classifyApiError(error);
  if (kind === "timeout") return t.common.loading.timeoutError;
  if (kind === "network") return t.common.loading.networkError;
  return t.common.admin.failed;
}
export function flattenUnits(tree: OrgUnit[]): OrgUnit[] {
  return tree.flatMap((unit) => [unit, ...flattenUnits(unit.children ?? [])]);
}
export function userName(
  user: Pick<EnterpriseUser, "firstName" | "lastName" | "username">,
) {
  return (
    [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username
  );
}
export function downloadCsv(blob: Blob, filename: string) {
  downloadBlob(blob, filename);
}
