"use client";

import { useRef, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  ClipboardCheck,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CourseStatusBadge } from "@/components/admin/courses/CourseStatusBadge";
import {
  AssignmentStudioTargetsPicker,
  estimateAssignmentRecipients,
  type AssignmentAudienceSelection,
} from "@/components/admin/courses/AssignmentStudioTargetsPicker";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  Assessment,
  AssessmentAssignment,
  AssessmentAssignmentPayload,
  AssessmentsPageResponse,
} from "@/types/admin-assessments";
import type { CourseAssignmentOptions } from "@/types/admin-course-builder";

const EMPTY_TARGETS: AssignmentAudienceSelection = {
  targetType: "GROUP",
  orgUnitIds: [],
  roleIds: [],
  userIds: [],
};

function toLocalDateTimeInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildDuePreset(preset: "7d" | "14d" | "30d" | "eom") {
  const target = new Date();
  if (preset === "eom") {
    target.setMonth(target.getMonth() + 1, 0);
  } else {
    const days = preset === "7d" ? 7 : preset === "14d" ? 14 : 30;
    target.setDate(target.getDate() + days);
  }
  target.setHours(23, 59, 0, 0);
  return toLocalDateTimeInput(target);
}

export function AssessmentAssignmentsTab({
  initialAssessmentId,
}: {
  initialAssessmentId?: string | null;
}) {
  const { t, locale, intlTag } = useLocale();
  const a = t.assessments.assignments;
  const ca = t.courseAssignments;
  const studioCopy = ca.studio;

  const assessmentsResource = useAdminResource<AssessmentsPageResponse>(
    "/admin/assessments?page=1&pageSize=100",
  );
  const optionsResource = useAdminResource<CourseAssignmentOptions>(
    "/admin/assessments/assignment-options",
  );

  const allAssessments = useMemo(
    () => assessmentsResource.data?.items ?? [],
    [assessmentsResource.data],
  );
  const restrictedAssessments = useMemo(
    () =>
      allAssessments.filter((item) => item.visibility === "ASSIGNED_ONLY"),
    [allAssessments],
  );

  const [scope, setScope] = useState<"restricted" | "all">("restricted");
  const [listSearch, setListSearch] = useState("");
  const [pickedId, setPickedId] = useState<string>(initialAssessmentId ?? "");
  const [targets, setTargets] =
    useState<AssignmentAudienceSelection>(EMPTY_TARGETS);
  const [dueAt, setDueAt] = useState("");
  const [note, setNote] = useState("");
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [pickerVersion, setPickerVersion] = useState(0);
  const [deleting, setDeleting] = useState<AssessmentAssignment | null>(null);

  const effectiveScope =
    scope === "restricted" && restrictedAssessments.length > 0
      ? "restricted"
      : "all";

  const scopedAssessments =
    effectiveScope === "restricted" ? restrictedAssessments : allAssessments;

  const filteredAssessments = useMemo(() => {
    const keyword = listSearch.trim().toLocaleLowerCase(locale);
    if (!keyword) return scopedAssessments;
    return scopedAssessments.filter((item) =>
      item.title.toLocaleLowerCase(locale).includes(keyword),
    );
  }, [listSearch, locale, scopedAssessments]);

  const activeAssessment: Assessment | null = useMemo(() => {
    if (pickedId) {
      const exact = allAssessments.find((item) => item.id === pickedId);
      if (exact) return exact;
    }
    if (initialAssessmentId) {
      const init = allAssessments.find(
        (item) => item.id === initialAssessmentId,
      );
      if (init) return init;
    }
    return filteredAssessments[0] ?? scopedAssessments[0] ?? null;
  }, [
    allAssessments,
    filteredAssessments,
    initialAssessmentId,
    pickedId,
    scopedAssessments,
  ]);

  const activeId = activeAssessment?.id ?? "";

  const assignmentsResource = useAdminResource<AssessmentAssignment[]>(
    activeId ? `/admin/assessments/${activeId}/assignments` : null,
  );

  const recipients = useMemo(
    () =>
      optionsResource.data
        ? estimateAssignmentRecipients(optionsResource.data, targets)
        : 0,
    [optionsResource.data, targets],
  );

  const hasTargets =
    targets.targetType === "GROUP"
      ? targets.orgUnitIds.length > 0 || targets.roleIds.length > 0
      : targets.userIds.length > 0;
  const canSubmit = Boolean(activeId) && hasTargets && !busy;

  const resetForm = () => {
    setTargets(EMPTY_TARGETS);
    setDueAt("");
    setNote("");
    setPickerVersion((current) => current + 1);
  };

  const selectAssessment = (id: string) => {
    if (busyLock.current || id === activeId) return;
    setPickedId(id);
    resetForm();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeId || !hasTargets) {
      toast.error(ca.targetRequired);
      return;
    }

    const payload: AssessmentAssignmentPayload = {
      targetType: targets.targetType,
      ...(targets.targetType === "GROUP"
        ? {
            orgUnitIds: targets.orgUnitIds,
            roleIds: targets.roleIds,
          }
        : {
            userIds: targets.userIds,
          }),
      dueAt: dueAt ? new Date(dueAt).toISOString() : null,
      note: note.trim() || null,
    };

    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      await api.post(`/admin/assessments/${activeId}/assignments`, payload);
      toast.success(t.common.admin.saved);
      resetForm();
      assignmentsResource.reload();
      assessmentsResource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };

  const existingRules = assignmentsResource.data ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{a.selectAssessmentHint}</p>

      <EnterpriseState
        skeletonVariant="detail"
        loading={assessmentsResource.loading && !assessmentsResource.data}
        error={assessmentsResource.error}
        retry={assessmentsResource.reload}
      >
        {allAssessments.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
            {a.noAssessments}
          </div>
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <aside className="rounded-xl border bg-card lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6">
              <div className="space-y-2.5 border-b p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold">{a.restrictedHeading}</h2>
                  <Badge variant="secondary">
                    {scopedAssessments.length}
                  </Badge>
                </div>

                {restrictedAssessments.length > 0 &&
                restrictedAssessments.length < allAssessments.length ? (
                  <div className="grid grid-cols-2 rounded-lg border bg-muted/40 p-0.5 text-xs">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setScope("restricted")}
                      className={`rounded-md px-2 py-1 font-medium transition-colors ${
                        effectiveScope === "restricted"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {a.scopeRestricted(restrictedAssessments.length)}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setScope("all")}
                      className={`rounded-md px-2 py-1 font-medium transition-colors ${
                        effectiveScope === "all"
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {a.scopeAll(allAssessments.length)}
                    </button>
                  </div>
                ) : null}

                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    type="search"
                    disabled={busy}
                    className="h-9 pl-8 text-sm"
                    aria-label={a.searchAssessments}
                    placeholder={a.searchAssessments}
                    value={listSearch}
                    onChange={(event) => setListSearch(event.target.value)}
                  />
                </div>
              </div>

              {filteredAssessments.length > 0 ? (
                <div className="max-h-[540px] divide-y overflow-y-auto overscroll-contain">
                  {filteredAssessments.map((item) => {
                    const selected = item.id === activeId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={busy}
                        onClick={() => selectAssessment(item.id)}
                        className={`flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                          selected
                            ? "bg-primary/10"
                            : "hover:bg-muted/40"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                            selected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          <ClipboardCheck className="size-3.5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-sm font-medium ${
                              selected ? "text-primary" : "text-foreground"
                            }`}
                          >
                            {item.title}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span>{t.courses.status[item.status]}</span>
                            {item.assignmentCount > 0 ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-primary">
                                  {a.ruleCount(item.assignmentCount)}
                                </span>
                              </>
                            ) : null}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="p-6 text-center text-xs text-muted-foreground">
                  {a.noMatchingAssessments}
                </p>
              )}
            </aside>

            <div className="min-w-0 lg:col-span-8 xl:col-span-9">
              {activeAssessment ? (
                <div className="rounded-xl border bg-card">
                  <form onSubmit={handleSubmit}>
                    <fieldset disabled={busy} className="contents">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-base font-semibold">
                            {a.assignHeading(activeAssessment.title)}
                          </h2>
                          <CourseStatusBadge
                            status={activeAssessment.status}
                            dict={t.courses}
                          />
                          <Badge variant="outline">
                            {t.assessments.visibilities[activeAssessment.visibility]}
                          </Badge>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {hasTargets || dueAt || note ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={resetForm}
                          >
                            <RotateCcw aria-hidden="true" className="size-3.5" />
                            {studioCopy.actions.clear}
                          </Button>
                        ) : null}
                        <ButtonLoading
                          type="submit"
                          disabled={!canSubmit}
                          loading={busy}
                          loadingText={t.common.admin.saving}
                        >
                          <Check aria-hidden="true" className="size-4" />
                          {a.submitWithCount(recipients)}
                        </ButtonLoading>
                      </div>
                    </div>

                    <div className="space-y-5 p-5">
                      <EnterpriseState
                        skeletonVariant="form"
                        loading={optionsResource.loading}
                        error={optionsResource.error}
                        retry={optionsResource.reload}
                      >
                        {optionsResource.data ? (
                          <AssignmentStudioTargetsPicker
                            key={`assessment-${activeId}-${pickerVersion}`}
                            value={targets}
                            onChange={setTargets}
                            options={optionsResource.data}
                            groupDescriptionOverride={a.groupHint}
                            individualDescriptionOverride={a.individualHint}
                          />
                        ) : null}
                      </EnterpriseState>

                      <div className="space-y-4 border-t pt-5">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="assessment-assignment-due"
                            className="block text-sm font-medium"
                          >
                            {a.dueAtOptional}
                          </label>
                          <div className="flex items-center gap-2">
                            <div className="relative flex-1">
                              <Calendar
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                              />
                              <Input
                                id="assessment-assignment-due"
                                type="datetime-local"
                                className="h-10 pl-9"
                                value={dueAt}
                                onChange={(event) =>
                                  setDueAt(event.target.value)
                                }
                              />
                            </div>
                            {dueAt ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-10 shrink-0"
                                onClick={() => setDueAt("")}
                              >
                                <X aria-hidden="true" className="size-3.5" />
                                {studioCopy.settings.clearDueAt}
                              </Button>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            {(
                              [
                                { key: "7d", label: studioCopy.settings.preset7d },
                                {
                                  key: "14d",
                                  label: studioCopy.settings.preset14d,
                                },
                                {
                                  key: "30d",
                                  label: studioCopy.settings.preset30d,
                                },
                                {
                                  key: "eom",
                                  label: studioCopy.settings.presetEndOfMonth,
                                },
                              ] as const
                            ).map((preset) => (
                              <button
                                key={preset.key}
                                type="button"
                                onClick={() =>
                                  setDueAt(buildDuePreset(preset.key))
                                }
                                className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="assessment-assignment-note"
                            className="block text-sm font-medium"
                          >
                            {a.noteOptional}
                          </label>
                          <textarea
                            id="assessment-assignment-note"
                            rows={2}
                            maxLength={10000}
                            placeholder={a.notePlaceholder}
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            className="w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm shadow-xs outline-none transition-[color,background-color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
                          />
                        </div>
                      </div>
                    </div>
                    </fieldset>
                  </form>

                  <div className="space-y-3 border-t p-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold">
                        {a.existingHeading(existingRules.length)}
                      </h3>
                    </div>

                    <EnterpriseState
                      skeletonVariant="list"
                      loading={assignmentsResource.loading && !assignmentsResource.data}
                      error={assignmentsResource.error}
                      retry={assignmentsResource.reload}
                    >
                      {existingRules.length === 0 ? (
                        <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground">
                          {a.emptyHint}
                        </p>
                      ) : (
                        <div className="divide-y overflow-hidden rounded-lg border bg-background">
                          {existingRules.map((rule) => {
                            const chips = [
                              ...rule.targets.orgUnits.map((unit) => ({
                                id: `unit-${unit.id}`,
                                label: resolveMultiLang(unit.nameI18n, locale),
                                className:
                                  "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-200",
                              })),
                              ...rule.targets.roles.map((role) => ({
                                id: `role-${role.id}`,
                                label: resolveMultiLang(role.nameI18n, locale),
                                className:
                                  "border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-200",
                              })),
                              ...rule.targets.users.map((user) => ({
                                id: `user-${user.id}`,
                                label: userName(user),
                                className:
                                  "border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-200",
                              })),
                            ];
                            return (
                              <div
                                key={rule.id}
                                className="flex flex-wrap items-start justify-between gap-3 px-3.5 py-3"
                              >
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="secondary">
                                      {rule.targetType === "GROUP"
                                        ? ca.group
                                        : ca.individual}
                                    </Badge>
                                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                                      <Users
                                        aria-hidden="true"
                                        className="size-3"
                                      />
                                      {studioCopy.audience.memberCount(
                                        rule.matchedUserCount,
                                      )}
                                    </span>
                                    {rule.dueAt ? (
                                      <span className="text-xs text-muted-foreground">
                                        ·{" "}
                                        {new Intl.DateTimeFormat(intlTag, {
                                          dateStyle: "medium",
                                          timeStyle: "short",
                                        }).format(new Date(rule.dueAt))}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex flex-wrap gap-1">
                                    {chips.slice(0, 4).map((chip) => (
                                      <Badge
                                        key={chip.id}
                                        variant="outline"
                                        className={chip.className}
                                      >
                                        {chip.label}
                                      </Badge>
                                    ))}
                                    {chips.length > 4 ? (
                                      <Badge variant="secondary">
                                        +{chips.length - 4}
                                      </Badge>
                                    ) : null}
                                  </div>

                                  {rule.note ? (
                                    <p className="break-words text-xs text-muted-foreground">
                                      {rule.note}
                                    </p>
                                  ) : null}
                                </div>

                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="outline"
                                  className="shrink-0 text-destructive hover:bg-destructive-soft hover:text-destructive"
                                  aria-label={t.common.admin.delete}
                                  onClick={() => setDeleting(rule)}
                                >
                                  <Trash2 aria-hidden="true" />
                                </Button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </EnterpriseState>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </EnterpriseState>

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={a.deleteTitle}
        description={a.deleteHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting || !activeId) return;
          try {
            await api.delete(
              `/admin/assessments/${activeId}/assignments/${deleting.id}`,
            );
            toast.success(t.common.admin.deleted);
            assignmentsResource.reload();
            assessmentsResource.reload();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </div>
  );
}
