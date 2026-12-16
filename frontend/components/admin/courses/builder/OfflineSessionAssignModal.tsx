"use client";
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { AttendanceDialog } from "@/components/team-center/attendance-dialog";
import { TeamState } from "@/components/team-center/team-shared";
import { useAdminResource } from "@/hooks/useAdminResource";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AttendanceRoster,
  OfflineSession,
  SessionOptions,
} from "@/types/attendance";

function displayUserName(user: {
  username: string;
  firstName?: string | null;
  lastName?: string | null;
}) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username;
}

export function OfflineSessionAssignModal({
  basePath,
  session,
  options,
  optionsLoading,
  optionsError,
  onRetryOptions,
  busy,
  run,
  onAssigned,
  onClose,
}: {
  basePath: string;
  session: OfflineSession;
  options: SessionOptions;
  optionsLoading: boolean;
  optionsError: unknown;
  onRetryOptions: () => void;
  busy: boolean;
  run: <T>(
    work: () => Promise<T>,
    success?: string | ((result: T) => string),
  ) => Promise<boolean>;
  onAssigned: () => void;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const d = t.attendance;
  const o = t.offlineCourseAdmin;
  const assignedResource = useAdminResource<AttendanceRoster>(
    `${basePath}/${session.id}/attendance-sheet`,
  );

  const [mode, setMode] = useState<"users" | "units">("users");
  const [pickerSearch, setPickerSearch] = useState("");
  const [assignedSearch, setAssignedSearch] = useState("");
  const [userIds, setUserIds] = useState<string[]>([]);
  const [orgUnitIds, setOrgUnitIds] = useState<string[]>([]);
  const [activeAction, setActiveAction] = useState<"assign" | { removeUserId: string } | null>(null);

  const assignedItems = useMemo(
    () =>
      (assignedResource.data?.items ?? []).filter(
        (item) => item.status !== "CANCELLED",
      ),
    [assignedResource.data],
  );
  const assignedUserIds = useMemo(
    () => new Set(assignedItems.map((item) => item.userId)),
    [assignedItems],
  );

  const { unassignedUsers, unitOptions, unitMemberMap } = useMemo(() => {
    const unitParents = new Map(
      options.units.map((unit) => [unit.id, unit.parentId]),
    );
    const membersByUnit = new Map<string, string[]>();
    const available = options.users.filter(
      (u) => u.isEnrolled && !assignedUserIds.has(u.id),
    );

    for (const user of available) {
      let unitId: string | null | undefined = user.orgUnitId;
      const visited = new Set<string>();
      while (unitId && unitParents.has(unitId) && !visited.has(unitId)) {
        visited.add(unitId);
        const list = membersByUnit.get(unitId) ?? [];
        list.push(user.id);
        membersByUnit.set(unitId, list);
        unitId = unitParents.get(unitId);
      }
    }

    const units = options.units
      .filter((unit) => (membersByUnit.get(unit.id)?.length ?? 0) > 0)
      .map((unit) => {
        const name = resolveMultiLang(unit.nameI18n, locale) || unit.code;
        const count = membersByUnit.get(unit.id)?.length ?? 0;
        return {
          id: unit.id,
          name,
          label: o.unitRemainingCount(name, count),
        };
      });

    return {
      unassignedUsers: available.map((u) => {
        const unitName = u.orgUnit
          ? resolveMultiLang(u.orgUnit.nameI18n, locale)
          : "";
        return {
          id: u.id,
          name: displayUserName(u),
          meta: [u.employeeCode, unitName].filter(Boolean).join(" · "),
          searchText: [
            displayUserName(u),
            u.username,
            u.employeeCode,
            unitName,
          ]
            .filter(Boolean)
            .join(" ")
            .toLocaleLowerCase(),
        };
      }),
      unitOptions: units,
      unitMemberMap: membersByUnit,
    };
  }, [options, assignedUserIds, locale, o]);

  const selectedCount = useMemo(() => {
    const unique = new Set(userIds);
    for (const unitId of orgUnitIds) {
      for (const uid of unitMemberMap.get(unitId) ?? []) {
        unique.add(uid);
      }
    }
    return unique.size;
  }, [userIds, orgUnitIds, unitMemberMap]);

  const pickerQuery = pickerSearch.trim().toLocaleLowerCase();
  const visibleUsers = unassignedUsers.filter((u) =>
    u.searchText.includes(pickerQuery),
  );
  const visibleUnits = unitOptions.filter((u) =>
    u.name.toLocaleLowerCase().includes(pickerQuery),
  );

  const assignedQuery = assignedSearch.trim().toLocaleLowerCase();
  const visibleAssigned = assignedItems.filter((item) => {
    const unitName = item.user.orgUnit
      ? resolveMultiLang(item.user.orgUnit.nameI18n, locale)
      : "";
    return [
      displayUserName(item.user),
      item.user.username,
      item.user.employeeCode,
      unitName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase()
      .includes(assignedQuery);
  });

  const disabled = busy || assignedResource.loading || Boolean(assignedResource.error);

  const toggleAllVisibleUsers = () => {
    const visibleIds = visibleUsers.map((u) => u.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => userIds.includes(id));
    if (allSelected) {
      const visibleSet = new Set(visibleIds);
      setUserIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setUserIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const assignSelected = async () => {
    setActiveAction("assign");
    try {
      const saved = await run(
        () =>
          api.post<{ addedCount: number; alreadyRegisteredCount: number }>(
            `${basePath}/${session.id}/roster`,
            { userIds, orgUnitIds },
          ),
        ({ data }) => o.assignmentResult(data.addedCount, data.alreadyRegisteredCount),
      );
      if (saved) {
        setUserIds([]);
        setOrgUnitIds([]);
        onAssigned();
        assignedResource.reloadFresh();
      } else {
        assignedResource.reloadFresh();
      }
    } finally {
      setActiveAction(null);
    }
  };

  const removeLearner = async (userId: string) => {
    setActiveAction({ removeUserId: userId });
    try {
      const removed = await run(
        () => api.delete(`${basePath}/${session.id}/roster/${userId}`),
        o.removedFromSession,
      );
      if (removed) {
        onAssigned();
        assignedResource.reloadFresh();
      } else {
        assignedResource.reloadFresh();
      }
    } finally {
      setActiveAction(null);
    }
  };

  const allVisibleUsersChecked =
    visibleUsers.length > 0 &&
    visibleUsers.every((u) => userIds.includes(u.id));

  return (
    <AttendanceDialog
      title={d.assign}
      description={session.title}
      busy={busy}
      className="sm:max-w-4xl"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-3 rounded-xl border p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">{o.addLearners}</h3>
            <Tabs
              value={mode}
              onValueChange={(value) => setMode(value as "users" | "units")}
            >
              <TabsList className="h-8">
                <TabsTrigger value="users" className="px-2.5 text-xs">
                  {t.teamCenter.employee} ({unassignedUsers.length})
                </TabsTrigger>
                <TabsTrigger value="units" className="px-2.5 text-xs">
                  {t.teamCenter.unit} ({unitOptions.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
          <p className="text-xs text-muted-foreground">{o.enrolledOnly}</p>
          <TeamState
            loading={optionsLoading}
            error={optionsError}
            retry={onRetryOptions}
          >
            <div className="flex items-center gap-2">
              <Input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                aria-label={t.common.admin.search}
                placeholder={t.common.admin.search}
                disabled={disabled}
              />
              {mode === "users" && visibleUsers.length > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={disabled}
                  onClick={toggleAllVisibleUsers}
                >
                  {allVisibleUsersChecked ? o.clearSelection : o.selectAll}
                </Button>
              ) : null}
            </div>
            <div className="h-64 space-y-1 overflow-y-auto rounded-lg border bg-muted/10 p-2">
              {mode === "users" ? (
                visibleUsers.length ? (
                  visibleUsers.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-surface-hover"
                    >
                      <Checkbox
                        id={`assign-user-${u.id}`}
                        className="mt-0.5"
                        checked={userIds.includes(u.id)}
                        disabled={disabled}
                        onCheckedChange={(checked) =>
                          setUserIds((prev) =>
                            checked
                              ? [...prev, u.id]
                              : prev.filter((id) => id !== u.id),
                          )
                        }
                      />
                      <Label
                        htmlFor={`assign-user-${u.id}`}
                        className="min-w-0 flex-1 cursor-pointer flex-col items-start gap-0.5 font-normal"
                      >
                        <span className="block truncate text-sm font-medium">
                          {u.name}
                        </span>
                        {u.meta ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {u.meta}
                          </span>
                        ) : null}
                      </Label>
                    </div>
                  ))
                ) : (
                  <p className="p-3 text-center text-sm text-muted-foreground">
                    {unassignedUsers.length === 0
                      ? o.allAssigned
                      : t.common.admin.noOptions}
                  </p>
                )
              ) : visibleUnits.length ? (
                visibleUnits.map((unit) => (
                  <div
                    key={unit.id}
                    className="flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-surface-hover"
                  >
                    <Checkbox
                      id={`assign-unit-${unit.id}`}
                      checked={orgUnitIds.includes(unit.id)}
                      disabled={disabled}
                      onCheckedChange={(checked) =>
                        setOrgUnitIds((prev) =>
                          checked
                            ? [...prev, unit.id]
                            : prev.filter((id) => id !== unit.id),
                        )
                      }
                    />
                    <Label
                      htmlFor={`assign-unit-${unit.id}`}
                      className="min-w-0 flex-1 cursor-pointer text-sm font-normal"
                    >
                      {unit.label}
                    </Label>
                  </div>
                ))
              ) : (
                <p className="p-3 text-center text-sm text-muted-foreground">
                  {unitOptions.length === 0
                    ? o.allAssigned
                    : t.common.admin.noOptions}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {selectedCount > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setUserIds([]);
                    setOrgUnitIds([]);
                  }}
                >
                  {o.clearSelection}
                </Button>
              ) : (
                <span />
              )}
              <ButtonLoading
                loading={activeAction === "assign"}
                loadingText={t.common.loading.saving}
                disabled={busy || disabled || selectedCount === 0}
                onClick={() => void assignSelected()}
              >
                {o.assignSelected(selectedCount)}
              </ButtonLoading>
            </div>
          </TeamState>
        </section>

        <section
          className="flex min-w-0 flex-col gap-3 rounded-xl border p-3.5"
          aria-live="polite"
        >
          <h3 className="text-sm font-semibold">
            {o.assignedLearners(assignedItems.length)}
          </h3>
          <Input
            type="search"
            value={assignedSearch}
            onChange={(e) => setAssignedSearch(e.target.value)}
            aria-label={t.common.admin.search}
            placeholder={t.common.admin.search}
            disabled={assignedResource.loading}
          />
          <TeamState
            loading={assignedResource.loading}
            error={assignedResource.error}
            retry={assignedResource.reloadFresh}
          >
            <div className="h-72 overflow-y-auto rounded-lg border bg-muted/10 p-2">
              {visibleAssigned.length ? (
                <ul className="space-y-1">
                  {visibleAssigned.map((item) => {
                    const unitName = item.user.orgUnit
                      ? resolveMultiLang(item.user.orgUnit.nameI18n, locale)
                      : "";
                    const meta = [item.user.employeeCode, unitName]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-surface-hover"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {displayUserName(item.user)}
                          </p>
                          {meta ? (
                            <p className="truncate text-xs text-muted-foreground">
                              {meta}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Badge variant="secondary">
                            {d.status[item.status]}
                          </Badge>
                          {item.status === "REGISTERED" ? (
                            <ButtonLoading
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-7 text-muted-foreground hover:text-destructive"
                              loading={
                                activeAction !== null &&
                                activeAction !== "assign" &&
                                activeAction.removeUserId === item.userId
                              }
                              disabled={busy}
                              aria-label={`${o.removeAssigned}: ${displayUserName(item.user)}`}
                              onClick={() => void removeLearner(item.userId)}
                            >
                              <X aria-hidden="true" className="size-3.5" />
                            </ButtonLoading>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="p-3 text-center text-sm text-muted-foreground">
                  {assignedItems.length === 0
                    ? o.noAssignedLearners
                    : t.common.admin.noOptions}
                </p>
              )}
            </div>
          </TeamState>
        </section>
      </div>
    </AttendanceDialog>
  );
}
