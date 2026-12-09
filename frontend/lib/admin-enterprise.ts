import { isAxiosError } from "axios";
import type { Messages } from "@/lib/i18n";
import type { EnterpriseUser, OrgUnit } from "@/types/admin-org-rbac";

export function enterpriseError(error: unknown, t: Messages): string {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 401) return t.common.admin.unauthorized;
  if (status === 403) return t.common.admin.forbidden;
  if (status === 404) return t.common.admin.notFound;
  if (status === 409) return t.common.admin.conflict;
  if (status === 400) return t.common.admin.invalid;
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
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
