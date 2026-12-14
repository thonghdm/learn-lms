import { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  getBackendInternalUrl,
  getInternalApiKey,
  INTERNAL_API_KEY_HEADER,
} from "@/lib/bff";
import { stripHtmlToText } from "@/lib/html-text";
import CourseDetailContent from "@/components/courses/course-detail-content";
import { MainNav } from "@/components/layout/main-nav";
import { LearnerOfflineSessions } from "@/components/learner/LearnerOfflineSessions";

export const dynamic = "force-dynamic";

const loadCourse = cache(async (id: string) => {
  const session = await getServerSession(authOptions);
  const headers: Record<string, string> = {
    [INTERNAL_API_KEY_HEADER]: getInternalApiKey(),
  };
  if (session?.accessToken && !session.error) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }

  const response = await fetch(
    `${getBackendInternalUrl()}/courses/${encodeURIComponent(id)}`,
    {
      cache: "no-store",
      headers,
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (response.status === 404) notFound();
  if (!response.ok) {
    throw new Error(`Course fetch failed (${response.status})`);
  }
  const text = await response.text();
  if (!text) notFound();
  const course = JSON.parse(text);
  if (!course) notFound();
  return course;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;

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
