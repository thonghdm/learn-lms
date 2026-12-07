"use client";
import { useId, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EnterpriseSelect,
  EnterpriseState,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  tabListClass,
  tabTriggerClass,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { courseStatuses, languageOptions } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseStatus } from "@/types";
import type { AiWizardLanguage } from "@/types/admin-ai-wizard";
import {
  ANSWER_REVEAL_RULES,
  ASSESSMENT_VISIBILITIES,
  type AnswerRevealRule,
  type AssessmentDetail,
  type AssessmentFormPayload,
  type AssessmentVisibility,
} from "@/types/admin-assessments";
import {
  DrawerAssignmentsTab,
  DrawerCourseLinksTab,
  DrawerQuestionsTab,
} from "./AssessmentDrawerTabs";

function initialBasicForm(
  detail: AssessmentDetail | null,
  defaultLang: AiWizardLanguage,
): AssessmentFormPayload {
  return {
    title: detail?.title ?? "",
    description: detail?.description ?? "",
    language: detail?.language ?? defaultLang,
    status: detail?.status ?? "DRAFT",
    visibility: detail?.visibility ?? "PUBLIC",
    timeLimitEnabled: detail?.timeLimitEnabled ?? false,
    timeLimitMinutes: detail?.timeLimitMinutes ?? 30,
    graded: detail?.graded ?? true,
    passScore: detail?.passScore ?? 60,
    answerRevealRule: detail?.answerRevealRule ?? "AFTER_PASS",
    allowRetake: detail?.allowRetake ?? true,
  };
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
  const [busy, setBusy] = useState(false);

  const totalPoints = detail?.totalPoints ?? 0;
  const insufficientPoints = form.graded && totalPoints < form.passScore;
  const publishBlocked = insufficientPoints && form.status === "PUBLISHED";
  const formatNum = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(n);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    if (publishBlocked) {
      toast.error(b.publishBlockedHint);
      return;
    }
    setBusy(true);
    try {
      const payload: AssessmentFormPayload = {
        ...form,
        title: form.title.trim(),
        description: form.description?.trim() || null,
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
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <fieldset disabled={busy} className="space-y-5">
        <TextField
          id={`${id}-title`}
          label={b.titleLabel}
          required
          maxLength={300}
          placeholder={b.titlePlaceholder}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />

        <TextAreaField
          label={b.descriptionLabel}
          rows={3}
          placeholder={b.descriptionPlaceholder}
          value={form.description ?? ""}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <EnterpriseSelect
            label={b.languageLabel}
            value={form.language}
            onValueChange={(next) =>
              setForm({ ...form, language: next as AiWizardLanguage })
            }
            options={languageOptions(t.common.multiLang)}
          />
          <EnterpriseSelect
            label={b.visibilityLabel}
            value={form.visibility}
            onValueChange={(next) =>
              setForm({ ...form, visibility: next as AssessmentVisibility })
            }
            options={ASSESSMENT_VISIBILITIES.map((value) => ({
              value,
              label: t.assessments.visibilities[value],
            }))}
          />
          <EnterpriseSelect
            label={b.statusLabel}
            value={form.status}
            onValueChange={(next) =>
              setForm({ ...form, status: next as CourseStatus })
            }
            options={courseStatuses.map((status) => ({
              value: status,
              label: t.courses.status[status],
            }))}
          />
        </div>

        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <ToggleField
            id={`${id}-time-limit`}
            label={b.timeLimitLabel}
            checked={form.timeLimitEnabled}
            onChange={(checked) =>
              setForm({
                ...form,
                timeLimitEnabled: checked,
                timeLimitMinutes: checked
                  ? (form.timeLimitMinutes ?? 30)
                  : null,
              })
            }
          />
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

        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <ToggleField
            id={`${id}-graded`}
            label={b.gradedLabel}
            checked={form.graded}
            onChange={(checked) => setForm({ ...form, graded: checked })}
          />
          {form.graded ? (
            <TextField
              id={`${id}-pass-score`}
              label={b.passScoreLabel}
              type="number"
              min={0}
              max={1000000}
              step="0.5"
              required
              value={form.passScore}
              onChange={(e) =>
                setForm({
                  ...form,
                  passScore: Math.max(0, Number(e.target.value) || 0),
                })
              }
            />
          ) : null}
          {insufficientPoints ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-sm text-warning"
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
        </div>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-medium">{b.revealRuleLabel}</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {ANSWER_REVEAL_RULES.map((rule) => {
              const selected = form.answerRevealRule === rule;
              const meta = t.assessments.revealRules[rule];
              return (
                <label
                  key={rule}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors focus-within:ring-2 focus-within:ring-ring ${
                    selected
                      ? "border-primary bg-primary/5"
                      : "bg-card hover:bg-muted/40"
                  }`}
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
                    className="mt-0.5 size-4 shrink-0 accent-primary"
                  />
                  <span className="space-y-0.5">
                    <span className="block text-sm font-medium">
                      {meta.label}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {meta.description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <ToggleField
          id={`${id}-retake`}
          label={b.allowRetakeLabel}
          checked={form.allowRetake}
          onChange={(checked) => setForm({ ...form, allowRetake: checked })}
        />
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        {publishBlocked ? (
          <p className="text-xs font-medium text-warning">
            {b.publishBlockedHint}
          </p>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={busy || publishBlocked}>
          {busy ? <Spinner /> : null}
          {busy
            ? t.common.admin.saving
            : isNew
              ? b.createAndContinue
              : b.saveBasic}
        </Button>
      </div>
    </form>
  );
}

export function AssessmentEditDrawer({
  assessmentId,
  onClose,
  onSaved,
  onManageAssignments,
}: {
  assessmentId: string | "new";
  onClose: () => void;
  onSaved: () => void;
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
        className="admin-console-theme sm:max-w-3xl"
      >
        <SheetHeader>
          <SheetTitle>
            {isNew ? d.createTitle : (detail?.title ?? d.editTitle)}
          </SheetTitle>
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
              <TabsTrigger
                className={tabTriggerClass}
                value="questions"
                disabled={isNew}
              >
                {d.tabs.questions}
              </TabsTrigger>
              <TabsTrigger
                className={tabTriggerClass}
                value="links"
                disabled={isNew}
              >
                {d.tabs.links}
              </TabsTrigger>
              <TabsTrigger
                className={tabTriggerClass}
                value="assignments"
                disabled={isNew}
              >
                {d.tabs.assignments}
              </TabsTrigger>
            </TabsList>

            <div className="min-h-0 flex-1 overflow-y-auto pt-4 pr-1">
              <TabsContent value="basic" className="mt-0">
                {isNew ? (
                  <BasicSettingsForm
                    detail={null}
                    isNew
                    onSubmitted={(createdId) => {
                      setActiveId(createdId);
                      setTab("questions");
                      onSaved();
                    }}
                  />
                ) : (
                  <EnterpriseState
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
                  <p className="rounded-xl border bg-muted/30 p-6 text-sm text-muted-foreground">
                    {d.saveRequiredHint}
                  </p>
                ) : (
                  <EnterpriseState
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
                  <p className="rounded-xl border bg-muted/30 p-6 text-sm text-muted-foreground">
                    {d.saveRequiredHint}
                  </p>
                ) : (
                  <EnterpriseState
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
                  <p className="rounded-xl border bg-muted/30 p-6 text-sm text-muted-foreground">
                    {d.saveRequiredHint}
                  </p>
                ) : (
                  <EnterpriseState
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
            </div>
          </Tabs>
        </div>
      </SheetContent>
    </Sheet>
  );
}
