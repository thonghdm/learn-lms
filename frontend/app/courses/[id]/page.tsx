import { Metadata } from "next";
import { isAxiosError } from "axios";
import { cache } from "react";
import { notFound } from "next/navigation";
import { fetchCourseById } from "@/lib/api";
import { stripHtmlToText } from "@/lib/html-text";
import CourseDetailContent from "@/components/courses/course-detail-content";
import { Footer } from "@/components/layout/footer";
import { MainNav } from "@/components/layout/main-nav";
import { LearnerOfflineSessions } from "@/components/learner/LearnerOfflineSessions";

const loadCourse = cache(async (id: string) => {
  try {
    const course = await fetchCourseById(id);
    if (!course) notFound();
    return course;
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 404) notFound();
    throw error;
  }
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
    <div className="flex min-h-screen flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex-1">
        <CourseDetailContent course={course} />
        {course.deliveryMode === "OFFLINE" ? (
          <div className="container-page pb-8">
            <LearnerOfflineSessions
              courseId={id}
              assessmentLinks={course.assessmentLinks}
              homework={course.homeworkEnabled ? course.homeworkAssignments : undefined}
            />
          </div>
        ) : null}
      </main>
      <Footer />
    </div>
  );
}
