"use client";
import { useRef, useMemo, useState } from "react";
import { toast } from "sonner";
import { Calendar, Check, RotateCcw, X } from "lucide-react";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentCreateResponse,
  AssignmentPayload,
  AssignmentPolicy,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";
import { AssignmentContentPicker } from "./AssignmentContentPicker";
import { AssignmentTargetsPicker } from "./AssignmentTargetsPicker";
import { estimateAssignmentRecipients } from "./AssignmentStudioTargetsPicker";

const EMPTY_ASSIGNMENT: AssignmentPayload = {
  targetType: "GROUP",
  orgUnitIds: [],
  roleIds: [],
  userIds: [],
  policy: "AUTO_ENROLL",
  note: "",
};

const POLICY_CARD_STYLES: Record<
  AssignmentPolicy,
  {
    selected: string;
    dot: string;
    badge: "success" | "info" | "warning";
  }
> = {
  AUTO_ENROLL: {
    selected:
      "border-emerald-500/60 bg-emerald-500/10 ring-1 ring-emerald-500/25",
    dot: "border-emerald-600 bg-emerald-600 dark:border-emerald-400 dark:bg-emerald-400",
    badge: "success",
  },
  SELF_ENROLL: {
    selected: "border-sky-500/60 bg-sky-500/10 ring-1 ring-sky-500/25",
    dot: "border-sky-600 bg-sky-600 dark:border-sky-400 dark:bg-sky-400",
    badge: "info",
  },
  APPROVAL_REQUIRED: {
    selected: "border-amber-500/60 bg-amber-500/10 ring-1 ring-amber-500/25",
    dot: "border-amber-600 bg-amber-600 dark:border-amber-400 dark:bg-amber-400",
    badge: "warning",
  },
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

export function AssignmentForm({
  mode,
  onSaved,
  onShowList,
}: {
  mode: "course" | "program";
  onSaved: (result: AssignmentCreateResponse) => void;
  onShowList: () => void;
}) {
  const { t, intlTag } = useLocale();
  const a = t.courseAssignments;
  const copy = a.studio;
  const options = useAdminResource<CourseAssignmentOptions>(
    `/admin/course-assignments/options?type=${mode}`,
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState("");
  const [value, setValue] = useState<AssignmentPayload>(EMPTY_ASSIGNMENT);
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [pickerVersion, setPickerVersion] = useState(0);

  const recipients = useMemo(
    () =>
      options.data ? estimateAssignmentRecipients(options.data, value) : 0,
    [options.data, value],
  );

  const selectedContent = useMemo(() => {
    if (!options.data || !selectedIds.length) return [];
    const list =
      mode === "course"
        ? (options.data.courses ?? [])
        : (options.data.programs ?? []);
    return selectedIds.flatMap((id) => {
      const found = list.find((item) => item.id === id);
      return found ? [found] : [];
    });
  }, [mode, options.data, selectedIds]);

  const totalProgramCourses = useMemo(() => {
    if (mode !== "program") return 0;
    return selectedContent.reduce(
      (sum, item) => sum + ("courseCount" in item ? item.courseCount : 0),
      0,
    );
  }, [mode, selectedContent]);

  const hasAudience =
    value.targetType === "GROUP"
      ? value.orgUnitIds.length > 0 || value.roleIds.length > 0
      : value.userIds.length > 0;
  const canSubmit = selectedIds.length > 0 && hasAudience && !busy;

  const contentSummary =
    selectedContent.length === 0
      ? mode === "course"
        ? copy.summary.noCourseSelected
        : copy.summary.noProgramSelected
      : selectedContent.length === 1
        ? selectedContent[0].title
        : `${selectedContent[0].title} ${copy.summary.moreItems(selectedContent.length - 1)}`;

  const audienceSummary =
    value.targetType === "GROUP"
      ? hasAudience
        ? copy.summary.groupTargetCount(
            value.orgUnitIds.length,
            value.roleIds.length,
          )
        : copy.summary.noGroupSelected
      : hasAudience
        ? copy.summary.userTargetCount(value.userIds.length)
        : copy.summary.noUserSelected;

  const dueAtSummary = dueAt
    ? new Intl.DateTimeFormat(intlTag, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(dueAt))
    : copy.summary.noDueAt;

  const reset = () => {
    setSelectedIds([]);
    setDueAt("");
    setValue(EMPTY_ASSIGNMENT);
    setPickerVersion((current) => current + 1);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedIds.length || !hasAudience || !options.data) return;
    const targetFields =
      value.targetType === "GROUP"
        ? {
            orgUnitIds: value.orgUnitIds,
            roleIds: value.roleIds,
          }
        : { userIds: value.userIds };
    const payload = {
      ...(mode === "course"
        ? { courseIds: selectedIds }
        : { programIds: selectedIds }),
      targetType: value.targetType,
      ...targetFields,
      policy: value.policy,
      ...(dueAt ? { dueAt: new Date(dueAt).toISOString() } : {}),
      note: value.note.trim(),
    };
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      const response = await api.post<AssignmentCreateResponse>(
        "/admin/course-assignments",
        payload,
      );
      reset();
      onSaved(response.data);
      toast.success(
        copy.resultSummary(
          response.data.createdCount,
          response.data.matchedUserCount,
        ),
        {
          action: {
            label: copy.actions.viewList,
            onClick: onShowList,
          },
        },
      );
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };

  return (
    <EnterpriseState
      loading={options.loading}
      error={options.error}
      retry={options.reload}
    >
      {options.data ? (
        <form onSubmit={handleSubmit}>
          <fieldset disabled={busy} className="contents">
          <div className="grid items-start gap-5 xl:grid-cols-12">
            <div className="space-y-5 xl:col-span-8">
              <AssignmentContentPicker
                key={`${mode}-${pickerVersion}`}
                mode={mode}
                options={options.data}
                selectedIds={selectedIds}
                onChange={setSelectedIds}
              />

              <section className="space-y-4 rounded-xl border bg-card p-5">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
                  >
                    2
                  </span>
                  <h2 className="text-sm font-semibold">
                    {copy.audience.methodHeading}
                  </h2>
                </div>
                <AssignmentTargetsPicker
                  key={`targets-${mode}-${pickerVersion}`}
                  value={value}
                  onChange={setValue}
                  options={options.data}
                  mode={mode}
                />
              </section>

              <section className="space-y-4 rounded-xl border bg-card p-5">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
                  >
                    3
                  </span>
                  <h2 className="text-sm font-semibold">
                    {copy.settings.heading}
                  </h2>
                </div>

                <div className="space-y-2">
                  <span
                    id="assignment-policy-label"
                    className="block text-sm font-medium"
                  >
                    {a.policy}
                  </span>
                  <div
                    role="radiogroup"
                    aria-labelledby="assignment-policy-label"
                    className="grid gap-3 md:grid-cols-3"
                  >
                    {(
                      [
                        "AUTO_ENROLL",
                        "SELF_ENROLL",
                        "APPROVAL_REQUIRED",
                      ] as const
                    ).map((policy) => {
                      const selected = value.policy === policy;
                      const style = POLICY_CARD_STYLES[policy];
                      return (
                        <button
                          key={policy}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`flex min-w-0 flex-col justify-start rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            selected
                              ? style.selected
                              : "border-border bg-background hover:bg-muted/40"
                          }`}
                          onClick={() =>
                            setValue((current) => ({ ...current, policy }))
                          }
                        >
                          <span className="flex items-center gap-2 text-sm font-medium">
                            <span
                              aria-hidden="true"
                              className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full border ${
                                selected
                                  ? style.dot
                                  : "border-muted-foreground/40 bg-background"
                              }`}
                            >
                              {selected ? (
                                <span className="size-1.5 rounded-full bg-white" />
                              ) : null}
                            </span>
                            <span className="leading-snug">
                              {a.policies[policy]}
                            </span>
                          </span>
                          <span className="mt-1.5 block pl-6 text-xs leading-5 text-muted-foreground">
                            {mode === "program"
                              ? copy.programPolicyDescriptions[policy]
                              : copy.policyDescriptions[policy]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="assignment-due"
                    className="block text-sm font-medium"
                  >
                    {t.courseBuilder.dueAt}
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Calendar
                        aria-hidden="true"
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        id="assignment-due"
                        type="datetime-local"
                        className="h-10 pl-9"
                        value={dueAt}
                        onChange={(event) => setDueAt(event.target.value)}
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
                        {copy.settings.clearDueAt}
                      </Button>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(
                      [
                        { key: "7d", label: copy.settings.preset7d },
                        { key: "14d", label: copy.settings.preset14d },
                        { key: "30d", label: copy.settings.preset30d },
                        { key: "eom", label: copy.settings.presetEndOfMonth },
                      ] as const
                    ).map((preset) => (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => setDueAt(buildDuePreset(preset.key))}
                        className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {copy.settings.dueAtHint}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="assignment-note"
                    className="block text-sm font-medium"
                  >
                    {a.note}
                  </label>
                  <textarea
                    id="assignment-note"
                    rows={3}
                    maxLength={10000}
                    placeholder={copy.settings.notePlaceholder}
                    value={value.note}
                    onChange={(event) =>
                      setValue((current) => ({
                        ...current,
                        note: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm shadow-xs outline-none transition-[color,background-color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
                  />
                </div>
              </section>
            </div>

            <aside className="min-w-0 xl:col-span-4 xl:sticky xl:top-6">
              <div className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
                <h2 className="text-sm font-semibold">{copy.summary.title}</h2>

                <dl className="divide-y text-sm">
                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-muted-foreground">
                      {mode === "course"
                        ? copy.summary.courseLabel
                        : copy.summary.programLabel}
                    </dt>
                    <dd
                      className={`text-right font-medium ${
                        selectedIds.length
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      <span className="block">{contentSummary}</span>
                      {mode === "program" && selectedIds.length > 0 ? (
                        <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                          {copy.content.courseCount(totalProgramCourses)}
                        </span>
                      ) : null}
                    </dd>
                  </div>

                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-muted-foreground">
                      {copy.summary.methodLabel}
                    </dt>
                    <dd className="text-right font-medium">
                      {value.targetType === "GROUP"
                        ? copy.audience.groupModeSummary
                        : copy.audience.individualModeSummary}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-muted-foreground">
                      {copy.summary.policyLabel}
                    </dt>
                    <dd className="text-right">
                      <Badge variant={POLICY_CARD_STYLES[value.policy].badge}>
                        {a.policies[value.policy]}
                      </Badge>
                    </dd>
                  </div>

                  <div className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-muted-foreground">
                      {copy.summary.audienceLabel}
                    </dt>
                    <dd
                      className={`text-right font-medium ${
                        hasAudience
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {audienceSummary}
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="shrink-0 text-muted-foreground">
                      {copy.summary.dueAtLabel}
                    </dt>
                    <dd className="text-right text-muted-foreground">
                      {dueAtSummary}
                    </dd>
                  </div>

                  <div className="flex items-baseline justify-between gap-4 pt-3">
                    <dt className="shrink-0 font-medium text-muted-foreground">
                      {copy.summary.estimatedLabel}
                    </dt>
                    <dd className="tabular-nums text-lg font-semibold text-primary">
                      {copy.audience.memberCount(recipients)}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2 border-t pt-4">
                  <ButtonLoading
                    type="submit"
                    className="h-10 w-full"
                    disabled={!canSubmit}
                    aria-describedby={
                      !canSubmit ? "assignment-required-hint" : undefined
                    }
                   loading={busy} loadingText={t.common.admin.saving}>
                    <Check aria-hidden="true" className="size-4" />
                    {copy.actions.submit}
                  </ButtonLoading>
                  {selectedIds.length > 0 || hasAudience || dueAt || value.note ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-muted-foreground"
                      disabled={busy}
                      onClick={reset}
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      {copy.actions.clear}
                    </Button>
                  ) : null}
                  {!canSubmit ? (
                    <p
                      id="assignment-required-hint"
                      className="text-center text-xs text-muted-foreground"
                    >
                      {!selectedIds.length
                        ? copy.summary.emptyContent
                        : copy.summary.emptyAudience}
                    </p>
                  ) : null}
                </div>
              </div>
            </aside>
          </div>
        </fieldset>
        </form>
      ) : null}
    </EnterpriseState>
  );
}
