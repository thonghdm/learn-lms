"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { fetchCourses } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { CardSkeleton } from "@/components/ui/loading";
import { CourseCard, type CourseSummary } from "@/components/courses/course-card";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useLocale } from "@/lib/i18n/use-locale";

export function FeaturedCourses() {
  const { t } = useLocale();
  const d = t.homeLanding.featured;
  const { data, loading, error, reload } = useAsyncResource<CourseSummary[]>(fetchCourses, []);
  const [retryRequested, setRetryRequested] = useState(false);
  const retrying = loading && retryRequested;
  const courses = data?.slice(0, 3) ?? [];

  return (
    <section
      aria-labelledby="featured-heading"
      className="border-b bg-card py-10 sm:py-16 md:py-24"
    >
      <div className="container-page">
        <div className="mb-8 flex flex-col gap-5 sm:mb-10 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2 sm:space-y-3">
            <p className="text-sm font-medium text-muted-foreground">{d.eyebrow}</p>
            <h2
              id="featured-heading"
              className="max-w-2xl text-xl font-semibold tracking-tight text-foreground sm:text-3xl md:text-4xl"
            >
              {d.title}
            </h2>
          </div>
          <Button asChild variant="outline" className="w-fit">
            <Link href="/courses">
              {d.browse}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {loading && !retrying ? (
          <CardSkeleton
            variant="course"
            count={3}
            className="grid-cols-1 gap-5 md:grid-cols-3"
          />
        ) : error || retrying ? (
          <ErrorState
            title={d.errorTitle}
            retrying={retrying}
            onRetry={() => {
              setRetryRequested(true);
              reload();
            }}
          />
        ) : courses.length > 0 ? (
          <ul className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {courses.map((course) => (
              <li key={course.id}>
                <CourseCard course={course} headingLevel="h3" />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={BookOpen}
            title={d.emptyTitle}
            description={d.emptyDescription}
          />
        )}
      </div>
    </section>
  );
}
