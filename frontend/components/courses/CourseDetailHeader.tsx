"use client";

import { BookOpen, Clock, User, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CourseCover } from "@/components/courses/course-cover";
import { useLocale } from "@/lib/i18n/use-locale";

export function CourseDetailHeader({
  title,
  imageUrl,
  authorUsername,
  enrollmentCount,
  lessonsCount,
  totalMinutes,
  isEnrolled,
}: {
  title: string;
  imageUrl?: string | null;
  authorUsername: string;
  enrollmentCount: number;
  lessonsCount: number;
  totalMinutes: number;
  isEnrolled: boolean;
}) {
  const { t } = useLocale();
  const cd = t.courseDetail;

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="relative">
        <CourseCover
          src={imageUrl}
          title={title}
          className="aspect-[16/7] w-full rounded-none border-0"
        />
        {isEnrolled ? (
          <div className="absolute top-3.5 left-3.5">
            <Badge
              variant="success"
              dot
              className="bg-card px-3 py-1 text-xs font-semibold"
            >
              {cd.enrolledBadge}
            </Badge>
          </div>
        ) : null}
      </div>

      <div className="space-y-3 p-4 sm:space-y-4 sm:p-6">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          {title}
        </h1>

        <div className="grid grid-cols-2 gap-2 text-xs sm:flex sm:flex-wrap sm:items-center">
          <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
            <User
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="text-muted-foreground">{cd.byInstructor}: </span>
              {authorUsername}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
            <Users
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span>{cd.learnersCount(enrollmentCount)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
            <BookOpen
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span>{cd.lessonsCount(lessonsCount)}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
            <Clock
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            <span>{cd.estimatedMinutes(totalMinutes)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
