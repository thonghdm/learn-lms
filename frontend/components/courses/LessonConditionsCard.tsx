"use client";

import {
  Award,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  FilePenLine,
  Info,
  Layers,
  Timer,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export type LessonRuleKind = "none" | "read" | "video" | "videoPending";

export interface LessonRuleState {
  kind: LessonRuleKind;
  requiredSeconds: number;
  watchedSeconds: number;
  percent: number;
  minutes: number;
}

interface CountState {
  current: number;
  total: number;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(mins)}:${pad(secs)}`
    : `${pad(mins)}:${pad(secs)}`;
}

export function isLessonRuleMet(rule: LessonRuleState): boolean {
  if (rule.kind === "none") return true;
  if (rule.kind === "videoPending") return false;
  return rule.watchedSeconds >= rule.requiredSeconds;
}

function Row({
  icon: Icon,
  label,
  hint,
  met,
  value,
  progress,
  tag,
  tagVariant = "outline",
}: {
  icon: LucideIcon;
  label: string;
  hint?: string;
  met: boolean;
  value?: string;
  progress?: number;
  tag?: string;
  tagVariant?: "info" | "outline";
}) {
  const { t } = useLocale();
  const d = t.learningUi;
  return (
    <li
      className={cn(
        "rounded-xl border p-3 transition-colors",
        met ? "border-success/30 bg-success-soft/30" : "border-border bg-card",
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0">
          {met ? (
            <CheckCircle2
              aria-hidden="true"
              className="size-[18px] text-success"
            />
          ) : (
            <Circle
              aria-hidden="true"
              className="size-[18px] text-muted-foreground"
            />
          )}
          <span className="sr-only">{met ? d.condMet : d.condPending}</span>
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Icon
              aria-hidden="true"
              className="size-3.5 shrink-0 text-primary"
            />
            <p className="text-[13px] font-semibold leading-snug text-foreground">
              {label}
            </p>
            {tag ? (
              <Badge
                variant={tagVariant}
                className="h-4 px-1.5 text-[10px] font-semibold"
              >
                {tag}
              </Badge>
            ) : null}
          </div>
          {typeof progress === "number" ? (
            <div className="flex items-center gap-2">
              <Progress
                value={progress}
                aria-label={label}
                className="h-1.5 flex-1"
              />
              {value ? (
                <span className="shrink-0 text-[11px] font-semibold tabular-nums text-foreground">
                  {value}
                </span>
              ) : null}
            </div>
          ) : value ? (
            <p className="text-[11px] font-semibold tabular-nums text-foreground">
              {value}
            </p>
          ) : null}
          {hint ? (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function LessonConditionsCard({
  rule,
  lessonCompleted,
  requireScrollEnd = false,
  scrolledToEnd = true,
  certificationEnabled = true,
  lessons,
  requiredHomework,
  chapterHomework,
  chapterRequiredAssessments,
  chapterAssessments,
  courseRequiredAssessments,
}: {
  rule: LessonRuleState;
  lessonCompleted: boolean;
  requireScrollEnd?: boolean;
  scrolledToEnd?: boolean;
  certificationEnabled?: boolean;
  lessons: CountState;
  requiredHomework: CountState | null;
  chapterHomework: CountState | null;
  chapterRequiredAssessments?: CountState | null;
  chapterAssessments: CountState | null;
  courseRequiredAssessments?: CountState | null;
}) {
  const { t } = useLocale();
  const d = t.learningUi;

  const ruleMet = lessonCompleted || isLessonRuleMet(rule);
  const rulePercent =
    rule.requiredSeconds > 0
      ? Math.min(
          100,
          Math.round((rule.watchedSeconds / rule.requiredSeconds) * 100),
        )
      : 100;

  const certificateReady =
    lessons.current >= lessons.total &&
    lessons.total > 0 &&
    (!requiredHomework || requiredHomework.current >= requiredHomework.total) &&
    (!courseRequiredAssessments ||
      courseRequiredAssessments.current >= courseRequiredAssessments.total);

  return (
    <section
      aria-labelledby="conditions-heading"
      className="overflow-hidden rounded-2xl border bg-card shadow-xs"
    >
      <div className="flex items-center gap-2 border-b bg-muted/30 px-4 py-3">
        <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
          <ClipboardCheck aria-hidden="true" className="size-4" />
        </span>
        <h2
          id="conditions-heading"
          className="text-sm font-bold text-foreground"
        >
          {d.conditionsTitle}
        </h2>
      </div>

      <div className="space-y-4 p-4">
        {/* Clear learner note explaining mandatory requirements */}
        <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-accent/45 px-3.5 py-2.5 text-xs leading-relaxed text-foreground/90">
          <Info
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-primary"
          />
          <p>{d.conditionsNote}</p>
        </div>

        {/* Group 1: Lesson completion rule (enforced by the server) */}
        <div className="space-y-2">
          <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {d.lessonConditionsTitle}
          </p>
          <ul className="space-y-2">
            {rule.kind === "none" ? (
              <Row icon={Timer} label={d.condNone} met />
            ) : rule.kind === "videoPending" ? (
              <Row
                icon={Timer}
                label={d.condVideoWatch(rule.percent)}
                hint={d.condVideoPending}
                tag={d.condRequired}
                tagVariant="info"
                met={lessonCompleted}
              />
            ) : (
              <Row
                icon={Timer}
                label={
                  rule.kind === "video"
                    ? d.condVideoWatch(rule.percent)
                    : d.condReadTime(rule.minutes)
                }
                hint={
                  rule.kind === "video"
                    ? `${d.condVideoHint} ${d.autoCompleteVideoHint}`
                    : d.condReadHint
                }
                tag={d.condRequired}
                tagVariant="info"
                met={ruleMet}
                progress={lessonCompleted ? 100 : rulePercent}
                value={`${formatClock(
                  lessonCompleted
                    ? Math.max(rule.watchedSeconds, rule.requiredSeconds)
                    : rule.watchedSeconds,
                )} / ${formatClock(rule.requiredSeconds)}`}
              />
            )}
            {requireScrollEnd ? (
              <Row
                icon={Layers}
                label={d.condScrollEnd}
                hint={d.condScrollHint}
                tag={d.condRequired}
                tagVariant="info"
                met={lessonCompleted || scrolledToEnd}
              />
            ) : null}
            {chapterHomework && chapterHomework.total > 0 ? (
              <Row
                icon={FilePenLine}
                label={d.condChapterHomework(
                  chapterHomework.current,
                  chapterHomework.total,
                )}
                tag={d.condRequired}
                tagVariant="info"
                met={chapterHomework.current >= chapterHomework.total}
              />
            ) : null}
            {chapterRequiredAssessments &&
            chapterRequiredAssessments.total > 0 ? (
              <Row
                icon={ClipboardCheck}
                label={d.condChapterRequiredAssessments(
                  chapterRequiredAssessments.current,
                  chapterRequiredAssessments.total,
                )}
                tag={d.condRequired}
                tagVariant="info"
                met={
                  chapterRequiredAssessments.current >=
                  chapterRequiredAssessments.total
                }
              />
            ) : null}
            {chapterAssessments && chapterAssessments.total > 0 ? (
              <Row
                icon={ClipboardCheck}
                label={d.condChapterAssessments(
                  chapterAssessments.current,
                  chapterAssessments.total,
                )}
                tag={d.condRecommended}
                met={chapterAssessments.current >= chapterAssessments.total}
              />
            ) : null}
          </ul>
        </div>

        {/* Group 2: Course certificate requirements (only when enabled on course) */}
        {certificationEnabled ? (
          <div className="space-y-2">
            <p className="px-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {d.courseConditionsTitle}
            </p>
            <ul className="space-y-2">
              <Row
                icon={Layers}
                label={d.condLessonsDone(lessons.current, lessons.total)}
                tag={d.condRequired}
                tagVariant="info"
                met={lessons.total > 0 && lessons.current >= lessons.total}
                progress={
                  lessons.total > 0
                    ? Math.round((lessons.current / lessons.total) * 100)
                    : 0
                }
                value={`${lessons.current}/${lessons.total}`}
              />
              {requiredHomework && requiredHomework.total > 0 ? (
                <Row
                  icon={FilePenLine}
                  label={d.condRequiredHomework(
                    requiredHomework.current,
                    requiredHomework.total,
                  )}
                  tag={d.condRequired}
                  tagVariant="info"
                  met={requiredHomework.current >= requiredHomework.total}
                  progress={Math.round(
                    (requiredHomework.current / requiredHomework.total) * 100,
                  )}
                  value={`${requiredHomework.current}/${requiredHomework.total}`}
                />
              ) : null}
              {courseRequiredAssessments &&
              courseRequiredAssessments.total > 0 ? (
                <Row
                  icon={ClipboardCheck}
                  label={d.condCourseRequiredAssessments(
                    courseRequiredAssessments.current,
                    courseRequiredAssessments.total,
                  )}
                  tag={d.condRequired}
                  tagVariant="info"
                  met={
                    courseRequiredAssessments.current >=
                    courseRequiredAssessments.total
                  }
                  progress={Math.round(
                    (courseRequiredAssessments.current /
                      courseRequiredAssessments.total) *
                      100,
                  )}
                  value={`${courseRequiredAssessments.current}/${courseRequiredAssessments.total}`}
                />
              ) : null}
            </ul>
            <p
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-[11px] font-medium",
                certificateReady
                  ? "bg-success-soft text-success"
                  : "bg-muted/60 text-muted-foreground",
              )}
            >
              <Award aria-hidden="true" className="size-3.5 shrink-0" />
              {certificateReady ? d.certificateReady : d.certificateLocked}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
