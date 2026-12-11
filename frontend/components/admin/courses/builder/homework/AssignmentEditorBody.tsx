import { ClipboardCheck, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import type { HomeworkAssignmentStatus } from "@/types/course-homework";
import { useHomeworkAssignmentEditor } from "./useHomeworkAssignmentEditor";
import { HomeworkAssignmentAttachments } from "./HomeworkAssignmentAttachments";
import { HomeworkAssignmentSchedule } from "./HomeworkAssignmentSchedule";
import { HomeworkAssignmentGraders } from "./HomeworkAssignmentGraders";
import { HomeworkAssignmentActions } from "./HomeworkAssignmentActions";

const COURSE_WIDE_VALUE = "__COURSE_WIDE__";

export function AssignmentEditorBody(
  props: Parameters<typeof useHomeworkAssignmentEditor>[0],
) {
  const editor = useHomeworkAssignmentEditor(props);
  const {
    course,
    assignment,
    onInspectSubmissions,
    t,
    b,
    hw,
    busy,
    isCreating,
    isLegacyDefault,
    isContentLocked,
    value,
    setValue,
    set,
    selectedLessonIndex,
    selectedLesson,
    offline,
    sessions,
    selectedSessionIndex,
    selectedSession,
    o,
    handleSubmit,
    headingTitle,
  } = editor;
  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold">{headingTitle}</h2>
            <Badge
              variant="outline"
              className={
                selectedLesson
                  ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
              }
            >
              {selectedSession
                ? o.sessionHeading(
                    selectedSessionIndex + 1,
                    selectedSession.title,
                  )
                : selectedLesson
                  ? hw.multi.chapterOption(
                      selectedLessonIndex + 1,
                      selectedLesson.title,
                    )
                  : hw.multi.courseWide}
            </Badge>
            {isContentLocked ? (
              <Badge variant="outline" className="gap-1 text-xs">
                <Lock aria-hidden="true" className="size-3" />
                {hw.multi.contentLocked}
              </Badge>
            ) : null}
          </div>
        </div>

        {!isCreating && assignment ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() => onInspectSubmissions(assignment.id)}
          >
            <ClipboardCheck aria-hidden="true" className="size-4" />
            {hw.tabs.submissions} ({assignment.submissionCount})
          </Button>
        ) : null}
      </div>

      <fieldset disabled={busy} className="space-y-5">
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
            >
              1
            </span>
            <h3 className="text-sm font-semibold">{hw.settings.step1Title}</h3>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="homework-title"
              className="block text-sm font-medium"
            >
              {hw.multi.titleLabel}
            </label>
            <Input
              id="homework-title"
              className="h-10"
              maxLength={200}
              disabled={busy || isContentLocked}
              placeholder={hw.multi.titlePlaceholder}
              value={value.title}
              onChange={(event) => set("title", event.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {!isLegacyDefault ? (
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">
                  {offline ? o.sessionScope : hw.multi.scopeLabel}
                </span>
                <Select
                  value={value.sessionId ?? value.lessonId ?? COURSE_WIDE_VALUE}
                  onValueChange={(next) => {
                    const id = next === COURSE_WIDE_VALUE ? null : next;
                    setValue((prev) => ({
                      ...prev,
                      lessonId: offline ? null : id,
                      sessionId: offline ? id : null,
                    }));
                  }}
                >
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={COURSE_WIDE_VALUE}>
                      {hw.multi.courseWide}
                    </SelectItem>
                    {offline && selectedLesson ? (
                      <SelectItem value={selectedLesson.id} disabled>
                        {hw.multi.chapterOption(
                          selectedLessonIndex + 1,
                          selectedLesson.title,
                        )}
                      </SelectItem>
                    ) : null}
                    {offline
                      ? sessions.map((item, index) =>
                          item.status !== "CANCELLED" ||
                          item.id === value.sessionId ? (
                            <SelectItem key={item.id} value={item.id}>
                              {o.sessionHeading(index + 1, item.title)}
                            </SelectItem>
                          ) : null,
                        )
                      : course.lessons.map((lesson, idx) => (
                          <SelectItem key={lesson.id} value={lesson.id}>
                            {hw.multi.chapterOption(idx + 1, lesson.title)}
                          </SelectItem>
                        ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <span className="block text-sm font-medium">
                {hw.summary.status}
              </span>
              <Select
                value={value.status}
                onValueChange={(next) =>
                  set("status", next as HomeworkAssignmentStatus)
                }
              >
                <SelectTrigger className="h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PUBLISHED">
                    {t.courses.status.PUBLISHED}
                  </SelectItem>
                  <SelectItem value="DRAFT">
                    {t.courses.status.DRAFT}
                  </SelectItem>
                  {value.status === "ARCHIVED" ? (
                    <SelectItem value="ARCHIVED">
                      {t.courses.status.ARCHIVED}
                    </SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
          </div>

          <AdminRichTextEditor
            id="homework-prompt"
            label={b.homeworkPrompt}
            placeholder={hw.settings.promptPlaceholder}
            disabled={busy || isContentLocked}
            value={value.prompt}
            onChange={(html) => set("prompt", html)}
          />

          <HomeworkAssignmentAttachments {...editor} />
        </section>

        <HomeworkAssignmentSchedule {...editor} />
        <HomeworkAssignmentGraders {...editor} />
        <HomeworkAssignmentActions {...editor} />
      </fieldset>
    </form>
  );
}
