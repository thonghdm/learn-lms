import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CourseHomeworkPanel } from "@/components/courses/CourseHomeworkPanel";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AssessmentsCenterState } from "./useAssessmentsCenter";

export function HomeworkDetailSheet({
  accessToken,
  t,
  d,
  hw,
  selectedHomework,
  onHomeworkSheetOpenChange,
  onHomeworkSubmitted,
}: Pick<
  AssessmentsCenterState,
  | "accessToken"
  | "t"
  | "d"
  | "hw"
  | "selectedHomework"
  | "onHomeworkSheetOpenChange"
  | "onHomeworkSubmitted"
>) {
  return (
    <Sheet
      open={Boolean(selectedHomework)}
      onOpenChange={onHomeworkSheetOpenChange}
    >
      <SheetContent
        className="max-w-2xl p-0"
        closeLabel={d.notifications.closeDetail}
      >
        {selectedHomework ? (
          <>
            <SheetHeader>
              <SheetTitle>{selectedHomework.title}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{selectedHomework.courseTitle}</span>
                <span>·</span>
                <span>
                  {selectedHomework.sessionTitle
                    ? t.offlineCourseAdmin.sessionLabel(
                        selectedHomework.sessionTitle,
                      )
                    : selectedHomework.lessonTitle
                      ? hw.chapterLabel(
                          selectedHomework.lessonOrder,
                          selectedHomework.lessonTitle,
                        )
                      : hw.courseScope}
                </span>
                <Link
                  href={`/courses/${selectedHomework.courseId}`}
                  className="ml-auto inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  {d.mandatory.openCourse}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              </SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {accessToken ? (
                <CourseHomeworkPanel
                  courseId={selectedHomework.courseId}
                  token={accessToken}
                  assignmentId={selectedHomework.assignmentId}
                  onSubmitted={onHomeworkSubmitted}
                />
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
