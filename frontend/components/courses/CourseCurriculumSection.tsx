"use client";

import Link from "next/link";
import { ListVideo, Lock, PlayCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocale } from "@/lib/i18n/use-locale";

export interface CourseDetailLesson {
  id: string;
  title: string;
  order: number;
  videoUrl?: string | null;
  hasVideo?: boolean;
  locked?: boolean;
  content?: string | null;
  minReadMinutes?: number;
}

export function CourseCurriculumSection({
  courseId,
  description,
  lessons,
  totalMinutes,
  minutesPerLesson,
  isEnrolled,
}: {
  courseId: string;
  description: string;
  lessons: CourseDetailLesson[];
  totalMinutes: number;
  minutesPerLesson: number;
  isEnrolled: boolean;
}) {
  const { t } = useLocale();
  const cd = t.courseDetail;

  return (
    <Tabs defaultValue="overview" className="w-full">
      <TabsList className="min-h-11 h-auto w-full items-stretch rounded-xl border border-border p-1 sm:w-fit">
        <TabsTrigger
          value="overview"
          className="min-w-0 rounded-lg px-2 text-sm font-medium sm:px-5"
        >
          {cd.tabOverview}
        </TabsTrigger>
        <TabsTrigger
          value="curriculum"
          className="min-w-0 gap-1.5 rounded-lg px-2 text-sm font-medium sm:gap-2 sm:px-5"
        >
          <span>{cd.tabCurriculum}</span>
          <Badge
            variant="secondary"
            className="h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums"
          >
            {lessons.length}
          </Badge>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="mt-5 space-y-5">
        <section className="rounded-xl border bg-card p-5 sm:p-6">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {cd.aboutTitle}
          </h2>
          <SafeRichText
            html={description}
            fallback={cd.noDescription}
            className="mt-3 text-sm leading-relaxed text-muted-foreground"
          />
        </section>
      </TabsContent>

      <TabsContent value="curriculum" className="mt-5">
        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-5 py-4">
            <h2 className="text-base font-semibold text-foreground">
              {cd.courseContentTitle}
            </h2>
            <p className="text-xs font-medium text-muted-foreground">
              {cd.courseContentSummary(lessons.length, totalMinutes)}
            </p>
          </div>

          {lessons.length > 0 ? (
            <ol className="divide-y">
              {lessons.map((lesson, index) => {
                const chapterLocked = isEnrolled && lesson.locked === true;
                const body = (
                  <>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {lesson.title}
                        </span>
                        {chapterLocked ? (
                          <Badge
                            variant="outline"
                            className="h-5 shrink-0 px-1.5 text-[11px]"
                          >
                            {cd.chapterLockedBadge}
                          </Badge>
                        ) : null}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                        {lesson.hasVideo || lesson.videoUrl ? (
                          <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                            <PlayCircle
                              aria-hidden="true"
                              className="size-3"
                            />
                            {cd.videoLabel}
                          </span>
                        ) : null}
                        <span>
                          {cd.minutesShort(
                            lesson.minReadMinutes && lesson.minReadMinutes > 0
                              ? lesson.minReadMinutes
                              : minutesPerLesson,
                          )}
                        </span>
                        {chapterLocked ? (
                          <span>· {cd.chapterLockedNotice}</span>
                        ) : null}
                      </span>
                    </span>
                    {isEnrolled ? (
                      chapterLocked ? (
                        <>
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                            <Lock aria-hidden="true" className="size-4" />
                          </span>
                          <span className="sr-only">
                            {cd.chapterLockedBadge}
                          </span>
                        </>
                      ) : (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/80 text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                          <PlayCircle aria-hidden="true" className="size-4" />
                        </span>
                      )
                    ) : (
                      <>
                        <Lock
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        <span className="sr-only">{cd.lockedSrOnly}</span>
                      </>
                    )}
                  </>
                );
                return (
                  <li key={lesson.id}>
                    {isEnrolled ? (
                      <Link
                        href={`/courses/${courseId}/lessons/${lesson.id}`}
                        className="interactive-row group flex items-center gap-3.5 px-5 py-3.5 focus-visible:-outline-offset-2"
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3.5 px-5 py-3.5">
                        {body}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="p-6">
              <EmptyState
                size="sm"
                icon={ListVideo}
                title={cd.noLessonsTitle}
                description={cd.noLessonsDescription}
              />
            </div>
          )}
        </div>
      </TabsContent>
    </Tabs>
  );
}
