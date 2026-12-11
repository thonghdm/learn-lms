import { useAsyncResource } from "@/hooks/useAsyncResource";
import { fetchCourseHomework } from "@/lib/api";
import type { CourseHomeworkResponse } from "@/types/course-homework";

export function useCourseHomework(
  courseId: string,
  token: string,
  initialData?: CourseHomeworkResponse,
) {
  const resource = useAsyncResource<CourseHomeworkResponse>(
    (signal) => fetchCourseHomework(courseId, token, signal),
    [courseId, token],
    { enabled: initialData === undefined, keepPreviousData: true },
  );
  const data = initialData ?? resource.data;
  return { resource, data };
}
