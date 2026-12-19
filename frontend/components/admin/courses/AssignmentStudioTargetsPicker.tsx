"use client";

import { AlertTriangle, Info } from "lucide-react";
import { pillStyles } from "@/components/ui/pill-styles";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseAssignmentOptions } from "@/types/admin-course-builder";
import { TargetOrgUnitSection } from "./TargetOrgUnitSection";
import { TargetRoleSection, TargetUserSection } from "./TargetRoleUserSection";
import {
  type AssignmentAudienceSelection,
  estimateAssignmentRecipients,
  useAssignmentTargetsPicker,
} from "./useAssignmentTargetsPicker";

export type { AssignmentAudienceSelection };
export { estimateAssignmentRecipients };

export function AssignmentStudioTargetsPicker<
  T extends AssignmentAudienceSelection,
>({
  value,
  onChange,
  options,
  mode = "course",
  groupDescriptionOverride,
  individualDescriptionOverride,
}: {
  value: T;
  onChange: (value: T) => void;
  options: CourseAssignmentOptions;
  mode?: "course" | "program";
  groupDescriptionOverride?: string;
  individualDescriptionOverride?: string;
}) {
  const { t, locale } = useLocale();
  const a = t.courseAssignments;
  const copy = a.studio.audience;

  const picker = useAssignmentTargetsPicker({
    value,
    onChange,
    options,
    locale,
  });

  const individualDescription =
    individualDescriptionOverride ??
    (mode === "program"
      ? copy.programIndividualDescription
      : copy.individualDescription);

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border bg-muted/40 p-1">
        <button
          type="button"
          onClick={() => picker.updateTargetType("GROUP")}
          aria-pressed={value.targetType === "GROUP"}
          className={`rounded-md px-4 py-1.5 text-sm font-medium ${pillStyles(value.targetType === "GROUP")}`}
        >
          {a.group}
        </button>
        <button
          type="button"
          onClick={() => picker.updateTargetType("INDIVIDUAL")}
          aria-pressed={value.targetType === "INDIVIDUAL"}
          className={`rounded-md px-4 py-1.5 text-sm font-medium ${pillStyles(value.targetType === "INDIVIDUAL")}`}
        >
          {a.individual}
        </button>
      </div>

      {value.targetType === "GROUP" ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-5 text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {groupDescriptionOverride ??
                (mode === "program"
                  ? copy.programGroupDescription
                  : copy.groupDescription)}
              {!groupDescriptionOverride && <> {a.groupUnionHint}</>}
            </span>
          </div>

          <TargetOrgUnitSection
            title={a.orgUnits}
            copy={copy}
            locale={locale}
            selectedCount={value.orgUnitIds.length}
            unitSearch={picker.unitSearch}
            onUnitSearchChange={picker.setUnitSearch}
            showEmptyUnits={picker.showEmptyUnits}
            onShowEmptyUnitsChange={picker.setShowEmptyUnits}
            emptyUnitCount={picker.emptyUnitCount}
            hasNestedUnits={picker.hasNestedUnits}
            onToggleAllUnits={picker.toggleAllUnits}
            selectedUnits={picker.selectedUnits}
            visibleUnits={picker.visibleUnits}
            childrenByParent={picker.childrenByParent}
            expandedUnits={picker.expandedUnits}
            selectedUnitSet={picker.selectedUnitSet}
            inheritedUnitSet={picker.inheritedUnitSet}
            directMemberCounts={picker.directMemberCounts}
            onToggleUnitExpanded={picker.toggleUnitExpanded}
            onToggleUnit={(unitId) => picker.toggleId("orgUnitIds", unitId)}
          />

          <div className="flex items-center py-0.5" role="separator">
            <div className="h-px flex-1 bg-border" />
            <span className="mx-3 inline-flex items-center rounded-full border bg-muted/70 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
              {copy.orDivider}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <TargetRoleSection
            title={a.roles}
            copy={copy}
            locale={locale}
            totalRoleCount={options.roles.length}
            filteredRoles={picker.filteredRoles}
            selectedRoleIds={value.roleIds}
            roleSearch={picker.roleSearch}
            onRoleSearchChange={picker.setRoleSearch}
            onToggleRole={(roleId) => picker.toggleId("roleIds", roleId)}
          />

          {picker.groupAudienceCounts ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs leading-5 text-foreground"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-warning"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-warning">
                  {copy.bothGroupsTitle}
                </p>
                <p className="tabular-nums text-foreground/90">
                  {copy.bothGroupsSummary(
                    picker.groupAudienceCounts.unitUsers,
                    picker.groupAudienceCounts.roleUsers,
                    picker.groupAudienceCounts.totalUsers,
                  )}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <TargetUserSection
          description={individualDescription}
          copy={copy}
          locale={locale}
          orgUnits={options.orgUnits}
          unitsById={picker.unitsById}
          userSearch={picker.userSearch}
          onUserSearchChange={picker.updateUserSearch}
          userUnitFilter={picker.userUnitFilter}
          onUserUnitFilterChange={picker.updateUserUnitFilter}
          onlySelectedUsers={picker.onlySelectedUsers}
          onToggleOnlySelectedUsers={() =>
            picker.setOnlySelectedUsers((current) => !current)
          }
          selectedUserIds={value.userIds}
          selectedUsers={picker.selectedUsers}
          selectedUserSet={picker.selectedUserSet}
          filteredUsersCount={picker.filteredUsers.length}
          visibleUsers={picker.visibleUsers}
          remainingUsers={picker.remainingUsers}
          allFilteredSelected={picker.allFilteredSelected}
          onToggleAllFilteredUsers={picker.toggleAllFilteredUsers}
          onClearSelectedUsers={picker.clearSelectedUsers}
          onToggleUser={(userId) => picker.toggleId("userIds", userId)}
          onLoadMoreUsers={picker.loadMoreUsers}
        />
      )}
    </div>
  );
}
