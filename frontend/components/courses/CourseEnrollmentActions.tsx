"use client";

import Link from "next/link";
import { Lock, PlayCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { ButtonLoading } from "@/components/ui/loading";
import { Skeleton } from "@/components/ui/skeleton";
import { getLocalizedApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";

export type CourseActionState =
  | "LOADING"
  | "ERROR"
  | "ENROLLED"
  | "ASSIGNED_ONLY"
  | "PENDING"
  | "REJECTED"
  | "SIGN_IN"
  | "APPROVAL_REQUIRED"
  | "ENROLL_NOW";

export function resolveCourseActionState({
  checking,
  hasError,
  isEnrolled,
  enrollmentMode,
  requestStatus,
  isAuthenticated,
}: {
  checking: boolean;
  hasError: boolean;
  isEnrolled: boolean;
  enrollmentMode?: "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
  requestStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  isAuthenticated: boolean;
}): CourseActionState {
  if (checking) return "LOADING";
  if (hasError) return "ERROR";
  if (isEnrolled) return "ENROLLED";
  if (enrollmentMode === "ASSIGNED_ONLY") return "ASSIGNED_ONLY";
  if (requestStatus === "PENDING") return "PENDING";
  if (!isAuthenticated) return "SIGN_IN";
  if (requestStatus === "REJECTED" && enrollmentMode === "APPROVAL_REQUIRED") {
    return "REJECTED";
  }
  if (enrollmentMode === "APPROVAL_REQUIRED") return "APPROVAL_REQUIRED";
  return "ENROLL_NOW";
}

export function CourseEnrollmentActions({
  variant,
  courseId,
  checking,
  error,
  onRetry,
  isEnrolled,
  continueLessonId,
  enrollmentMode,
  requestStatus,
  isAuthenticated,
  isEnrolling,
  onEnroll,
}: {
  variant: "card" | "sticky";
  courseId: string;
  checking: boolean;
  error: unknown;
  onRetry: () => void;
  isEnrolled: boolean;
  continueLessonId?: string;
  enrollmentMode?: "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
  requestStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  isAuthenticated: boolean;
  isEnrolling: boolean;
  onEnroll: () => void;
}) {
  const { t } = useLocale();
  const c = t.learningCenter.catalog;
  const cd = t.courseDetail;

  const state = resolveCourseActionState({
    checking,
    hasError: Boolean(error),
    isEnrolled,
    enrollmentMode,
    requestStatus,
    isAuthenticated,
  });

  if (state === "LOADING") {
    return <Skeleton className="h-11 w-full rounded-xl" />;
  }

  if (state === "ERROR") {
    const msg = getLocalizedApiError(error, t);
    if (variant === "sticky") {
      return (
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 truncate text-xs font-medium text-destructive">
            {msg}
          </p>
          <Button type="button" variant="outline" onClick={onRetry}>
            {t.learningCenter.common.retry}
          </Button>
        </div>
      );
    }
    return <ErrorState message={msg} onRetry={onRetry} />;
  }

  if (state === "ENROLLED") {
    if (continueLessonId) {
      return (
        <Button
          size="lg"
          className="h-11 w-full rounded-xl font-semibold"
          asChild
        >
          <Link href={`/courses/${courseId}/lessons/${continueLessonId}`}>
            <PlayCircle aria-hidden="true" className="size-4" />
            {cd.continueLearning}
          </Link>
        </Button>
      );
    }
    return (
      <p className="text-center text-sm text-muted-foreground">
        {cd.lessonsSoonHint}
      </p>
    );
  }

  if (state === "ASSIGNED_ONLY") {
    if (variant === "sticky") {
      return (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {c.assignedOnlyNotice}
          </span>
          <Button
            size="lg"
            variant="outline"
            className="h-11 shrink-0 rounded-xl"
            disabled
          >
            <Lock aria-hidden="true" className="size-4" />
            {c.assignedOnlyBadge}
          </Button>
        </div>
      );
    }
    return (
      <div className="space-y-2 text-center">
        <Button
          size="lg"
          variant="outline"
          className="h-11 w-full rounded-xl"
          disabled
        >
          <Lock aria-hidden="true" className="size-4" />
          {c.assignedOnlyBadge}
        </Button>
        <p className="text-xs text-muted-foreground">{c.assignedOnlyNotice}</p>
      </div>
    );
  }

  if (state === "PENDING") {
    return (
      <Button
        size="lg"
        variant="outline"
        className="h-11 w-full rounded-xl"
        disabled
      >
        {c.pendingApprovalBadge}
      </Button>
    );
  }

  if (state === "REJECTED") {
    if (variant === "sticky") {
      return (
        <div className="flex items-center justify-between gap-2.5">
          <Badge variant="destructive" dot className="shrink-0">
            {c.rejectedBadge}
          </Badge>
          <ButtonLoading
            size="lg"
            className="h-11 min-w-0 flex-1 rounded-xl font-semibold"
            onClick={onEnroll}
            loading={isEnrolling}
            loadingText={c.enrolling}
          >
            {c.requestEnroll}
          </ButtonLoading>
        </div>
      );
    }
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive-soft px-3 py-2">
          <Badge variant="destructive" dot>
            {c.rejectedBadge}
          </Badge>
          <span className="text-xs font-medium text-destructive">
            {cd.rejectedTitle}
          </span>
        </div>
        <ButtonLoading
          size="lg"
          className="h-11 w-full rounded-xl font-semibold"
          onClick={onEnroll}
          loading={isEnrolling}
          loadingText={c.enrolling}
        >
          {c.requestEnroll}
        </ButtonLoading>
      </div>
    );
  }

  const label =
    state === "SIGN_IN"
      ? c.signInToEnroll
      : state === "APPROVAL_REQUIRED"
        ? c.requestEnroll
        : cd.enrollNow;

  return (
    <ButtonLoading
      size="lg"
      className="h-11 w-full rounded-xl font-semibold"
      onClick={onEnroll}
      loading={isEnrolling}
      loadingText={c.enrolling}
    >
      {label}
    </ButtonLoading>
  );
}
