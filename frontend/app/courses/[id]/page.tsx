import { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import {
  getBackendInternalUrl,
  getInternalApiKey,
  INTERNAL_API_KEY_HEADER,
} from "@/lib/bff";
import { stripHtmlToText } from "@/lib/html-text";
import CourseDetailContent from "@/components/courses/course-detail-content";
import { MainNav } from "@/components/layout/main-nav";
import { LearnerOfflineSessions } from "@/components/learner/LearnerOfflineSessions";

const loadCourse = cache(async (id: string) => {
  const response = await fetch(
    `${getBackendInternalUrl()}/courses/${encodeURIComponent(id)}`,
    {
      cache: "no-store",
      headers: {
        [INTERNAL_API_KEY_HEADER]: getInternalApiKey(),
      },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (response.status === 404) notFound();
  if (!response.ok) {
    throw new Error(`Course fetch failed (${response.status})`);
  }
  const course = await response.json();
  if (!course) notFound();
  return course;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

  // The page renders the route boundary if the request fails.
  const course = await loadCourse(id).catch(() => null);
  if (!course) return {};
  return { title: course.title, description: stripHtmlToText(course.description) };
}

export default async function CourseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const course = await loadCourse(id);
  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex-1">
        <CourseDetailContent course={course} />
        {course.deliveryMode === "OFFLINE" ? (
          <div className="container-page pb-28 lg:pb-8">
            <LearnerOfflineSessions
              courseId={id}
              assessmentLinks={course.assessmentLinks}
              homework={course.homeworkEnabled ? course.homeworkAssignments : undefined}
            />
          </div>
        ) : null}
      </main>
    </div>
  );
}
