"use client";

import { useMemo, useState } from "react";
import { Check, Clock3, FileQuestion, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Badge } from "@/components/ui/badge";
import { EnterpriseSelect, EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { courseStatuses } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseStatus } from "@/types";
import type {
  Assessment,
  AssessmentPlacement,
  AssessmentsPageResponse,
} from "@/types/admin-assessments";

export function CourseAssessmentPickerModal({
  open,
  placement,
  chapterTitle,
  linkedIds,
  onClose,
  onLinked,
  onCreateNew,
}: {
  open: boolean;
  placement: AssessmentPlacement;
  chapterTitle?: string;
  linkedIds: string[];
  onClose: () => void;
  onLinked: (assessmentIds: string[]) => Promise<void>;
  onCreateNew: () => void;
}) {
  const { t, intlTag } = useLocale();
  const m = t.courseBuilder.assessmentSettings;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ALL" | CourseStatus>("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const resource = useAdminResource<AssessmentsPageResponse>(
    open ? "/admin/assessments?page=1&pageSize=100" : null,
  );

  const linked = useMemo(() => new Set(linkedIds), [linkedIds]);
  const visible = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase();
    return (resource.data?.items ?? []).filter((assessment) => {
      const matchesSearch = !normalized || assessment.title.toLocaleLowerCase().includes(normalized);
      const matchesStatus = status === "ALL" || assessment.status === status;
      return matchesSearch && matchesStatus;
    });
  }, [resource.data?.items, search, status]);
  const position = chapterTitle ?? t.assessments.placements[placement];

  const formatNum = (value: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(value);

  const toggle = (assessment: Assessment) => {
    if (linked.has(assessment.id)) return;
    setSelectedIds((current) =>
      current.includes(assessment.id)
        ? current.filter((id) => id !== assessment.id)
        : [...current, assessment.id],
    );
  };

  const confirm = async () => {
    if (!selectedIds.length || busy) return;
    setBusy(true);
    try {
      await onLinked(selectedIds);
      onClose();
    } catch {
      // The parent owns the localized error toast; keep the selection recoverable.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-w-2xl"
      >
        <DialogHeader className="pr-7">
          <DialogTitle>{m.picker.title}</DialogTitle>
          <DialogDescription>{m.picker.description(position)}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={m.picker.searchPlaceholder}
            aria-label={m.picker.searchPlaceholder}
            className="h-10"
          />
          <EnterpriseSelect
            value={status}
            onValueChange={(next) => setStatus(next as "ALL" | CourseStatus)}
            aria-label={m.picker.allStatuses}
            className="h-10"
            options={[
              { value: "ALL", label: m.picker.allStatuses },
              ...courseStatuses.map((value) => ({
                value,
                label: t.courses.status[value],
              })),
            ]}
          />
        </div>

        <EnterpriseState
          loading={resource.loading && !resource.data}
          error={resource.error}
          retry={resource.reload}
        >
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {visible.length ? (
              visible.map((assessment) => {
                const isLinked = linked.has(assessment.id);
                const isSelected = selectedIds.includes(assessment.id);
                return (
                  <div
                    key={assessment.id}
                    className="flex w-full items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03]"
                  >
                    <Checkbox
                      checked={isLinked || isSelected}
                      disabled={isLinked || busy}
                      onCheckedChange={() => toggle(assessment)}
                      aria-label={assessment.title}
                    />
                    <button
                      type="button"
                      disabled={isLinked || busy}
                      onClick={() => toggle(assessment)}
                      className="min-w-0 flex-1 space-y-1.5 text-left disabled:cursor-not-allowed disabled:opacity-65"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="line-clamp-1 text-sm font-semibold text-foreground">
                          {assessment.title}
                        </span>
                        <Badge
                          variant={
                            assessment.status === "PUBLISHED"
                              ? "success"
                              : assessment.status === "ARCHIVED"
                                ? "secondary"
                                : "warning"
                          }
                        >
                          {t.courses.status[assessment.status]}
                        </Badge>
                        {isLinked ? (
                          <Badge variant="outline">
                            <Check aria-hidden="true" />
                            {m.picker.alreadyLinked}
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <FileQuestion aria-hidden="true" className="size-3.5" />
                          {m.picker.questions(assessment.questionCount)}
                        </span>
                        <span>
                          {assessment.graded
                            ? m.picker.score(
                                formatNum(assessment.passScore),
                                formatNum(assessment.totalPoints),
                              )
                            : t.courseBuilder.assessmentSettings.status.ungraded}
                        </span>
                        {assessment.timeLimitEnabled && assessment.timeLimitMinutes ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock3 aria-hidden="true" className="size-3.5" />
                            {m.picker.timeLimit(assessment.timeLimitMinutes)}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </div>
                );
              })
            ) : (
              <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
                {m.picker.noMatches}
              </p>
            )}
          </div>
        </EnterpriseState>

        <DialogFooter className="items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              onClose();
              onCreateNew();
            }}
          >
            <Plus aria-hidden="true" />
            {m.picker.createNew}
          </Button>
          <Button type="button" disabled={busy || !selectedIds.length} onClick={() => void confirm()}>
            {busy ? <Spinner /> : null}
            {busy ? m.actions.attach : m.picker.confirmAttach(selectedIds.length)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
