"use client";

import { useId, useRef, useState } from "react";
import { Eye, EyeOff, Star } from "lucide-react";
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
import { classifyApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  CourseReviewRecord,
  LearnerCourseReviewState,
} from "@/types/course-review";

const MAX_COMMENT_LENGTH = 2000;

const RATING_BADGE_VARIANTS: Record<
  number,
  "destructive" | "warning" | "info" | "success"
> = {
  1: "destructive",
  2: "destructive",
  3: "warning",
  4: "info",
  5: "success",
};

interface CourseReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  reviewState: LearnerCourseReviewState | null;
  onSubmitted: (review: CourseReviewRecord) => void;
  onRefreshState?: () => Promise<void> | void;
}

export function CourseReviewDialog({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  token,
  reviewState,
  onSubmitted,
  onRefreshState,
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
      onRefreshState={onRefreshState}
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
  onRefreshState,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  existing: CourseReviewRecord | null;
  onSubmitted: (review: CourseReviewRecord) => void;
  onRefreshState?: () => Promise<void> | void;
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

    if (comment.trim().length > MAX_COMMENT_LENGTH) {
      setValidationError(r.commentTooLongError);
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
          ...(existing ? {} : { anonymous }),
        },
        token,
      );

      toast.success(existing ? r.updateSuccess : r.saveSuccess);
      onSubmitted(saved);
      onOpenChange(false);
    } catch (error) {
      if (classifyApiError(error).isUncertainOutcome) {
        toast.error(t.common.loading.ambiguousOutcome);
        void onRefreshState?.();
      } else {
        const code = (
          error as { response?: { data?: { code?: string } } } | undefined
        )?.response?.data?.code;
        if (code === "ANONYMITY_IMMUTABLE") {
          toast.error(r.anonymityImmutableError);
          void onRefreshState?.();
        } else {
          toast.error(
            code === "COURSE_NOT_COMPLETED"
              ? r.notCompletedError
              : r.saveError,
          );
        }
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitLock.current) onOpenChange(next);
      }}
    >
      <DialogContent
        onEscapeKeyDown={(event) => {
          if (submitLock.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (submitLock.current) event.preventDefault();
        }}
        closeLabel={t.common.admin.close}
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden border-border/80 p-0 sm:max-w-lg"
      >
        <div className="shrink-0 border-b bg-card px-4 pt-5 pb-4 pr-14 sm:px-6 sm:pt-6 sm:pb-5 sm:pr-14">
          <DialogHeader className="space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Star aria-hidden="true" className="size-4.5" />
              </span>
              <Badge variant="success" dot>
                {r.completedBadge}
              </Badge>
            </div>
            <DialogTitle className="text-xl font-semibold tracking-tight">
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

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <fieldset disabled={submitting} className="space-y-5">
              <fieldset className="space-y-3 rounded-xl border border-border bg-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-sm font-semibold text-foreground">
                    {r.ratingLabel}{" "}
                    <span className="text-destructive" aria-hidden="true">
                      *
                    </span>
                  </legend>
                  {activeStar > 0 ? (
                    <Badge variant={RATING_BADGE_VARIANTS[activeStar]}>
                      <Star
                        aria-hidden="true"
                        className="size-3 fill-current"
                      />
                      {activeStar}/5 · {r.ratingWords[activeStar - 1]}
                    </Badge>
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
                          "flex size-11 items-center justify-center rounded-xl border transition-[color,background-color,border-color,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 motion-safe:active:scale-[0.97]",
                          active
                            ? "border-warning/60 bg-warning-soft text-warning"
                            : "border-border bg-card text-muted-foreground hover:border-warning/40 hover:text-warning",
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
                  className="resize-none rounded-xl border-input bg-card"
                />
              </div>

              <div
                className={cn(
                  "flex min-h-11 items-start justify-between gap-4 rounded-xl border px-4 py-3.5 transition-colors",
                  anonymous
                    ? "border-accent-foreground/45 bg-accent/55"
                    : "border-border bg-muted/40",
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
                          className="size-4 text-foreground"
                        />
                      ) : (
                        <Eye
                          aria-hidden="true"
                          className="size-4 text-muted-foreground"
                        />
                      )}
                      <span>{r.anonymousLabel}</span>
                    </Label>
                    <Badge variant="secondary">
                      {anonymous ? r.anonymousOnBadge : r.anonymousOffBadge}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {r.anonymousHint}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {existing
                      ? r.anonymousLockedHint
                      : r.anonymousImmutableHint}
                  </p>
                </div>
                <Switch
                  id={anonSwitchId}
                  checked={anonymous}
                  disabled={Boolean(existing) || submitting}
                  onCheckedChange={setAnonymous}
                />
              </div>

              {validationError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/50 bg-destructive-soft px-3.5 py-2.5 text-xs font-semibold text-destructive"
                >
                  {validationError}
                </p>
              ) : null}
            </fieldset>
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-6">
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
              className="rounded-xl font-semibold"
            >
              {existing ? r.updateBtn : r.submitBtn}
            </ButtonLoading>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
