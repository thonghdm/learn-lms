"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  Archive,
  ArrowRight,
  Calendar,
  Clock,
  Copy,
  Eye,
  Pencil,
  Plus,
  Rocket,
} from "lucide-react";
import { toast } from "sonner";
import { TableSkeleton } from "@/components/admin/admin-ui";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { FormAlert } from "@/components/ui/form-alert";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { usePersonalityAdminAccess } from "../access";
import {
  assessmentEndpoint,
  languages,
  type SurveyVersion,
} from "../fields";
import {
  AssessmentDraftDialog,
  type AssessmentDraftForm,
} from "./AssessmentDraftDialog";
import { AssessmentPreviewDialog } from "./AssessmentPreviewDialog";

type StatusFilter = "" | SurveyVersion["status"];

const STATUS_BADGE_STYLES: Record<SurveyVersion["status"], string> = {
  PUBLISHED:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300",
  DRAFT:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300",
  ARCHIVED:
    "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300",
};

const STATUS_DOT_STYLES: Record<SurveyVersion["status"], string> = {
  PUBLISHED: "bg-emerald-500",
  DRAFT: "bg-amber-500",
  ARCHIVED: "bg-slate-400",
};

const blankDraft: AssessmentDraftForm = {
  name: { ...languages },
  description: { ...languages },
  minimumMinutes: 5,
  maximumMinutes: 7,
  questionIds: [],
};

export default function PersonalityVersionsPage() {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const ui = s.adminUi.assessments;
  const access = usePersonalityAdminAccess();

  const versions = useAdminResource<SurveyVersion[]>(assessmentEndpoint);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [draft, setDraft] = useState<AssessmentDraftForm>();
  const [draftError, setDraftError] = useState<string | null>(null);
  const [preview, setPreview] = useState<SurveyVersion>();
  const [busy, setBusy] = useState(false);
  const [validationError, setValidationError] = useState(false);
  const [publishingVersion, setPublishingVersion] =
    useState<SurveyVersion | null>(null);
  const [archivingVersion, setArchivingVersion] =
    useState<SurveyVersion | null>(null);

  const endpoint = (id: string) => `${assessmentEndpoint}/${id}`;
  const allVersions = versions.data ?? [];
  const filteredVersions = statusFilter
    ? allVersions.filter((item) => item.status === statusFilter)
    : allVersions;

  const statusCounts = {
    ALL: allVersions.length,
    PUBLISHED: allVersions.filter((v) => v.status === "PUBLISHED").length,
    DRAFT: allVersions.filter((v) => v.status === "DRAFT").length,
    ARCHIVED: allVersions.filter((v) => v.status === "ARCHIVED").length,
  };

  function statusLabel(status: SurveyVersion["status"]) {
    if (status === "DRAFT") return s.draft;
    if (status === "PUBLISHED") return s.published;
    return s.archived;
  }

  function openCreate() {
    setDraftError(null);
    setValidationError(false);
    setDraft({
      ...blankDraft,
      name: { ...languages },
      description: { ...languages },
      questionIds: [],
    });
  }

  async function openPreview(version: SurveyVersion) {
    setBusy(true);
    setValidationError(false);
    try {
      const { data } = await api.get<SurveyVersion>(endpoint(version.id));
      setPreview(data);
    } catch (err) {
      toast.error(enterpriseError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function openEdit(version: SurveyVersion) {
    setBusy(true);
    setDraftError(null);
    setValidationError(false);
    try {
      const { data } = await api.get<SurveyVersion>(endpoint(version.id));
      setDraft({
        id: data.id,
        name: { ...data.name },
        description: { ...data.description },
        minimumMinutes: data.minimumMinutes,
        maximumMinutes: data.maximumMinutes,
        questionIds: data.items.map((item) => item.questionId),
      });
    } catch (err) {
      toast.error(enterpriseError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setBusy(true);
    setDraftError(null);
    const payload = {
      name: draft.name,
      description: draft.description,
      minimumMinutes: draft.minimumMinutes,
      maximumMinutes: draft.maximumMinutes,
      questionIds: draft.questionIds,
    };
    try {
      if (draft.id) {
        await api.put(endpoint(draft.id), payload);
        toast.success(ui.updatedToast);
      } else {
        await api.post(assessmentEndpoint, payload);
        toast.success(ui.createdToast);
      }
      setDraft(undefined);
      versions.reload();
    } catch (err) {
      setDraftError(enterpriseError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestPublish(version: SurveyVersion) {
    setBusy(true);
    setValidationError(false);
    try {
      const { data } = await api.get<{ errors: string[] }>(
        `${endpoint(version.id)}/validation`,
      );
      if (data.errors.length) {
        setValidationError(true);
        toast.error(s.validation);
        return;
      }
      setPublishingVersion(version);
    } catch (err) {
      toast.error(enterpriseError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmPublish() {
    if (!publishingVersion) return;
    try {
      await api.post(`${endpoint(publishingVersion.id)}/publish`);
      toast.success(ui.publishedToast);
      versions.reload();
    } catch (err) {
      toast.error(enterpriseError(err, t));
      throw err;
    }
  }

  async function handleDuplicate(version: SurveyVersion) {
    setBusy(true);
    setValidationError(false);
    try {
      await api.post(`${endpoint(version.id)}/duplicate`);
      toast.success(ui.duplicatedToast);
      versions.reload();
    } catch (err) {
      toast.error(enterpriseError(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmArchive() {
    if (!archivingVersion) return;
    try {
      await api.post(`${endpoint(archivingVersion.id)}/archive`);
      toast.success(ui.archivedToast);
      versions.reload();
    } catch (err) {
      toast.error(enterpriseError(err, t));
      throw err;
    }
  }

  const filterCards: {
    value: StatusFilter;
    label: string;
    count: number;
    badge?: string;
  }[] = [
    { value: "", label: s.all, count: statusCounts.ALL },
    {
      value: "PUBLISHED",
      label: s.published,
      count: statusCounts.PUBLISHED,
      badge: STATUS_DOT_STYLES.PUBLISHED,
    },
    {
      value: "DRAFT",
      label: s.draft,
      count: statusCounts.DRAFT,
      badge: STATUS_DOT_STYLES.DRAFT,
    },
    {
      value: "ARCHIVED",
      label: s.archived,
      count: statusCounts.ARCHIVED,
      badge: STATUS_DOT_STYLES.ARCHIVED,
    },
  ];

  return (
    <section className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {s.assessments}
          </h2>
          <p className="text-sm text-muted-foreground">{ui.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {access.settings ? (
            <Button asChild variant="outline" size="sm" className="h-9">
              <Link href="/admin/personality/settings">
                <span>{ui.goToSettings}</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {access.createVersion ? (
            <Button onClick={openCreate} size="sm" className="h-9">
              <Plus aria-hidden="true" className="size-4" />
              <span>{s.create}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Status Summary Filter Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {filterCards.map((card) => {
          const active = statusFilter === card.value;
          return (
            <button
              key={card.value || "ALL"}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusFilter(card.value)}
              className={cn(
                "flex items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary/25"
                  : "bg-card hover:border-foreground/20 hover:bg-muted/30",
              )}
            >
              <div className="flex min-w-0 items-center gap-2">
                {card.badge ? (
                  <span
                    aria-hidden="true"
                    className={cn("size-2 shrink-0 rounded-full", card.badge)}
                  />
                ) : null}
                <span className="truncate text-sm font-medium text-foreground">
                  {card.label}
                </span>
              </div>
              <span className="text-lg font-semibold tabular-nums text-foreground">
                {card.count}
              </span>
            </button>
          );
        })}
      </div>

      {validationError ? <FormAlert message={s.validation} /> : null}

      {/* Content */}
      {versions.loading ? (
        <TableSkeleton label={s.loading} columns={4} rows={4} />
      ) : versions.error ? (
        <ErrorState
          title={t.common.admin.errorTitle}
          message={s.error}
          retryLabel={s.retry}
          onRetry={versions.reload}
        />
      ) : filteredVersions.length === 0 ? (
        <EmptyState
          title={allVersions.length === 0 ? ui.emptyTitle : ui.noMatchTitle}
          description={
            allVersions.length === 0
              ? ui.emptyDescription
              : ui.noMatchDescription
          }
          action={
            allVersions.length > 0 ? (
              <Button variant="outline" onClick={() => setStatusFilter("")}>
                {s.all}
              </Button>
            ) : access.createVersion ? (
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" className="size-4" />
                <span>{s.create}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredVersions.map((version) => (
            <article
              key={version.id}
              className="flex flex-col justify-between gap-4 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-foreground/20 sm:flex-row sm:items-center sm:p-5"
            >
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-semibold text-foreground">
                    {version.name[locale]}
                  </h3>
                  <Badge variant="outline" className="font-mono text-xs">
                    v{version.number}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-medium",
                      STATUS_BADGE_STYLES[version.status],
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        STATUS_DOT_STYLES[version.status],
                      )}
                    />
                    {statusLabel(version.status)}
                  </Badge>
                  {version.isDefault && (
                    <Badge variant="secondary">{s.defaultVersion}</Badge>
                  )}
                </div>

                {version.description[locale] ? (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {version.description[locale]}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock aria-hidden="true" className="size-3.5" />
                    {ui.minutesRange(
                      version.minimumMinutes,
                      version.maximumMinutes,
                    )}
                  </span>
                  {version.publishedAt ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar aria-hidden="true" className="size-3.5" />
                      {ui.publishedOn}:{" "}
                      {new Date(version.publishedAt).toLocaleDateString(locale)}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t pt-3 sm:shrink-0 sm:border-t-0 sm:pt-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void openPreview(version)}
                >
                  <Eye aria-hidden="true" className="size-3.5" />
                  <span>{s.preview}</span>
                </Button>

                {version.status === "DRAFT" && access.editVersion ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void openEdit(version)}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                    <span>{s.edit}</span>
                  </Button>
                ) : null}

                {version.status === "DRAFT" && access.publish ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() => void handleRequestPublish(version)}
                  >
                    <Rocket aria-hidden="true" className="size-3.5" />
                    <span>{s.publish}</span>
                  </Button>
                ) : null}

                {access.createVersion ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void handleDuplicate(version)}
                  >
                    <Copy aria-hidden="true" className="size-3.5" />
                    <span>{s.duplicate}</span>
                  </Button>
                ) : null}

                {access.publish && version.status !== "ARCHIVED" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={busy}
                    onClick={() => setArchivingVersion(version)}
                  >
                    <Archive aria-hidden="true" className="size-3.5" />
                    <span>{s.archive}</span>
                  </Button>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      <AssessmentDraftDialog
        key={draft?.id ?? (draft ? "new" : "closed")}
        draft={draft}
        saving={busy}
        errorMessage={draftError}
        onOpenChange={(open) => {
          if (!open) setDraft(undefined);
        }}
        onChange={setDraft}
        onSubmit={handleSaveDraft}
      />

      <AssessmentPreviewDialog
        key={preview?.id ?? "none"}
        version={preview}
        onClose={() => setPreview(undefined)}
      />

      <ConfirmActionDialog
        open={Boolean(publishingVersion)}
        onOpenChange={(open) => {
          if (!open) setPublishingVersion(null);
        }}
        title={ui.publishConfirmTitle}
        description={ui.publishConfirmDescription}
        confirmLabel={ui.publishConfirmAction}
        confirmingLabel={ui.publishing}
        cancelLabel={qb.cancel}
        onConfirm={handleConfirmPublish}
      />

      <ConfirmActionDialog
        open={Boolean(archivingVersion)}
        onOpenChange={(open) => {
          if (!open) setArchivingVersion(null);
        }}
        title={ui.archiveConfirmTitle}
        description={ui.archiveConfirmDescription}
        confirmLabel={ui.archiveConfirmAction}
        confirmingLabel={ui.archiving}
        cancelLabel={qb.cancel}
        destructive
        onConfirm={handleConfirmArchive}
      />
    </section>
  );
}
