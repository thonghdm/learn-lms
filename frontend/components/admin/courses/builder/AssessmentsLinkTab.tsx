"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileQuestion,
  Pencil,
  Plus,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { AssessmentEditDrawer } from "@/components/admin/assessments/AssessmentEditDrawer";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type {
  AssessmentPlacement,
  CourseAssessmentLinkSummary,
  CourseAssessmentLinksResponse,
} from "@/types/admin-assessments";
import { CourseAssessmentPickerModal } from "./CourseAssessmentPickerModal";

type PlacementTarget = {
  placement: AssessmentPlacement;
  chapterId?: string;
  sessionId?: string;
  chapterTitle?: string;
};

const placementStyles: Record<AssessmentPlacement, string> = {
  PRE_COURSE: "border-info/30 bg-info-soft text-info",
  CHAPTER: "border-info/30 bg-info-soft text-info",
  SESSION: "border-info/30 bg-info-soft text-info",
  POST_COURSE: "border-success/30 bg-success-soft text-success",
};

function AssessmentLinkCard({
  link,
  index,
  groupLength,
  intlTag,
  now,
  toggling,
  structureProtected,
  onToggleRequired,
  onMove,
  reorderingDisabled,
  onEdit,
  onUnlink,
}: {
  link: CourseAssessmentLinkSummary;
  index: number;
  groupLength: number;
  intlTag: string;
  now: number;
  toggling: boolean;
  structureProtected?: boolean;
  onToggleRequired: (next: boolean) => void;
  reorderingDisabled: boolean;
  onMove: (delta: -1 | 1) => void;
  onEdit: () => void;
  onUnlink: () => void;
}) {
  const { t } = useLocale();
  const m = t.courseBuilder.assessmentSettings;
  const assessment = link.assessment;
  const scheduled =
    assessment.status === "PUBLISHED" &&
    assessment.availableFrom &&
    new Date(assessment.availableFrom).getTime() > now;
  const scheduledText = scheduled
    ? new Intl.DateTimeFormat(intlTag, {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(assessment.availableFrom!))
    : null;
  const statusVariant =
    assessment.status === "PUBLISHED"
      ? "success"
      : assessment.status === "ARCHIVED"
        ? "secondary"
        : "warning";
  const hasWarning = assessment.status !== "PUBLISHED" || assessment.questionCount === 0;

  return (
    <article className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="min-w-0 text-sm font-semibold leading-snug text-foreground">
            {assessment.title}
          </h4>
          <Badge variant={statusVariant}>{t.courses.status[assessment.status]}</Badge>
          {link.requiredForCompletion ? (
            <Badge variant="info">{m.status.requiredBadge}</Badge>
          ) : null}
          {scheduledText ? (
            <Badge variant="info">
              <CalendarClock aria-hidden="true" />
              {m.status.scheduled(scheduledText)}
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <FileQuestion aria-hidden="true" className="size-3.5" />
            {m.status.questionCount(assessment.questionCount)}
          </span>
          <span>
            {assessment.graded
              ? m.status.score(
                  new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(
                    assessment.passScore,
                  ),
                  new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(
                    assessment.totalPoints,
                  ),
                )
              : m.status.ungraded}
          </span>
          {assessment.timeLimitEnabled && assessment.timeLimitMinutes ? (
            <span className="inline-flex items-center gap-1">
              <Clock3 aria-hidden="true" className="size-3.5" />
              {m.status.timeLimit(assessment.timeLimitMinutes)}
            </span>
          ) : null}
          {assessment.allowRetake ? (
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              {m.status.retake}
            </span>
          ) : null}
        </div>
        {hasWarning ? (
          <p className="flex items-start gap-1.5 text-xs leading-relaxed text-warning">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {assessment.questionCount === 0
              ? m.status.emptyQuestionsWarning
              : m.status.warning}
          </p>
        ) : null}
        <label className="inline-flex cursor-pointer items-center gap-2 pt-0.5 text-xs font-medium text-foreground">
          <Switch
            checked={Boolean(link.requiredForCompletion)}
            disabled={toggling || structureProtected}
            onCheckedChange={(checked) => onToggleRequired(Boolean(checked))}
            aria-label={m.status.requiredToggle}
          />
          <span>{m.status.requiredToggle}</span>
        </label>
        {link.requiredForCompletion && !assessment.allowRetake ? (
          <p className="flex items-start gap-1.5 text-xs leading-relaxed text-warning">
            <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            {m.status.noRetakeRequiredWarning}
          </p>
        ) : null}
      </div>

      <div
        className="flex shrink-0 flex-wrap items-center gap-1.5 sm:justify-end"
        aria-label={m.aria.assessmentActions(assessment.title)}
      >
        {groupLength >= 2 ? (
          <>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={reorderingDisabled || index === 0}
              aria-label={m.actions.moveUp}
              onClick={() => onMove(-1)}
            >
              <ArrowUp aria-hidden="true" className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={reorderingDisabled || index === groupLength - 1}
              aria-label={m.actions.moveDown}
              onClick={() => onMove(1)}
            >
              <ArrowDown aria-hidden="true" className="size-4" />
            </Button>
          </>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={onEdit}>
          <Pencil aria-hidden="true" className="size-3.5" />
          <span className="hidden sm:inline">{m.actions.edit}</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={structureProtected}
          className="text-destructive hover:bg-destructive-soft hover:text-destructive"
          onClick={onUnlink}
        >
          <Unlink aria-hidden="true" className="size-3.5" />
          <span className="hidden sm:inline">{m.actions.unlink}</span>
        </Button>
      </div>
    </article>
  );
}

function SectionHeader({
  step,
  title,
  description,
  showActions = true,
  onAttach,
  onCreate,
}: {
  step: number;
  title: string;
  description: string;
  showActions?: boolean;
  onAttach?: () => void;
  onCreate?: () => void;
}) {
  const { t } = useLocale();
  const m = t.courseBuilder.assessmentSettings;
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          {step}
        </span>
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>
      {showActions ? (
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onAttach}>
            <Plus aria-hidden="true" className="size-4" />
            {m.actions.attach}
          </Button>
          <Button type="button" size="sm" onClick={onCreate}>
            <Plus aria-hidden="true" className="size-4" />
            {m.actions.createAndAttach}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function AssessmentsLinkTab({
  course,
  onSaved,
}: {
  course: CourseBuilderDetail;
  onSaved?: () => void;
}) {
  const { t, intlTag } = useLocale();
  const router = useRouter();
  const m = t.courseBuilder.assessmentSettings;
  const o = t.offlineCourseAdmin;
  const offline = course.deliveryMode === "OFFLINE";
  const structureProtected = Boolean(course.structureProtected);
  const [pickerTarget, setPickerTarget] = useState<PlacementTarget | null>(null);
  const [drawerId, setDrawerId] = useState<string | "new" | null>(null);
  const [drawerTarget, setDrawerTarget] = useState<PlacementTarget | null>(null);
  const [deleting, setDeleting] = useState<CourseAssessmentLinkSummary | null>(null);
  const busyLock = useRef(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const resource = useAdminResource<CourseAssessmentLinksResponse>(
    `/admin/courses/${course.id}/assessment-links`,
  );
  const links = useMemo(() => resource.data?.links ?? [], [resource.data?.links]);
  const [now] = useState(() => Date.now());

  const groupLinks = useCallback(
    (placement: AssessmentPlacement, targetId?: string) =>
      links.filter(
        (link) =>
          link.placement === placement &&
          (placement !== "CHAPTER" || link.chapterId === targetId) &&
          (placement !== "SESSION" || link.sessionId === targetId),
      ),
    [links],
  );
  const preCourseLinks = useMemo(() => groupLinks("PRE_COURSE"), [groupLinks]);
  const postCourseLinks = useMemo(() => groupLinks("POST_COURSE"), [groupLinks]);
  const chapterCount = links.filter((link) => link.placement === "CHAPTER").length;
  const sessionCount = links.filter((link) => link.placement === "SESSION").length;
  const chapters = course.lessons.flatMap((chapter, index) =>
    !offline || groupLinks("CHAPTER", chapter.id).length
      ? [{
          placement: "CHAPTER" as const,
          chapterId: chapter.id,
          chapterTitle: m.sections.chapter.chapterHeading(index + 1, chapter.title),
          canAttach: !offline,
        }]
      : [],
  );
  const sessions = (course.offlineSessions ?? []).flatMap((session, index) =>
    session.status !== "CANCELLED" || groupLinks("SESSION", session.id).length
      ? [{
          placement: "SESSION" as const,
          sessionId: session.id,
          chapterTitle: o.sessionHeading(index + 1, session.title),
          canAttach: session.status !== "CANCELLED",
        }]
      : [],
  );
  const targets = offline ? [...sessions, ...chapters] : chapters;

  const openPicker = (target: PlacementTarget) => setPickerTarget(target);
  const openCreator = (target: PlacementTarget) => {
    setDrawerTarget(target);
    setDrawerId("new");
  };

  const linkAssessments = async (assessmentIds: string[], target: PlacementTarget) => {
    if (busyLock.current) return;
    busyLock.current = true;
    setBusyKey(`link:${target.placement}:${target.sessionId ?? target.chapterId ?? "course"}`);
    try {
      for (const assessmentId of assessmentIds) {
        await api.post(`/admin/assessments/${assessmentId}/course-links`, {
          courseId: course.id,
          placement: target.placement,
          chapterId: target.chapterId,
          sessionId: target.sessionId,
        });
      }
      toast.success(m.toast.linked(assessmentIds.length));
      resource.reload();
      onSaved?.();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      resource.reload();
      throw error;
    } finally {
      busyLock.current = false;
      setBusyKey(null);
    }
  };

  const reorder = async (
    target: PlacementTarget,
    group: CourseAssessmentLinkSummary[],
    index: number,
    delta: -1 | 1,
  ) => {
    const toIndex = index + delta;
    if (toIndex < 0 || toIndex >= group.length || busyLock.current) return;
    busyLock.current = true;
    const next = [...group];
    [next[index], next[toIndex]] = [next[toIndex], next[index]];
    const key = `reorder:${target.placement}:${target.sessionId ?? target.chapterId ?? "course"}`;
    setBusyKey(key);
    try {
      await api.put(`/admin/courses/${course.id}/assessment-links/reorder`, {
        placement: target.placement,
        chapterId: target.chapterId,
        sessionId: target.sessionId,
        orderedLinkIds: next.map((link) => link.id),
      });
      toast.success(m.toast.reordered);
      resource.reload();
      onSaved?.();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusyKey(null);
    }
  };

  const toggleRequired = async (
    link: CourseAssessmentLinkSummary,
    nextRequired: boolean,
  ) => {
    if (busyLock.current) return;
    busyLock.current = true;
    const key = `required:${link.id}`;
    setBusyKey(key);
    try {
      await api.patch(
        `/admin/courses/${course.id}/assessment-links/${link.id}`,
        { requiredForCompletion: nextRequired },
      );
      resource.reload();
      onSaved?.();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusyKey(null);
    }
  };

  const renderLinks = (target: PlacementTarget, group: CourseAssessmentLinkSummary[]) =>
    group.length ? (
      <div className="space-y-2.5">
        {group.map((link, index) => (
          <AssessmentLinkCard
            key={link.id}
            link={link}
            index={index}
            groupLength={group.length}
            intlTag={intlTag}
            now={now}
            toggling={busyKey === `required:${link.id}`}
            structureProtected={structureProtected}
            onToggleRequired={(next) => void toggleRequired(link, next)}
            reorderingDisabled={busyKey !== null || structureProtected}
            onMove={(delta) => void reorder(target, group, index, delta)}
            onEdit={() => {
              setDrawerTarget(null);
              setDrawerId(link.assessmentId);
            }}
            onUnlink={() => setDeleting(link)}
          />
        ))}
      </div>
    ) : (
      <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
        {target.placement === "PRE_COURSE"
          ? m.sections.preCourse.empty
          : target.placement === "POST_COURSE"
            ? m.sections.postCourse.empty
            : target.placement === "SESSION"
              ? o.noSessionAssessments
              : m.sections.chapter.empty}
      </p>
    );

  const currentPickerLinks = pickerTarget
    ? groupLinks(pickerTarget.placement, pickerTarget.sessionId ?? pickerTarget.chapterId)
    : [];
  const drawerCreated = async (assessmentId: string) => {
    if (!drawerTarget) return;
    try {
      await linkAssessments([assessmentId], drawerTarget);
    } catch {
      // The link request already surfaced a localized toast.
    }
  };

  return (
    <>
      <div className="space-y-5">
        <section className="rounded-xl border bg-card p-5 sm:p-6">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0 space-y-1">
              <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {m.title}
              </h1>
              <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
                {offline ? o.offlineAssessmentIntro : m.description}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge className={cn("border", placementStyles.PRE_COURSE)}>
                {m.summary.preCourse(resource.data?.counts.preCourse ?? preCourseLinks.length)}
              </Badge>
              <Badge className={cn("border", placementStyles.CHAPTER)}>
                {offline
                  ? o.sessionAssessmentCount(resource.data?.counts.session ?? sessionCount)
                  : m.summary.chapter(resource.data?.counts.chapter ?? chapterCount)}
              </Badge>
              <Badge className={cn("border", placementStyles.POST_COURSE)}>
                {m.summary.postCourse(resource.data?.counts.postCourse ?? postCourseLinks.length)}
              </Badge>
              <Button asChild type="button" size="sm" variant="ghost">
                <Link href="/admin/assessments">
                  {m.manageBank}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        <EnterpriseState
          loading={resource.loading && !resource.data}
          error={resource.error}
          retry={resource.reload}
        >
          <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
            <SectionHeader
              step={1}
              title={m.sections.preCourse.title}
              description={m.sections.preCourse.description}
              showActions={!structureProtected}
              onAttach={() => openPicker({ placement: "PRE_COURSE" })}
              onCreate={() => openCreator({ placement: "PRE_COURSE" })}
            />
            {renderLinks({ placement: "PRE_COURSE" }, preCourseLinks)}
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
            <SectionHeader
              step={2}
              title={offline ? o.sessionAssessments : m.sections.chapter.title}
              description={offline ? o.sessionAssessmentHint : m.sections.chapter.description}
              showActions={false}
            />
            {offline && sessions.length === 0 ? (
              <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
                {o.noCourseworkSessions}
              </p>
            ) : null}
            {targets.length === 0 && !offline ? (
              <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-4 text-sm text-muted-foreground">
                {m.sections.chapter.noChapters}
              </p>
            ) : (
              <div className="space-y-3">
                {targets.map((target) => {
                  const targetId = "sessionId" in target ? target.sessionId : target.chapterId;
                  const chapterLinks = groupLinks(target.placement, targetId);
                  return (
                    <div key={targetId} className="space-y-3 rounded-xl border bg-muted/[0.12] p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0 flex items-center gap-2">
                          <h3 className="min-w-0 truncate text-sm font-semibold text-foreground">
                            {target.chapterTitle}
                          </h3>
                          <Badge variant="secondary" className="shrink-0">
                            {m.sections.chapter.linkedCount(chapterLinks.length)}
                          </Badge>
                          {offline && target.placement === "CHAPTER" ? (
                            <Badge variant="outline">{o.legacyChapterLinks}</Badge>
                          ) : null}
                        </div>
                        {target.canAttach && !structureProtected ? <div className="flex shrink-0 gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={() => openPicker(target)}>
                            <Plus aria-hidden="true" className="size-4" />
                            {m.actions.attach}
                          </Button>
                          <Button type="button" size="sm" onClick={() => openCreator(target)}>
                            <Plus aria-hidden="true" className="size-4" />
                            {m.actions.createNew}
                          </Button>
                        </div> : null}
                      </div>
                      {renderLinks(target, chapterLinks)}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
            <SectionHeader
              step={3}
              title={m.sections.postCourse.title}
              description={m.sections.postCourse.description}
              showActions={!structureProtected}
              onAttach={() => openPicker({ placement: "POST_COURSE" })}
              onCreate={() => openCreator({ placement: "POST_COURSE" })}
            />
            {renderLinks({ placement: "POST_COURSE" }, postCourseLinks)}
          </section>
        </EnterpriseState>
      </div>

      {pickerTarget ? (
        <CourseAssessmentPickerModal
          key={`${pickerTarget.placement}:${pickerTarget.sessionId ?? pickerTarget.chapterId ?? "course"}`}
          open
          placement={pickerTarget.placement}
          chapterTitle={pickerTarget.chapterTitle}
          linkedIds={currentPickerLinks.map((link) => link.assessmentId)}
          onClose={() => setPickerTarget(null)}
          onLinked={(ids) => linkAssessments(ids, pickerTarget)}
          onCreateNew={() => openCreator(pickerTarget)}
        />
      ) : null}

      {drawerId ? (
        <AssessmentEditDrawer
          assessmentId={drawerId}
          onClose={() => {
            setDrawerId(null);
            setDrawerTarget(null);
          }}
          onSaved={() => resource.reload()}
          onCreated={(assessmentId) => void drawerCreated(assessmentId)}
          onManageAssignments={(assessmentId) => {
            setDrawerId(null);
            router.push(`/admin/assessments?tab=assignments&assessmentId=${assessmentId}`);
          }}
        />
      ) : null}

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? m.dialog.unlinkTitle(deleting.assessment.title) : m.dialog.confirm}
        description={m.dialog.unlinkDescription}
        confirmLabel={m.dialog.confirm}
        confirmingLabel={m.dialog.confirming}
        cancelLabel={t.common.admin.cancel}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/assessments/${deleting.assessmentId}/course-links/${deleting.id}`);
            toast.success(m.toast.unlinked);
            setDeleting(null);
            resource.reload();
            onSaved?.();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </>
  );
}
