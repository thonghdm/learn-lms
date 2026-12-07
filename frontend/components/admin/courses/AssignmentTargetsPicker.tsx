"use client";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { flattenUnits, userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AssignmentPayload } from "@/types/admin-course-builder";
import type {
  EnterpriseUser,
  OrgUnitsResponse,
  RolesResponse,
} from "@/types/admin-org-rbac";
import { MultiPicker } from "./builder/BuilderUI";
export function AssignmentTargetsPicker({
  value,
  onChange,
}: {
  value: AssignmentPayload;
  onChange: (value: AssignmentPayload) => void;
}) {
  const { t, locale } = useLocale();
  const a = t.courseAssignments;
  const group = value.targetType === "GROUP";
  const units = useAdminResource<OrgUnitsResponse>(
    group ? "/admin/org-units?pageSize=1" : null,
  );
  const roles = useAdminResource<RolesResponse>(group ? "/admin/roles" : null);
  const users = useCourseOptions<EnterpriseUser>("/admin/users?paginated=true");
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-info-soft p-3 text-sm text-info">
        {a.unionHint}
      </p>
      {group ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <EnterpriseState
            loading={units.loading}
            error={units.error}
            retry={units.reload}
          >
            <MultiPicker
              label={a.orgUnits}
              value={value.orgUnitIds}
              onChange={(ids) => onChange({ ...value, orgUnitIds: ids })}
              options={flattenUnits(units.data?.tree ?? []).map((unit) => ({
                value: unit.id,
                label: resolveMultiLang(unit.nameI18n, locale),
              }))}
            />
          </EnterpriseState>
          <EnterpriseState
            loading={roles.loading}
            error={roles.error}
            retry={roles.reload}
          >
            <MultiPicker
              label={a.roles}
              value={value.roleIds}
              onChange={(ids) => onChange({ ...value, roleIds: ids })}
              options={(roles.data?.items ?? []).map((role) => ({
                value: role.id,
                label: resolveMultiLang(role.nameI18n, locale),
              }))}
            />
          </EnterpriseState>
        </div>
      ) : null}
      <EnterpriseState
        loading={users.loading}
        error={users.error}
        retry={users.reload}
      >
        <MultiPicker
          label={a.users}
          value={value.userIds}
          onChange={(ids) => onChange({ ...value, userIds: ids })}
          options={users.data
            .filter((user) => user.active)
            .map((user) => ({ value: user.id, label: userName(user) }))}
        />
      </EnterpriseState>
    </div>
  );
}
