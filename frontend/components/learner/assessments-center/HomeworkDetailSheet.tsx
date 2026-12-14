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
        className="top-[var(--visible-top,0px)] bottom-auto h-[var(--visible-height,100dvh)] max-h-[90dvh] w-full max-w-none p-0 sm:max-w-2xl"
        closeLabel={d.notifications.closeDetail}
      >
        {selectedHomework ? (
          <>
            <SheetHeader className="shrink-0 px-4 py-3 pr-14 sm:pl-6">
              <SheetTitle className="line-clamp-2">{selectedHomework.title}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="truncate">{selectedHomework.courseTitle}</span>
                <span>·</span>
                <span className="truncate">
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
                  className="ml-auto inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
                >
                  {d.mandatory.openCourse}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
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
