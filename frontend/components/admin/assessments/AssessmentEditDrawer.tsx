"use client";
import { buildOpenPreset } from "@/lib/date-presets";
import { useId, useRef, useState } from "react";
import { AlertTriangle, Calendar, Check, X } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EnterpriseState,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  tabListClass,
  tabTriggerClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { localDateTime } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { AiWizardLanguage } from "@/types/admin-ai-wizard";
import {
  ANSWER_REVEAL_RULES,
  type AnswerRevealRule,
  type AssessmentDetail,
  type AssessmentFormPayload,
} from "@/types/admin-assessments";
import {
  DrawerAssignmentsTab,
  DrawerCourseLinksTab,
  DrawerQuestionsTab,
} from "./AssessmentDrawerTabs";
import { DrawerAttemptsTab } from "./DrawerAttemptsTab";

function initialBasicForm(
  detail: AssessmentDetail | null,
  defaultLang: AiWizardLanguage,
): AssessmentFormPayload {
  return {
    title: detail?.title ?? "",
    description: detail?.description ?? "",
    language: detail?.language ?? defaultLang,
    status: detail?.status ?? "DRAFT",
    availableFrom: detail?.availableFrom
      ? localDateTime(detail.availableFrom)
      : "",
    visibility: detail?.visibility ?? "PUBLIC",
    timeLimitEnabled: detail?.timeLimitEnabled ?? false,
    timeLimitMinutes: detail?.timeLimitMinutes ?? 30,
    graded: detail?.graded ?? true,
    passScore: detail?.passScore ?? 60,
    answerRevealRule: detail?.answerRevealRule ?? "AFTER_PASS",
    allowRetake: detail?.allowRetake ?? true,
  };
}

function SwitchRowCard({
  id,
  title,
  hint,
  checked,
  onCheckedChange,
  className,
}: {
  id: string;
  title: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 rounded-xl border bg-muted/30 px-4 py-3.5",
        className,
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <Label
          htmlFor={id}
          className="cursor-pointer text-sm font-semibold text-foreground"
        >
          {title}
        </Label>
        {hint ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

function SaveRequiredNotice({
  message,
  actionLabel,
  onBack,
}: {
  message: string;
  actionLabel: string;
  onBack: () => void;
}) {
  return (
    <div className="space-y-3 rounded-xl border border-dashed bg-muted/25 p-6 text-center">
      <p className="text-sm text-muted-foreground">{message}</p>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={onBack}
        className="rounded-xl"
      >
        {actionLabel}
      </Button>
    </div>
  );
}

function BasicSettingsForm({
  detail,
  isNew,
  onSubmitted,
}: {
  detail: AssessmentDetail | null;
  isNew: boolean;
  onSubmitted: (savedId: string) => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const b = t.assessments.drawer.basic;
  const id = useId();
  const [form, setForm] = useState<AssessmentFormPayload>(() =>
    initialBasicForm(detail, locale),
  );
  const submitLock = useRef(false);
  const [busy, setBusy] = useState(false);

  const totalPoints = detail?.totalPoints ?? 0;
  const questionCount = detail?.questionCount ?? 0;
  const hasCourseLinks = (detail?.courseLinks.length ?? 0) > 0;
  const insufficientPoints = form.graded && totalPoints < form.passScore;
  const emptyPublishBlocked =
    form.status === "PUBLISHED" && questionCount === 0;
  const pointsPublishBlocked =
    form.status === "PUBLISHED" && insufficientPoints;
  const publishBlocked = emptyPublishBlocked || pointsPublishBlocked;
  const publishBlockedMessage = emptyPublishBlocked
    ? b.emptyPublishBlockedHint
    : b.publishBlockedHint;
  const formatNum = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(n);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLock.current) return;
    if (!form.title.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    if (publishBlocked) {
      toast.error(publishBlockedMessage);
      return;
    }
    submitLock.current = true;
    setBusy(true);
    try {
      const payload: AssessmentFormPayload = {
        ...form,
        title: form.title.trim(),
        description: form.description?.trim() || null,
        availableFrom: form.availableFrom
          ? new Date(form.availableFrom).toISOString()
          : null,
        timeLimitMinutes: form.timeLimitEnabled
          ? Math.max(1, Math.round(form.timeLimitMinutes ?? 30))
          : null,
        passScore: Math.max(0, Number(form.passScore) || 0),
      };
      if (isNew || !detail) {
        const res = await api.post<{ id: string }>(
          "/admin/assessments",
          payload,
        );
        toast.success(t.common.admin.saved);
        onSubmitted(res.data.id);
      } else {
        await api.patch(`/admin/assessments/${detail.id}`, payload);
        toast.success(t.common.admin.saved);
        onSubmitted(detail.id);
      }
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!isNew && detail?.protectedFromMaterialEdit ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{b.protectedEditNotice}</span>
        </div>
      ) : !isNew && detail?.status === "PUBLISHED" ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{b.publishedEditWarning}</span>
        </div>
      ) : null}
      <fieldset disabled={busy} className="space-y-4">
        <TextField
          id={`${id}-title`}
          label={b.titleLabel}
          required
          maxLength={300}
          placeholder={b.titlePlaceholder}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-desc`}>
            {b.descriptionLabel}{" "}
            <span className="font-normal text-muted-foreground">
              {b.descriptionOptional}
            </span>
          </Label>
          <Input
            id={`${id}-desc`}
            placeholder={b.descriptionPlaceholder}
            value={form.description ?? ""}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <Label
                htmlFor={`${id}-time-limit`}
                className="cursor-pointer text-sm font-semibold text-foreground"
              >
                {b.timeLimitLabel}
              </Label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {b.timeLimitHint}
              </p>
            </div>
            <Switch
              id={`${id}-time-limit`}
              checked={form.timeLimitEnabled}
              onCheckedChange={(checked) =>
                setForm({
                  ...form,
                  timeLimitEnabled: checked,
                  timeLimitMinutes: checked
                    ? (form.timeLimitMinutes ?? 30)
                    : null,
                })
              }
            />
          </div>
          {form.timeLimitEnabled ? (
            <TextField
              id={`${id}-time-minutes`}
              label={b.timeLimitMinutesLabel}
              type="number"
              min={1}
              max={10080}
              required
              value={form.timeLimitMinutes ?? 30}
              onChange={(e) =>
                setForm({
                  ...form,
                  timeLimitMinutes: Math.max(
                    1,
                    Number.parseInt(e.target.value, 10) || 1,
                  ),
                })
              }
            />
          ) : null}
        </div>

        <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0 space-y-0.5">
              <Label
                htmlFor={`${id}-graded`}
                className="cursor-pointer text-sm font-semibold text-foreground"
              >
                {b.gradedLabel}
              </Label>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {b.gradedHint}
              </p>
            </div>
            <Switch
              id={`${id}-graded`}
              checked={form.graded}
              onCheckedChange={(checked) =>
                setForm({ ...form, graded: checked })
              }
            />
          </div>

          {form.graded ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-pass-score`}>{b.passScoreLabel}</Label>
              <Input
                id={`${id}-pass-score`}
                type="number"
                min={0}
                max={1000000}
                step="0.5"
                required
                className="bg-card text-center font-medium tabular-nums"
                value={form.passScore}
                onChange={(e) =>
                  setForm({
                    ...form,
                    passScore: Math.max(0, Number(e.target.value) || 0),
                  })
                }
              />
              <p className="text-xs text-muted-foreground">
                {b.passScoreHelper(formatNum(totalPoints))}
              </p>
            </div>
          ) : null}

          {insufficientPoints ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs leading-relaxed text-warning"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              <span>
                {b.passScoreWarning(
                  formatNum(totalPoints),
                  formatNum(form.passScore),
                )}
              </span>
            </div>
          ) : null}

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-foreground">
              {b.revealRuleLabel}
            </legend>
            <div className="space-y-2">
              {ANSWER_REVEAL_RULES.map((rule) => {
                const selected = form.answerRevealRule === rule;
                const meta = t.assessments.revealRules[rule];
                return (
                  <label
                    key={rule}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
                      selected
                        ? "border-primary bg-primary/8"
                        : "bg-card hover:bg-surface-hover",
                    )}
                  >
                    <input
                      type="radio"
                      name={`reveal-${id}`}
                      value={rule}
                      checked={selected}
                      onChange={() =>
                        setForm({
                          ...form,
                          answerRevealRule: rule as AnswerRevealRule,
                        })
                      }
                      className="size-4 shrink-0 accent-primary"
                    />
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span
                        className={cn(
                          "w-28 shrink-0 text-sm font-semibold",
                          selected ? "text-primary" : "text-foreground",
                        )}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {meta.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <SwitchRowCard
            id={`${id}-retake`}
            title={b.allowRetakeLabel}
            hint={b.allowRetakeHint}
            checked={form.allowRetake}
            onCheckedChange={(checked) =>
              setForm({ ...form, allowRetake: checked })
            }
            className="bg-card"
          />
        </div>

        <SwitchRowCard
          id={`${id}-assigned-only`}
          title={b.assignedOnlyLabel}
          hint={
            form.visibility === "ASSIGNED_ONLY"
              ? b.assignedOnlyOnHint
              : b.assignedOnlyOffHint
          }
          checked={form.visibility === "ASSIGNED_ONLY"}
          onCheckedChange={(checked) =>
            setForm({
              ...form,
              visibility: checked ? "ASSIGNED_ONLY" : "PUBLIC",
            })
          }
        />

        {hasCourseLinks ? (
          <div
            role="note"
            className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning"
          >
            {b.courseLinkedVisibilityNotice}
          </div>
        ) : null}

        <SwitchRowCard
          id={`${id}-draft`}
          title={b.draftToggleLabel}
          checked={form.status === "DRAFT"}
          onCheckedChange={(checked) =>
            setForm({
              ...form,
              status: checked ? "DRAFT" : "PUBLISHED",
            })
          }
        />

        <div className="space-y-1.5 rounded-xl border bg-muted/30 p-4">
          <Label
            htmlFor={`${id}-available-from`}
            className="text-sm font-semibold"
          >
            {t.courseBuilder.homeworkStudio.schedule.label}
          </Label>
          <div className="flex items-center gap-2 pt-1">
            <div className="relative flex-1">
              <Calendar
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id={`${id}-available-from`}
                type="datetime-local"
                className="h-10 bg-background pl-9"
                value={form.availableFrom ?? ""}
                onChange={(e) =>
                  setForm({ ...form, availableFrom: e.target.value })
                }
              />
            </div>
            {form.availableFrom ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-10 shrink-0"
                onClick={() => setForm({ ...form, availableFrom: "" })}
              >
                <X aria-hidden="true" className="size-3.5" />
                {t.courseBuilder.homeworkStudio.schedule.clear}
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() =>
                setForm({ ...form, availableFrom: buildOpenPreset("tomorrow") })
              }
              className="rounded-md border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              {t.courseBuilder.homeworkStudio.schedule.presetTomorrow}
            </button>
            <button
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  availableFrom: buildOpenPreset("nextMonday"),
                })
              }
              className="rounded-md border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              {t.courseBuilder.homeworkStudio.schedule.presetNextMonday}
            </button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t.courseBuilder.homeworkStudio.schedule.assessmentHint}
          </p>
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {publishBlocked ? (
          <p className="text-xs font-medium text-warning">
            {publishBlockedMessage}
          </p>
        ) : (
          <span />
        )}
        <ButtonLoading
          type="submit"
          loading={busy}
          loadingText={t.common.admin.saving}
          disabled={publishBlocked}
          className="rounded-xl px-5"
        >
          <Check aria-hidden="true" className="size-4" />
          {isNew ? b.createAndContinue : b.saveBasic}
        </ButtonLoading>
      </div>
    </form>
  );
}

export function AssessmentEditDrawer({
  assessmentId,
  onClose,
  onSaved,
  onCreated,
  onManageAssignments,
}: {
  assessmentId: string | "new";
  onClose: () => void;
  onSaved: () => void;
  onCreated?: (assessmentId: string) => void;
  onManageAssignments: (assessmentId: string) => void;
}) {
  const { t } = useLocale();
  const d = t.assessments.drawer;
  const [activeId, setActiveId] = useState<string | null>(
    assessmentId === "new" ? null : assessmentId,
  );
  const [tab, setTab] = useState("basic");
  const isNew = activeId === null;

  const resource = useAdminResource<AssessmentDetail>(
    activeId ? `/admin/assessments/${activeId}` : null,
  );
  const detail = resource.data;

  const handleSavedDetail = () => {
    resource.reload();
    onSaved();
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        closeLabel={t.common.admin.close}
        className="sm:max-w-2xl"
      >
        <SheetHeader>
          <SheetTitle>{isNew ? d.createTitle : d.editTitle}</SheetTitle>
          <SheetDescription>
            {isNew ? d.createDescription : d.editDescription}
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 pb-6">
          <Tabs
            value={tab}
            onValueChange={setTab}
            className="flex min-h-0 flex-1 flex-col"
          >
            <TabsList className={tabListClass} aria-label={d.editTitle}>
              <TabsTrigger className={tabTriggerClass} value="basic">
                {d.tabs.basic}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="questions">
                {d.tabs.questions}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="links">
                {d.tabs.links}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="assignments">
                {d.tabs.assignments}
              </TabsTrigger>
              <TabsTrigger className={tabTriggerClass} value="attempts">
                {d.tabs.attempts}
              </TabsTrigger>
            </TabsList>

            <div className="min-h-0 flex-1 overflow-y-auto pt-4 pr-1">
              <TabsContent value="basic" className="mt-0">
                {isNew ? (
                  <BasicSettingsForm
                    detail={null}
                    isNew
                    onSubmitted={(createdId) => {
                      onCreated?.(createdId);
                      setActiveId(createdId);
                      setTab("questions");
                      onSaved();
                    }}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="form"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? (
                      <BasicSettingsForm
                        key={`${detail.id}-${detail.updatedAt}`}
                        detail={detail}
                        isNew={false}
                        onSubmitted={() => handleSavedDetail()}
                      />
                    ) : null}
                  </EnterpriseState>
                )}
              </TabsContent>

              <TabsContent value="questions" className="mt-0">
                {isNew ? (
                  <SaveRequiredNotice
                    message={d.saveRequiredHint}
                    actionLabel={d.backToBasicButton}
                    onBack={() => setTab("basic")}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="list"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? (
                      <DrawerQuestionsTab
                        key={`${detail.id}-${detail.updatedAt}-${detail.questions.length}`}
                        assessment={detail}
                        onSaved={handleSavedDetail}
                      />
                    ) : null}
                  </EnterpriseState>
                )}
              </TabsContent>

              <TabsContent value="links" className="mt-0">
                {isNew ? (
                  <SaveRequiredNotice
                    message={d.saveRequiredHint}
                    actionLabel={d.backToBasicButton}
                    onBack={() => setTab("basic")}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="list"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? (
                      <DrawerCourseLinksTab
                        assessment={detail}
                        onSaved={handleSavedDetail}
                      />
                    ) : null}
                  </EnterpriseState>
                )}
              </TabsContent>

              <TabsContent value="assignments" className="mt-0">
                {isNew ? (
                  <SaveRequiredNotice
                    message={d.saveRequiredHint}
                    actionLabel={d.backToBasicButton}
                    onBack={() => setTab("basic")}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="list"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? (
                      <DrawerAssignmentsTab
                        assessment={detail}
                        onManageAssignments={(id) => {
                          onClose();
                          onManageAssignments(id);
                        }}
                      />
                    ) : null}
                  </EnterpriseState>
                )}
              </TabsContent>

              <TabsContent value="attempts" className="mt-0">
                {isNew ? (
                  <SaveRequiredNotice
                    message={d.saveRequiredHint}
                    actionLabel={d.backToBasicButton}
                    onBack={() => setTab("basic")}
                  />
                ) : (
                  <EnterpriseState
                    skeletonVariant="detail"
                    loading={resource.loading && !detail}
                    error={resource.error}
                    retry={resource.reload}
                  >
                    {detail ? <DrawerAttemptsTab assessment={detail} /> : null}
                  </EnterpriseState>
                )}
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
