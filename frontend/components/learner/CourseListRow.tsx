import Link from "next/link";
import { Award, ChevronRight } from "lucide-react";
import { CourseCover } from "@/components/courses/course-cover";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LearnerDashboard } from "@/types/learner-dashboard";

type Course = LearnerDashboard["courseHistory"][number];

export function CourseListRow({
  course,
  compact = false,
}: {
  course: Omit<Course, "hasCertificate"> & { mandatory?: boolean; hasCertificate?: boolean };
  compact?: boolean;
}) {
  const { t } = useLocale();
  const { common, courseHistory: copy } = t.learningCenter;
  const completed = course.status === "COMPLETED";
  const href =
    course.nextLessonId && !completed
      ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
      : `/courses/${course.courseId}`;
  const action = completed
    ? copy.review
    : course.progress > 0
      ? copy.continue
      : copy.start;
  const status = completed
    ? common.statusCompleted
    : course.status === "IN_PROGRESS"
      ? common.statusInProgress
      : common.statusNotStarted;

  return (
    <article className="interactive-row relative flex items-center gap-3 px-3 py-3.5 sm:px-5">
      <CourseCover
        src={course.imageUrl}
        title={course.title}
        alt=""
        className="aspect-[4/3] w-16 shrink-0 rounded-lg sm:w-20"
        fallbackClassName="min-h-0 [&_svg]:size-5"
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="text-sm font-semibold text-foreground sm:text-base">
          <Link
            href={href}
            className="break-words after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            <span className="sr-only">{action}: </span>
            {course.title}
          </Link>
        </h3>
        <p className="text-[13px] font-medium text-muted-foreground tabular-nums">
          {copy.lessons(course.completedLessonCount, course.lessonCount)} ·{" "}
          {course.progress}%
        </p>
        <Progress
          value={course.progress}
          aria-label={`${course.title} ${common.progressLabel(course.progress)}`}
          className="h-1 [&>div]:bg-primary/75"
        />
        {!compact && (
          <p className="text-[13px] font-semibold text-foreground/85">
            {course.mandatory && <>{copy.mandatoryBadge} · </>}{status}
          </p>
        )}
      </div>
      {completed && course.hasCertificate === true && (
        <Link
          href={`/courses/${course.courseId}/certificate`}
          aria-label={`${copy.certificate}: ${course.title}`}
          title={copy.certificate}
          className="relative z-10 inline-flex size-11 items-center justify-center md:w-auto text-[13px] font-semibold text-primary hover:underline"
        >
          <Award className="size-5 md:hidden" aria-hidden />
          <span className="hidden md:inline">{copy.certificate}</span>
        </Link>
      )}
      <ChevronRight
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground"
      />
    </article>
  );
}
