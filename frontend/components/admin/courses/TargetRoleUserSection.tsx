"use client";

import { Check, Info, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { userName } from "@/lib/admin-enterprise";
import type { Locale, Messages } from "@/lib/i18n/types";
import type {
  AssignmentOrgUnitOption,
  AssignmentRoleOption,
  AssignmentUserOption,
} from "@/types/admin-course-builder";
import { SelectedTargetChips } from "./TargetOrgUnitSection";

type AudienceCopy = Messages["courseAssignments"]["studio"]["audience"];

export function TargetRoleSection({
  title,
  copy,
  locale,
  totalRoleCount,
  filteredRoles,
  selectedRoleIds,
  roleSearch,
  onRoleSearchChange,
  onToggleRole,
}: {
  title: string;
  copy: AudienceCopy;
  locale: Locale;
  totalRoleCount: number;
  filteredRoles: AssignmentRoleOption[];
  selectedRoleIds: string[];
  roleSearch: string;
  onRoleSearchChange: (value: string) => void;
  onToggleRole: (roleId: string) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {selectedRoleIds.length > 0 ? (
          <Badge variant="secondary">
            {copy.selectedCount(selectedRoleIds.length)}
          </Badge>
        ) : null}
      </div>

      {totalRoleCount > 9 ? (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="h-9 pl-9"
            aria-label={copy.searchRoles}
            placeholder={copy.searchRoles}
            value={roleSearch}
            onChange={(event) => onRoleSearchChange(event.target.value)}
          />
        </div>
      ) : null}

      {filteredRoles.length > 0 ? (
        <div className="max-h-56 overflow-y-auto overscroll-contain pr-0.5">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filteredRoles.map((role) => {
              const name = resolveMultiLang(role.nameI18n, locale);
              const isSelected = selectedRoleIds.includes(role.id);
              return (
                <button
                  key={role.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleRole(role.id)}
                  className={`flex h-11 min-w-0 items-center justify-between gap-2 rounded-lg border px-3 text-left transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background hover:bg-surface-hover"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {isSelected ? (
                      <Check
                        aria-hidden="true"
                        className="size-3.5 shrink-0"
                      />
                    ) : null}
                    <span className="truncate text-sm font-medium">{name}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {copy.memberCount(role.memberCount)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground">
          {copy.noRoles}
        </p>
      )}
    </div>
  );
}

export function TargetUserSection({
  description,
  copy,
  locale,
  orgUnits,
  unitsById,
  userSearch,
  onUserSearchChange,
  userUnitFilter,
  onUserUnitFilterChange,
  onlySelectedUsers,
  onToggleOnlySelectedUsers,
  selectedUserIds,
  selectedUsers,
  selectedUserSet,
  filteredUsersCount,
  visibleUsers,
  remainingUsers,
  allFilteredSelected,
  onToggleAllFilteredUsers,
  onClearSelectedUsers,
  onToggleUser,
  onLoadMoreUsers,
}: {
  description: string;
  copy: AudienceCopy;
  locale: Locale;
  orgUnits: AssignmentOrgUnitOption[];
  unitsById: Map<string, AssignmentOrgUnitOption>;
  userSearch: string;
  onUserSearchChange: (value: string) => void;
  userUnitFilter: string;
  onUserUnitFilterChange: (value: string) => void;
  onlySelectedUsers: boolean;
  onToggleOnlySelectedUsers: () => void;
  selectedUserIds: string[];
  selectedUsers: AssignmentUserOption[];
  selectedUserSet: Set<string>;
  filteredUsersCount: number;
  visibleUsers: AssignmentUserOption[];
  remainingUsers: number;
  allFilteredSelected: boolean;
  onToggleAllFilteredUsers: () => void;
  onClearSelectedUsers: () => void;
  onToggleUser: (userId: string) => void;
  onLoadMoreUsers: () => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-5 text-muted-foreground">
        <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
        <span>{description}</span>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="h-10 pl-9"
            aria-label={copy.searchUsers}
            placeholder={copy.searchUsers}
            value={userSearch}
            onChange={(event) => onUserSearchChange(event.target.value)}
          />
        </div>
        <div className="w-full shrink-0 sm:w-56">
          <Select value={userUnitFilter} onValueChange={onUserUnitFilterChange}>
            <SelectTrigger className="h-10 w-full" aria-label={copy.filterUnit}>
              <SelectValue placeholder={copy.allUnits} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">{copy.allUnits}</SelectItem>
              {orgUnits.map((unit) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {resolveMultiLang(unit.nameI18n, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!filteredUsersCount}
            onClick={onToggleAllFilteredUsers}
            className="inline-flex items-center gap-2 font-medium text-primary hover:underline disabled:pointer-events-none disabled:opacity-50"
          >
            <span
              aria-hidden="true"
              className={`inline-flex size-4 items-center justify-center rounded border ${
                allFilteredSelected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-muted-foreground/35 bg-background"
              }`}
            >
              {allFilteredSelected ? <Check className="size-3" /> : null}
            </span>
            {copy.selectAllFiltered(filteredUsersCount)}
          </button>
          {selectedUserIds.length > 0 ? (
            <button
              type="button"
              onClick={onToggleOnlySelectedUsers}
              className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                onlySelectedUsers
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {copy.selectedOnlyUsers(selectedUserIds.length)}
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <span>{copy.selectedUsersCount(selectedUserIds.length)}</span>
          {selectedUserIds.length > 0 ? (
            <button
              type="button"
              onClick={onClearSelectedUsers}
              className="font-medium text-primary hover:underline"
            >
              {copy.clearSelectedUsers}
            </button>
          ) : null}
        </div>
      </div>

      <SelectedTargetChips
        items={selectedUsers.map((user) => ({
          id: user.id,
          name: userName(user),
        }))}
        maxWidthClass="max-w-[160px]"
        getRemoveLabel={copy.removeUser}
        onRemove={onToggleUser}
      />

      {visibleUsers.length > 0 ? (
        <div className="max-h-72 overflow-y-auto overscroll-contain rounded-lg border bg-background">
          <div className="divide-y">
            {visibleUsers.map((user) => {
              const isSelected = selectedUserSet.has(user.id);
              const unitName = user.orgUnitId
                ? resolveMultiLang(
                    unitsById.get(user.orgUnitId)?.nameI18n,
                    locale,
                  )
                : null;
              return (
                <button
                  key={user.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onToggleUser(user.id)}
                  className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-primary/8 hover:bg-primary/12"
                      : "hover:bg-surface-hover"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/35 bg-background"
                    }`}
                  >
                    {isSelected ? <Check className="size-3" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {userName(user)}
                    </span>
                    {user.employeeCode || user.username ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {user.employeeCode ?? user.username}
                      </span>
                    ) : null}
                  </span>
                  {unitName ? (
                    <span className="max-w-[180px] shrink-0 truncate text-xs text-muted-foreground">
                      {unitName}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {remainingUsers > 0 ? (
            <div className="border-t p-2 text-center">
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={onLoadMoreUsers}
              >
                {copy.loadMoreUsers(remainingUsers)}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
          {copy.noUsers}
        </p>
      )}
    </div>
  );
}
