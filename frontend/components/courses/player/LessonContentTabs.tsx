import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  FilePenLine,
  Lock,
  VideoOff,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { LessonMedia } from "@/components/learning/LessonMedia";
import { ContentWatermarkOverlay } from "@/components/learning/ContentWatermarkOverlay";
import {
  ChapterAssessmentsSection,
  ChapterHomeworkSection,
  LessonAttachmentsSection,
  LessonGlossarySection,
  PrimaryAssetViewer,
} from "@/components/courses/LessonLearningSections";
import { LessonConditionsCard } from "@/components/courses/LessonConditionsCard";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonContentTabs({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "token"
    | "t"
    | "d"
    | "identity"
    | "currentLesson"
    | "homework"
    | "passedAssessmentIds"
    | "setVideoDuration"
    | "setVideoPlaying"
    | "setAudioPlaying"
    | "scrolledToEnd"
    | "setActiveTab"
    | "contentEndRef"
    | "primaryMedia"
    | "hasPrimaryAudioAsset"
    | "effectiveVideoUrl"
    | "refreshHomework"
    | "completedLessons"
    | "totalLessons"
    | "hasNonVideoPrimaryAsset"
    | "hasRichContent"
    | "attachments"
    | "glossaryItems"
    | "chapterAssessments"
    | "unmetPreCourseAssessments"
    | "chapterHomework"
    | "workCount"
    | "isBlockedByPreviousChapter"
    | "blockingLesson"
    | "blockingLessonQuizzes"
    | "blockingLessonHomework"
    | "blockingReturnedHomework"
    | "currentChapterReturnedHomework"
    | "rule"
    | "requireScrollEnd"
    | "certificationEnabled"
    | "requiredHomeworkState"
    | "chapterHomeworkState"
    | "chapterRequiredAssessmentState"
    | "chapterAssessmentState"
    | "courseRequiredAssessmentState"
    | "tabs"
    | "effectiveTab"
  >;
}) {
  const {
    courseId,
    token,
    t,
    d,
    identity,
    currentLesson,
    homework,
    passedAssessmentIds,
    setVideoDuration,
    setVideoPlaying,
    setAudioPlaying,
    scrolledToEnd,
    setActiveTab,
    contentEndRef,
    primaryMedia,
    hasPrimaryAudioAsset,
    effectiveVideoUrl,
    refreshHomework,
    completedLessons,
    totalLessons,
    hasNonVideoPrimaryAsset,
    hasRichContent,
    attachments,
    glossaryItems,
    chapterAssessments,
    unmetPreCourseAssessments,
    chapterHomework,
    workCount,
    isBlockedByPreviousChapter,
    blockingLesson,
    blockingLessonQuizzes,
    blockingLessonHomework,
    blockingReturnedHomework,
    currentChapterReturnedHomework,
    rule,
    requireScrollEnd,
    certificationEnabled,
    requiredHomeworkState,
    chapterHomeworkState,
    chapterRequiredAssessmentState,
    chapterAssessmentState,
    courseRequiredAssessmentState,
    tabs,
    effectiveTab,
  } = player;
  return (
    <>
      {unmetPreCourseAssessments.length > 0 ? (
        <section className="space-y-4 rounded-2xl border border-warning/35 bg-card p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
              <Lock aria-hidden="true" className="size-5" />
            </span>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground">
                {d.preCourseLockedTitle}
              </h2>
              <p className="text-sm text-muted-foreground">
                {d.preCourseLockedHint}
              </p>
            </div>
          </div>
          <div className="space-y-2.5">
            {unmetPreCourseAssessments.map((link) => (
              <div
                key={link.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-4"
              >
                <div className="min-w-0 space-y-0.5">
                  <Badge variant="info" className="mb-1 h-5 px-2 text-[10px]">
                    {d.condRequired}
                  </Badge>
                  <p className="font-semibold text-foreground">
                    {link.assessment.title}
                  </p>
                </div>
                <Button asChild size="sm" className="rounded-lg font-semibold">
                  <Link href={`/dashboard/assessments/${link.assessmentId}`}>
                    {d.takeAssessment}
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : isBlockedByPreviousChapter && blockingLesson ? (
        <section className="space-y-4 rounded-2xl border border-warning/35 bg-card p-6 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
              <Lock aria-hidden="true" className="size-5" />
            </span>
            <div className="space-y-1.5">
              <h2 className="text-lg font-bold text-foreground">
                {d.chapterLockedTitle}
              </h2>
              {blockingReturnedHomework.length > 0 ? (
                <p className="text-sm text-muted-foreground">
                  {d.chapterLockedReturnedHomeworkHint(
                    blockingLesson.title,
                    blockingReturnedHomework.map((hw) => hw.title).join(", "),
                  )}
                </p>
              ) : blockingLessonHomework.length > 0 &&
                blockingLessonQuizzes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {d.chapterLockedMissingHomeworkHint(
                    blockingLesson.title,
                    blockingLessonHomework.map((hw) => hw.title).join(", "),
                  )}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {d.chapterLockedHint(blockingLesson.title)}
                </p>
              )}
            </div>
          </div>
          {blockingReturnedHomework.some((hw) =>
            hw.submission?.attempts?.[0]?.reviewNote?.trim(),
          ) ? (
            <div className="space-y-1.5 rounded-xl border border-warning/30 bg-warning-soft/30 px-4 py-3 text-xs">
              <p className="font-semibold text-foreground">
                {d.reviewerFeedbackLabel}
              </p>
              {blockingReturnedHomework.map((hw) => {
                const note = hw.submission?.attempts?.[0]?.reviewNote?.trim();
                if (!note) return null;
                return (
                  <p key={hw.id} className="text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {hw.title}:
                    </span>{" "}
                    {note}
                  </p>
                );
              })}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild size="sm" variant="outline" className="rounded-lg">
              <Link href={`/courses/${courseId}/lessons/${blockingLesson.id}`}>
                <ChevronLeft aria-hidden="true" className="size-4" />
                {blockingReturnedHomework.length > 0
                  ? d.goToBlockingChapterHomework
                  : blockingLesson.title}
              </Link>
            </Button>
            {blockingLessonQuizzes.map((link) => (
              <Button
                key={link.id}
                asChild
                size="sm"
                className="rounded-lg font-semibold"
              >
                <Link href={`/dashboard/assessments/${link.assessmentId}`}>
                  {d.takeAssessment}: {link.assessment.title}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              </Button>
            ))}
          </div>
        </section>
      ) : (
        <>
          {currentChapterReturnedHomework.length > 0 ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning-soft/35 px-4 py-3.5"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <Lock
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-warning"
                />
                <div className="min-w-0 space-y-0.5 text-xs">
                  <p className="font-semibold text-foreground">
                    {d.returnedHomeworkRelockBannerTitle}
                  </p>
                  <p className="text-muted-foreground">
                    {d.returnedHomeworkRelockBannerHint(
                      currentChapterReturnedHomework
                        .map((hw) => hw.title)
                        .join(", "),
                    )}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setActiveTab("work")}
                className="shrink-0 rounded-lg bg-card"
              >
                {d.resubmitHomeworkAction}
              </Button>
            </div>
          ) : null}

          {effectiveVideoUrl ? (
            <LessonMedia
              key={currentLesson.id}
              url={effectiveVideoUrl}
              title={currentLesson.title}
              identity={identity.data}
              onPlayingChange={setVideoPlaying}
              onDuration={setVideoDuration}
            />
          ) : hasNonVideoPrimaryAsset && primaryMedia ? (
            <PrimaryAssetViewer
              asset={primaryMedia}
              title={currentLesson.title}
              identity={identity.data}
              onPlayingChange={
                hasPrimaryAudioAsset ? setAudioPlaying : undefined
              }
            />
          ) : null}

          <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
            <div
              role="tablist"
              aria-label={currentLesson.title}
              className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b bg-muted/25 px-3 pt-2.5"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = effectiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 pb-2.5 pt-1 text-sm font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-primary font-semibold text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                    <span>{tab.label}</span>
                    {typeof tab.count === "number" ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                          active
                            ? "bg-primary/15 text-primary"
                            : tab.highlight
                              ? "bg-warning-soft text-warning"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {tab.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="p-5 sm:p-6">
              {effectiveTab === "content" ? (
                <div className="relative space-y-5 overflow-hidden">
                  <ContentWatermarkOverlay identity={identity.data} />

                  {currentLesson.description ? (
                    <p className="rounded-xl border border-primary/15 bg-accent/35 px-4 py-3 text-sm leading-relaxed text-foreground/90">
                      {currentLesson.description}
                    </p>
                  ) : null}

                  {hasRichContent ? (
                    <>
                      <SafeRichText
                        html={currentLesson.content}
                        className="prose-sm sm:prose-base max-w-none leading-7 text-foreground/90"
                      />
                      <div
                        ref={contentEndRef}
                        aria-hidden="true"
                        className="h-1 w-full"
                      />
                    </>
                  ) : !effectiveVideoUrl && !hasNonVideoPrimaryAsset ? (
                    <EmptyState
                      icon={VideoOff}
                      title={d.noVideo}
                      description={d.emptyLessonHint}
                      className="border-0 bg-transparent py-8"
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {d.noVideoHint}
                    </p>
                  )}

                  {workCount > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-accent/40 px-4 py-3">
                      <div className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                        <FilePenLine
                          aria-hidden="true"
                          className="size-4 text-primary"
                        />
                        <span>
                          {d.tabWork} ({workCount})
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        onClick={() => setActiveTab("work")}
                        className="h-8 rounded-lg text-xs font-semibold"
                      >
                        <span>{t.learningCenter.focus.open}</span>
                        <ChevronRight aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : effectiveTab === "attachments" ? (
                <LessonAttachmentsSection attachments={attachments} />
              ) : effectiveTab === "glossary" ? (
                <LessonGlossarySection items={glossaryItems} />
              ) : effectiveTab === "work" ? (
                <div className="space-y-5">
                  <ChapterAssessmentsSection
                    links={chapterAssessments}
                    passedAssessmentIds={passedAssessmentIds}
                  />
                  <ChapterHomeworkSection
                    courseId={courseId}
                    token={token ?? ""}
                    assignments={chapterHomework}
                    initialData={homework}
                    onRefresh={refreshHomework}
                  />
                </div>
              ) : (
                <LessonConditionsCard
                  rule={rule}
                  lessonCompleted={currentLesson.completed}
                  requireScrollEnd={requireScrollEnd}
                  scrolledToEnd={scrolledToEnd}
                  certificationEnabled={certificationEnabled}
                  lessons={{ current: completedLessons, total: totalLessons }}
                  requiredHomework={requiredHomeworkState}
                  chapterHomework={chapterHomeworkState}
                  chapterRequiredAssessments={chapterRequiredAssessmentState}
                  chapterAssessments={chapterAssessmentState}
                  courseRequiredAssessments={courseRequiredAssessmentState}
                />
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
