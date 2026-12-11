"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { RoleEditor } from "@/components/admin/roles/RoleEditor";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  EnterpriseRole,
  ModuleMatrix,
  RolesResponse,
} from "@/types/admin-org-rbac";

export default function RoleEditorPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLocale();
  const creating = id === "new";
  const list = useAdminResource<RolesResponse>("/admin/roles");
  const detail = useAdminResource<EnterpriseRole & { modules: ModuleMatrix }>(
    creating ? null : `/admin/roles/${encodeURIComponent(id)}`,
  );
  const modules = detail.data?.modules ?? list.data?.modules;
  return (
    <div className="space-y-5">
      <Link
        href="/admin/roles"
        className="text-sm text-primary hover:underline"
      >
        {t.common.admin.back}
      </Link>
      <AdminPageHeader
        title={creating ? t.roles.createTitle : t.roles.editTitle}
        description={t.roles.hierarchyHint}
      />
      <EnterpriseState
        skeletonVariant="form"
        loading={
          creating ? list.loading && !list.data : detail.loading && !detail.data
        }
        error={
          creating ? list.error : detail.error || (!modules ? list.error : null)
        }
        retry={() => {
          list.reload();
          detail.reload();
        }}
      >
        {modules && (creating || detail.data) ? (
          <RoleEditor
            key={id}
            role={detail.data ?? undefined}
            modules={modules}
            nextLevel={
              Math.max(
                1,
                ...(list.data?.items.map((role) => role.level) ?? []),
              ) + 1
            }
          />
        ) : null}
      </EnterpriseState>
    </div>
  );
}
