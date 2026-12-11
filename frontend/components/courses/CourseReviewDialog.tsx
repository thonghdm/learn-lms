"use client";

import { useId, useRef, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Sparkles, Star } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ButtonLoading } from "@/components/ui/loading";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { submitLearnerCourseReview } from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  CourseReviewRecord,
  LearnerCourseReviewState,
} from "@/types/course-review";

const MAX_COMMENT_LENGTH = 2000;

const RATING_BADGE_STYLES: Record<number, string> = {
  1: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  2: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  3: "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  4: "border-sky-500/35 bg-sky-500/15 text-sky-700 dark:text-sky-300",
  5: "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

interface CourseReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  reviewState: LearnerCourseReviewState | null;
  onSubmitted: (review: CourseReviewRecord) => void;
}

export function CourseReviewDialog({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  token,
  reviewState,
  onSubmitted,
}: CourseReviewDialogProps) {
  if (!open) return null;
  const existing = reviewState?.review ?? null;

  return (
    <CourseReviewDialogBody
      key={`${courseId}:${existing?.id ?? "new"}:${existing?.updatedAt ?? ""}`}
      open={open}
      onOpenChange={onOpenChange}
      courseId={courseId}
      courseTitle={courseTitle}
      token={token}
      existing={existing}
      onSubmitted={onSubmitted}
    />
  );
}

function CourseReviewDialogBody({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  token,
  existing,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  existing: CourseReviewRecord | null;
  onSubmitted: (review: CourseReviewRecord) => void;
}) {
  const { t } = useLocale();
  const r = t.courseReview;
  const anonSwitchId = useId();
  const commentId = useId();

  const [rating, setRating] = useState<number>(existing?.rating ?? 0);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [comment, setComment] = useState<string>(existing?.comment ?? "");
  const [anonymous, setAnonymous] = useState<boolean>(
    existing?.anonymous ?? false,
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const submitLock = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const activeStar = hoverRating || rating;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitLock.current) return;

    if (rating < 1 || rating > 5) {
      setValidationError(r.ratingRequired);
      return;
    }

    setValidationError(null);
    submitLock.current = true;
    setSubmitting(true);

    try {
      const saved = await submitLearnerCourseReview(
        courseId,
        {
          rating,
          comment: comment.trim() || undefined,
          anonymous,
        },
        token,
      );

      toast.success(existing ? r.updateSuccess : r.saveSuccess);
      onSubmitted(saved);
      onOpenChange(false);
    } catch (error) {
      const code = (
        error as { response?: { data?: { code?: string } } } | undefined
      )?.response?.data?.code;
      toast.error(
        code === "COURSE_NOT_COMPLETED" ? r.notCompletedError : r.saveError,
      );
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitLock.current) onOpenChange(next); }}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="max-h-[90vh] overflow-y-auto border-border/80 p-0 sm:max-w-lg"
      >
        <div className="border-b bg-gradient-to-br from-amber-500/12 via-warning-soft/45 to-card px-6 pt-6 pb-5">
          <DialogHeader className="space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 ring-1 ring-amber-500/25 dark:text-amber-300">
                <Sparkles aria-hidden="true" className="size-4.5" />
              </span>
              <Badge
                variant="outline"
                className="gap-1 border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
              >
                <CheckCircle2 aria-hidden="true" className="size-3" />
                {r.completedBadge}
              </Badge>
            </div>
            <DialogTitle className="text-xl font-bold tracking-tight">
              {existing ? r.dialogEditTitle : r.dialogTitle}
            </DialogTitle>
            <DialogDescription className="space-y-1">
              <span className="block font-semibold text-foreground">
                {courseTitle}
              </span>
              <span className="block text-xs leading-relaxed text-muted-foreground">
                {r.dialogSubtitle}
              </span>
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 px-6 py-5">
          <fieldset disabled={submitting} className="contents">
          {/* Star Rating */}
          <fieldset className="space-y-3 rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-semibold text-foreground">
                {r.ratingLabel}{" "}
                <span className="text-destructive" aria-hidden="true">
                  *
                </span>
              </legend>
              {activeStar > 0 ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
                    RATING_BADGE_STYLES[activeStar],
                  )}
                >
                  <Star aria-hidden="true" className="size-3 fill-current" />
                  {activeStar}/5 · {r.ratingWords[activeStar - 1]}
                </span>
              ) : null}
            </div>

            <div
              role="radiogroup"
              aria-label={r.ratingLabel}
              className="flex items-center justify-center gap-2 py-1"
              onMouseLeave={() => setHoverRating(0)}
            >
              {[1, 2, 3, 4, 5].map((star) => {
                const active = activeStar >= star;
                return (
                  <button
                    key={star}
                    type="button"
                    role="radio"
                    aria-checked={rating === star}
                    aria-label={r.starLabel(star)}
                    onMouseEnter={() => setHoverRating(star)}
                    onClick={() => {
                      setRating(star);
                      if (validationError === r.ratingRequired) {
                        setValidationError(null);
                      }
                    }}
                    className={cn(
                      "flex size-11 items-center justify-center rounded-xl border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "scale-105 border-amber-400/50 bg-amber-500/15 text-amber-500 shadow-xs dark:text-amber-300"
                        : "border-border/70 bg-card text-muted-foreground/45 hover:border-amber-400/35 hover:text-amber-500/80",
                    )}
                  >
                    <Star
                      aria-hidden="true"
                      className="size-6"
                      fill={active ? "currentColor" : "none"}
                    />
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Optional Comment */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={commentId} className="text-sm font-semibold">
                {r.commentLabel}
              </Label>
              <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
                {r.charCount(comment.length, MAX_COMMENT_LENGTH)}
              </span>
            </div>
            <Textarea
              id={commentId}
              rows={3}
              maxLength={MAX_COMMENT_LENGTH}
              placeholder={r.commentPlaceholder}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              className="resize-none rounded-xl border-border/80 bg-background/80 focus-visible:ring-amber-500/35"
            />
          </div>

          {/* Anonymous Toggle */}
          <div
            className={cn(
              "flex items-start justify-between gap-4 rounded-2xl border px-4 py-3.5 transition-colors",
              anonymous
                ? "border-violet-500/35 bg-violet-500/[0.06]"
                : "border-border/80 bg-muted/25",
            )}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor={anonSwitchId}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-foreground"
                >
                  {anonymous ? (
                    <EyeOff
                      aria-hidden="true"
                      className="size-4 text-violet-600 dark:text-violet-300"
                    />
                  ) : (
                    <Eye
                      aria-hidden="true"
                      className="size-4 text-sky-600 dark:text-sky-300"
                    />
                  )}
                  <span>{r.anonymousLabel}</span>
                </Label>
                <Badge
                  variant="outline"
                  className={cn(
                    "px-2 py-0 text-[10px] font-semibold",
                    anonymous
                      ? "border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                      : "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
                  )}
                >
                  {anonymous ? r.anonymousOnBadge : r.anonymousOffBadge}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {r.anonymousHint}
              </p>
            </div>
            <Switch
              id={anonSwitchId}
              checked={anonymous}
              onCheckedChange={setAnonymous}
            />
          </div>

          {validationError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {validationError}
            </p>
          ) : null}

          </fieldset>
          <DialogFooter className="gap-2 border-t pt-4 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              {r.laterBtn}
            </Button>
            <ButtonLoading
              type="submit"
              loading={submitting}
              loadingText={r.submittingBtn}
              className="rounded-xl bg-amber-500 font-semibold text-white shadow-xs hover:bg-amber-600 dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-slate-950"
            >
              {existing
                  ? r.updateBtn
                  : r.submitBtn}
            </ButtonLoading>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
