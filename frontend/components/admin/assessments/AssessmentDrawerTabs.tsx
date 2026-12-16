"use client";
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowUpRight, Plus, Trash2 } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { QuestionTypeBadge } from "./QuestionTypeBadge";
import { useKeyedBusy, useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { useAdminResource } from "@/hooks/useAdminResource";
import { moveItem } from "@/lib/admin-course-builder";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import {
  ASSESSMENT_PLACEMENTS,
  type AssessmentDetail,
  type AssessmentPlacement,
  type AssessmentQuestionLink,
  type CourseLinkPayload,
  type Question,
} from "@/types/admin-assessments";
import { AssessmentQuestionsPicker } from "./AssessmentQuestionsPicker";

interface CourseLinkOption {
  id: string;
  title: string;
  deliveryMode: "ONLINE" | "OFFLINE";
  offlineSessions: { id: string; title: string }[];
  lessons: { id: string; title: string; order: number }[];
}

interface DraftQuestionItem {
  questionId: string;
  points: number;
  question: Question;
}

export function DrawerQuestionsTab({
  assessment,
  onSaved,
}: {
  assessment: AssessmentDetail;
  onSaved: () => void;
}) {
  const { t, intlTag } = useLocale();
  const qm = t.assessments.drawer.questions;
  const bm = t.assessments.drawer.basic;
  const [items, setItems] = useState<DraftQuestionItem[]>(() =>
    assessment.questions.map((link: AssessmentQuestionLink) => ({
      questionId: link.questionId,
      points: link.points,
      question: link.question,
    })),
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const saveLock = useRef(false);
  const [busy, setBusy] = useState(false);

  const totalPoints = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.points) || 0), 0),
    [items],
  );
  const existingIds = useMemo(
    () => new Set(items.map((item) => item.questionId)),
    [items],
  );
  const formatNum = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(n);
  const emptyPublished = assessment.status === "PUBLISHED" && items.length === 0;
  const blocksPublished =
    assessment.status === "PUBLISHED" &&
    (items.length === 0 ||
      (assessment.graded && totalPoints < assessment.passScore));

  const handleSave = async () => {
    if (saveLock.current) return;
    saveLock.current = true;
    setBusy(true);
    try {
      await api.put(`/admin/assessments/${assessment.id}/questions`, {
        items: items.map((item, order) => ({
          questionId: item.questionId,
          points: Math.max(0, Number(item.points) || 0),
          order,
        })),
      });
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3">
        <p className="text-sm font-medium tabular-nums">
          {qm.summaryPill(
            items.length,
            formatNum(totalPoints),
            formatNum(assessment.passScore),
          )}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => setPickerOpen(true)}
        >
          <Plus aria-hidden="true" />
          {qm.addFromBank}
        </Button>
      </div>

      {emptyPublished ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{bm.emptyPublishBlockedHint}</span>
        </div>
      ) : assessment.graded && totalPoints < assessment.passScore ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>
            {bm.passScoreWarning(
              formatNum(totalPoints),
              formatNum(assessment.passScore),
            )}
          </span>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center">
          <p className="font-medium">{qm.emptyTitle}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {qm.emptyDescription}
          </p>
        </div>
      ) : (
        <AdminSortableList
          items={items}
          getKey={(item) => item.questionId}
          disabled={busy}
          getLabel={(item) => item.question.prompt}
          onReorder={(from, to) =>
            setItems((prev) => moveItem(prev, from, to))
          }
          itemClassName="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
          renderItem={(item, _index, { handle }) => {
            const ptsId = `assess-q-pts-${item.questionId}`;
            return (
              <>
                {handle}
                <div className="min-w-44 flex-1 space-y-1.5">
                  <p className="line-clamp-2 text-sm font-medium">
                    {item.question.prompt}
                  </p>
                  <QuestionTypeBadge type={item.question.type} />
                </div>
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor={ptsId}
                    className="text-xs text-muted-foreground"
                  >
                    {qm.pointsLabel}
                  </Label>
                  <Input
                    id={ptsId}
                    type="number"
                    min={0}
                    max={1000000}
                    step="0.5"
                    disabled={busy}
                    className="w-20 tabular-nums"
                    value={item.points}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setItems((prev) =>
                        prev.map((row) =>
                          row.questionId === item.questionId
                            ? {
                                ...row,
                                points: Number.isNaN(next)
                                  ? 0
                                  : Math.max(0, next),
                              }
                            : row,
                        ),
                      );
                    }}
                  />
                </div>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                  aria-label={qm.removeQuestion}
                  onClick={() =>
                    setItems((prev) =>
                      prev.filter((row) => row.questionId !== item.questionId),
                    )
                  }
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </Button>
              </>
            );
          }}
        />
      )}

      <div className="flex justify-end border-t pt-4">
        <ButtonLoading
          type="button"
          loading={busy}
          loadingText={t.common.admin.saving}
          disabled={blocksPublished}
          onClick={() => void handleSave()}
        >
          {qm.saveQuestions}
        </ButtonLoading>
      </div>

      {pickerOpen ? (
        <AssessmentQuestionsPicker
          open
          existingIds={existingIds}
          onClose={() => setPickerOpen(false)}
          onAdd={(added) =>
            setItems((prev) => [
              ...prev,
              ...added
                .filter((q) => !prev.some((row) => row.questionId === q.id))
                .map((question) => ({
                  questionId: question.id,
                  points: 10,
                  question,
                })),
            ])
          }
        />
      ) : null}
    </div>
  );
}

export function DrawerCourseLinksTab({
  assessment,
  onSaved,
}: {
  assessment: AssessmentDetail;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const lm = t.assessments.drawer.links;
  const courses = useAdminResource<CourseLinkOption[]>(
    "/admin/assessments/course-options",
  );
  const [courseId, setCourseId] = useState("");
  const [placement, setPlacement] =
    useState<AssessmentPlacement>("POST_COURSE");
  const [chapterId, setChapterId] = useState("");
  const { isBusy, runKeyed } = useKeyedBusy();
  const { pending: adding, run: add } = useSafeMutation(async (payload: CourseLinkPayload) => {
    await api.post(`/admin/assessments/${assessment.id}/course-links`, payload);
    toast.success(t.common.admin.saved);
    setChapterId("");
    onSaved();
  });

  const selectedCourse = (courses.data ?? []).find((c) => c.id === courseId);
  const chapters = selectedCourse?.lessons ?? [];
  const sessions = selectedCourse?.offlineSessions ?? [];
  const offline = selectedCourse?.deliveryMode === "OFFLINE";
  const scoped = placement === "CHAPTER" || placement === "SESSION";

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseId) {
      toast.error(t.common.admin.required);
      return;
    }
    if (scoped && !chapterId) {
      toast.error(offline ? t.common.admin.required : lm.chapterRequired);
      return;
    }
    try {
      const payload: CourseLinkPayload = {
        courseId,
        placement,
        ...(placement === "CHAPTER" ? { chapterId } : {}),
        ...(placement === "SESSION" ? { sessionId: chapterId } : {}),
      };
      await add(payload);
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(lm.duplicateLink);
      } else {
        toast.error(enterpriseError(error, t));
      }

    }
  };

  const handleRemove = (linkId: string) => runKeyed(linkId, async () => {
    try {
      await api.delete(
        `/admin/assessments/${assessment.id}/course-links/${linkId}`,
      );
      toast.success(t.common.admin.deleted);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));

    }
  });

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {lm.intro}
      </p>

      <form onSubmit={handleAdd} className="space-y-4">
        <fieldset disabled={adding} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <EnterpriseState
              skeletonVariant="form"
              loading={courses.loading}
              error={courses.error}
              retry={courses.reload}
            >
              <EnterpriseSelect
                label={lm.courseLabel}
                searchable
                required
                disabled={adding}
                value={courseId}
                onValueChange={(next) => {
                  setCourseId(next);
                  setChapterId("");
                  if (scoped) {
                    const nextCourse = courses.data?.find((course) => course.id === next);
                    setPlacement(nextCourse?.deliveryMode === "OFFLINE" ? "SESSION" : "CHAPTER");
                  }
                }}
                options={(courses.data ?? []).map((course) => ({
                  value: course.id,
                  label: course.title,
                }))}
              />
            </EnterpriseState>

            <EnterpriseSelect
              label={lm.placementLabel}
              disabled={adding}
              value={placement}
              onValueChange={(next) => {
                setPlacement(next as AssessmentPlacement);
                setChapterId("");
              }}
              options={ASSESSMENT_PLACEMENTS.filter((value) =>
                value === "CHAPTER" ? !offline : value !== "SESSION" || offline,
              ).map((value) => ({
                value,
                label: t.assessments.placements[value],
              }))}
            />
          </div>

          {scoped && courseId ? (
            <EnterpriseSelect
              label={offline ? t.offlineCourseAdmin.sessionScope : lm.chapterLabel}
              searchable
              required
              disabled={adding}
              value={chapterId}
              onValueChange={setChapterId}
              emptyMessage={offline ? t.offlineCourseAdmin.noCourseworkSessions : lm.noChapters}
              options={(offline ? sessions : chapters).map((chapter, idx) => ({
                value: chapter.id,
                label: offline ? t.offlineCourseAdmin.sessionHeading(idx + 1, chapter.title) : `${idx + 1}. ${chapter.title}`,
              }))}
            />
          ) : null}

          <div>
            <ButtonLoading loading={adding} loadingText={t.common.loading.saving}
              type="submit"
              variant="outline"
              disabled={!courseId}
              className="rounded-xl text-primary hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            >
              <Plus aria-hidden="true" />
              {lm.addLink}
            </ButtonLoading>
          </div>
        </fieldset>
      </form>

      <div className="space-y-2.5">
        <h3 className="text-sm font-semibold text-foreground">
          {lm.linkedHeading(assessment.courseLinks.length)}
        </h3>
        {assessment.courseLinks.length === 0 ? (
          <p className="rounded-xl border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
            {lm.emptyHint}
          </p>
        ) : (
          <ul className="space-y-2">
            {assessment.courseLinks.map((link) => (
              <li
                key={link.id}
                className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 px-4 py-3"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2.5 text-sm">
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium",
                      link.placement === "CHAPTER"
                        ? "border-info/30 bg-info-soft text-info"
                        : link.placement === "PRE_COURSE"
                          ? "border-accent-foreground/30 bg-accent text-accent-foreground"
                          : "border-success/30 bg-success-soft text-success",
                    )}
                  >
                    {t.assessments.list.placementShort[link.placement]}
                  </span>
                  <span className="min-w-0 leading-snug text-foreground">
                    {link.course.title}
                    {link.session || link.chapter ? (
                      <span className="text-muted-foreground">
                        {" "}
                        ({link.session?.title ?? link.chapter?.title})
                      </span>
                    ) : null}
                  </span>
                </div>
                <ButtonLoading loading={isBusy(link.id)}
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={adding}
                  className="shrink-0 text-destructive/80 hover:bg-destructive/10 hover:text-destructive"
                  aria-label={lm.removeLink}
                  onClick={() => void handleRemove(link.id)}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </ButtonLoading>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function DrawerAssignmentsTab({
  assessment,
  onManageAssignments,
}: {
  assessment: AssessmentDetail;
  onManageAssignments: (assessmentId: string) => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const am = t.assessments.drawer.assignments;
  const ca = t.courseAssignments;

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed text-muted-foreground">
        {am.intro}
      </p>

      {assessment.visibility !== "ASSIGNED_ONLY" ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning"
        >
          <AlertTriangle
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0"
          />
          <span>{am.publicWarning}</span>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-foreground">
          {am.heading(assessment.assignments.length)}
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onManageAssignments(assessment.id)}
          className="rounded-xl"
        >
          {am.manageButton}
          <ArrowUpRight aria-hidden="true" />
        </Button>
      </div>

      {assessment.assignments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{am.emptyHint}</p>
      ) : (
        <ul className="space-y-2.5">
          {assessment.assignments.map((item) => (
            <li
              key={item.id}
              className="space-y-2 rounded-xl border bg-card p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="secondary">
                  {item.targetType === "GROUP" ? ca.group : ca.individual}
                </Badge>
                <span className="text-xs font-medium tabular-nums text-muted-foreground">
                  {ca.matchedUsers}: {item.matchedUserCount}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {item.targets.orgUnits.map((unit) => (
                  <Badge key={unit.id} variant="outline">
                    {resolveMultiLang(unit.nameI18n, locale)}
                  </Badge>
                ))}
                {item.targets.roles.map((role) => (
                  <Badge key={role.id} variant="outline">
                    {resolveMultiLang(role.nameI18n, locale)}
                  </Badge>
                ))}
                {item.targets.users.map((user) => (
                  <Badge key={user.id} variant="outline">
                    {userName(user)}
                  </Badge>
                ))}
              </div>
              {item.dueAt ? (
                <p className="text-xs text-muted-foreground">
                  {t.courseBuilder.dueAt}:{" "}
                  {new Intl.DateTimeFormat(intlTag, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(item.dueAt))}
                </p>
              ) : null}
              {item.note ? (
                <p className="text-xs text-muted-foreground">{item.note}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
