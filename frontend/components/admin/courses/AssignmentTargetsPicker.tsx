"use client";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { flattenUnits, userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentPayload,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";
import type {
  EnterpriseUser,
  OrgUnitsResponse,
  RolesResponse,
} from "@/types/admin-org-rbac";
import { MultiPicker } from "./builder/BuilderUI";
import { AssignmentStudioTargetsPicker } from "./AssignmentStudioTargetsPicker";
export type AssignmentTargetsSelection = Pick<
  AssignmentPayload,
  "targetType" | "orgUnitIds" | "roleIds" | "userIds"
>;

export function AssignmentTargetsPicker<T extends AssignmentTargetsSelection>({
  value,
  onChange,
  options,
  mode = "course",
  exclusiveGroup = false,
  hint,
}: {
  value: T;
  onChange: (value: T) => void;
  options?: CourseAssignmentOptions;
  mode?: "course" | "program";
  exclusiveGroup?: boolean;
  hint?: string;
}) {
  if (options)
    return (
      <AssignmentStudioTargetsPicker
        value={value}
        onChange={onChange}
        options={options}
        mode={mode}
      />
    );
  return (
    <LegacyAssignmentTargetsPicker
      value={value}
      onChange={onChange}
      exclusiveGroup={exclusiveGroup}
      hint={hint}
    />
  );
}

function LegacyAssignmentTargetsPicker<T extends AssignmentTargetsSelection>({
  value,
  onChange,
  exclusiveGroup = false,
  hint,
}: {
  value: T;
  onChange: (value: T) => void;
  exclusiveGroup?: boolean;
  hint?: string;
}) {
  const { t, locale } = useLocale();
  const a = t.courseAssignments;
  const group = value.targetType === "GROUP";
  const showUsers = !exclusiveGroup || !group;
  const units = useAdminResource<OrgUnitsResponse>(
    group ? "/admin/org-units?pageSize=1" : null,
  );
  const roles = useAdminResource<RolesResponse>(group ? "/admin/roles" : null);
  const users = useCourseOptions<EnterpriseUser>(
    showUsers ? "/admin/users?paginated=true" : null,
  );
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-info-soft p-3 text-sm text-info">
        {group && !exclusiveGroup ? a.groupUnionHint : hint ?? a.unionHint}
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
      {showUsers ? (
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
      ) : null}
    </div>
  );
}
