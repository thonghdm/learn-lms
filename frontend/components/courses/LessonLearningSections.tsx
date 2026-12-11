"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BookMarked,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileAudio,
  FilePenLine,
  FileText,
  Paperclip,
} from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import type { CourseHomeworkResponse } from "@/types/course-homework";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ZoomableImage } from "@/components/ui/image-lightbox";
import { CourseHomeworkPanel } from "@/components/courses/CourseHomeworkPanel";
import {
  ContentWatermarkOverlay,
  type WatermarkIdentity,
} from "@/components/learning/ContentWatermarkOverlay";
import { mediaUrl } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CourseAssessmentLinkItem,
  CourseHomeworkSummaryItem,
  LessonGlossaryItem,
  LessonMediaAsset,
} from "@/types";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PrimaryAssetViewer({
  asset,
  title,
  identity,
  onPlayingChange,
}: {
  asset: LessonMediaAsset;
  title: string;
  identity?: WatermarkIdentity | null;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  const resolvedUrl = mediaUrl(asset.url);

  if (asset.mimeType === "application/pdf") {
    return (
      <div className="relative mb-6 overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5">
          <span className="flex min-w-0 items-center gap-2 text-xs font-medium text-foreground">
            <FileText
              aria-hidden="true"
              className="size-4 shrink-0 text-primary"
            />
            <span className="truncate">{asset.originalName}</span>
            <span className="text-muted-foreground tabular-nums">
              ({formatBytes(asset.sizeBytes)})
            </span>
          </span>
          <div className="flex items-center gap-1.5">
            <Button asChild size="sm" variant="outline" className="h-7 text-xs">
              <a href={resolvedUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" className="size-3.5" />
                {d.openFile}
              </a>
            </Button>
            <Button asChild size="sm" variant="ghost" className="h-7 text-xs">
              <a href={resolvedUrl} download={asset.originalName}>
                <Download aria-hidden="true" className="size-3.5" />
                {d.downloadFile}
              </a>
            </Button>
          </div>
        </div>
        <div className="relative h-[520px] w-full bg-background">
          <iframe
            src={resolvedUrl}
            title={asset.originalName || title}
            className="size-full border-0"
          />
          <ContentWatermarkOverlay identity={identity} />
        </div>
      </div>
    );
  }

  if (asset.mimeType.startsWith("image/")) {
    return (
      <div className="relative mb-6 overflow-hidden rounded-2xl border bg-card p-3 shadow-xs">
        <ZoomableImage
          src={resolvedUrl}
          alt={asset.originalName || title}
          className="mx-auto max-h-[480px] w-auto rounded-xl object-contain"
        />
        <ContentWatermarkOverlay identity={identity} />
      </div>
    );
  }

  if (asset.mimeType.startsWith("audio/")) {
    return (
      <div className="mb-6 flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-xs">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-foreground">
          <span className="flex size-9 items-center justify-center rounded-xl bg-accent text-primary">
            <FileAudio aria-hidden="true" className="size-4" />
          </span>
          <span className="truncate">{asset.originalName}</span>
        </div>
        <audio
          controls
          src={resolvedUrl}
          className="w-full"
          onPlay={() => onPlayingChange?.(true)}
          onPause={() => onPlayingChange?.(false)}
          onEnded={() => onPlayingChange?.(false)}
        />
      </div>
    );
  }

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
          <FileText aria-hidden="true" className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {asset.originalName}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {formatBytes(asset.sizeBytes)}
          </p>
        </div>
      </div>
      <Button asChild size="sm" variant="outline">
        <a href={resolvedUrl} download={asset.originalName}>
          <Download aria-hidden="true" className="size-4" />
          {d.downloadFile}
        </a>
      </Button>
    </div>
  );
}

export function LessonAttachmentsSection({
  attachments,
}: {
  attachments: LessonMediaAsset[];
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  if (!attachments.length) return null;

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <Paperclip aria-hidden="true" className="size-4" />
        </span>
        <h2 className="text-base font-semibold text-foreground">
          {d.attachmentsTitle}
        </h2>
        <Badge
          variant="secondary"
          className="h-5 px-2 text-[11px] tabular-nums"
        >
          {attachments.length}
        </Badge>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {attachments.map((file) => {
          const href = mediaUrl(file.url);
          return (
            <div
              key={file.id}
              className="flex items-center justify-between gap-3 rounded-xl border bg-muted/25 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <FileText
                  aria-hidden="true"
                  className="size-4 shrink-0 text-primary"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {file.originalName}
                  </p>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {formatBytes(file.sizeBytes)}
                  </p>
                </div>
              </div>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-8 shrink-0 text-xs"
              >
                <a href={href} download={file.originalName}>
                  <Download aria-hidden="true" className="size-3.5" />
                  {d.downloadFile}
                </a>
              </Button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LessonGlossarySection({
  items,
}: {
  items: LessonGlossaryItem[];
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  if (!items.length) return null;

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <BookMarked aria-hidden="true" className="size-4" />
        </span>
        <h2 className="text-base font-semibold text-foreground">
          {d.glossaryTitle}
        </h2>
        <Badge
          variant="secondary"
          className="h-5 px-2 text-[11px] tabular-nums"
        >
          {items.length}
        </Badge>
      </div>

      <dl className="grid gap-2.5 sm:grid-cols-2">
        {items.map((entry, idx) => (
          <div
            key={`${entry.term}-${idx}`}
            className="rounded-xl border border-border/70 bg-muted/20 px-3.5 py-2.5"
          >
            <dt className="text-sm font-semibold text-primary">{entry.term}</dt>
            <dd className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {entry.definition}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ChapterAssessmentsSection({
  links,
  passedAssessmentIds,
}: {
  links: CourseAssessmentLinkItem[];
  passedAssessmentIds?: Set<string>;
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  const a = t.learningCenter.assessments;
  if (!links.length) return null;

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <ClipboardCheck aria-hidden="true" className="size-4" />
        </span>
        <h2 className="text-base font-semibold text-foreground">
          {d.chapterAssessmentsTitle}
        </h2>
      </div>

      <div className="space-y-2.5">
        {links.map((link) => {
          const item = link.assessment;
          const isPassed = Boolean(passedAssessmentIds?.has(item.id));
          return (
            <Card
              key={link.id}
              className={`rounded-xl border-l-[3px] shadow-none ${
                isPassed ? "border-l-success" : "border-l-primary"
              }`}
            >
              <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate text-sm font-semibold text-foreground">
                      {item.title}
                    </h3>
                    {link.requiredForCompletion ? (
                      <Badge
                        variant="info"
                        className="h-5 px-2 text-[10px] font-semibold"
                      >
                        {d.condRequired}
                      </Badge>
                    ) : null}
                    {isPassed ? (
                      <Badge
                        variant="success"
                        className="h-5 px-2 text-[10px] font-semibold"
                      >
                        {d.assessmentPassedBadge}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span>{a.questionsCount(item._count.questions)}</span>
                    {item.timeLimitMinutes ? (
                      <span>· {a.timeLimit(item.timeLimitMinutes)}</span>
                    ) : null}
                    {item.graded ? (
                      <span>· {a.passScore(item.passScore, item.totalPoints)}</span>
                    ) : null}
                  </div>
                </div>

                <Button
                  asChild
                  size="sm"
                  variant={isPassed ? "outline" : "default"}
                  className="shrink-0 rounded-lg font-semibold"
                >
                  <Link href={`/dashboard/assessments/${item.id}`}>
                    <span>{d.takeAssessment}</span>
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

export function ChapterHomeworkSection({
  courseId,
  token,
  assignments,
  initialData,
  onRefresh,
}: {
  courseId: string;
  token: string;
  assignments: CourseHomeworkSummaryItem[];
  initialData: CourseHomeworkResponse | null;
  onRefresh: () => Promise<void>;
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  const { run, pending } = useSafeMutation(onRefresh);
  if (!assignments.length || !token) return null;
  if (!initialData) {
    return (
      <ErrorState
        message={t.courseHomework.loadError}
        onRetry={() => void run().catch(() => undefined)}
        retrying={pending}
      />
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border bg-card p-5 shadow-xs">
      <div className="flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <FilePenLine aria-hidden="true" className="size-4" />
        </span>
        <h2 className="text-base font-semibold text-foreground">
          {d.chapterHomeworkTitle}
        </h2>
        <Badge
          variant="secondary"
          className="h-5 px-2 text-[11px] tabular-nums"
        >
          {assignments.length}
        </Badge>
      </div>

      <div className="space-y-3">
        {assignments.map((hw) => (
          <CourseHomeworkPanel
            key={hw.id}
            courseId={courseId}
            token={token}
            assignmentId={hw.id}
            initialData={initialData}
            collapsible
            defaultExpanded={false}
            onSubmitted={onRefresh}
          />
        ))}
      </div>
    </section>
  );
}
