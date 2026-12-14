import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LearnerDashboard } from "@/types/learner-dashboard";
import { CourseListRow } from "../CourseListRow";

export function CourseHistoryCard({
  dashboard,
}: {
  dashboard: LearnerDashboard;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const courses = dashboard.courseHistory.slice(0, 3);
  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold sm:text-lg">
          {d.courseHistory.newEnrollments}
        </h2>
        <Link
          href="/dashboard/courses"
          aria-label={d.courseHistory.goToPage}
          className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          {d.programs.viewAll}
          <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
      <div className="divide-y overflow-hidden rounded-xl bg-card">
        {courses.map((course) => (
          <CourseListRow key={course.courseId} course={course} compact />
        ))}
        {!courses.length && (
          <p className="p-4 text-sm text-muted-foreground">
            {d.courseHistory.empty}
          </p>
        )}
      </div>
    </section>
  );
}
