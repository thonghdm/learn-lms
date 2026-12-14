import {
  BookMarked,
  BookOpen,
  FilePenLine,
  Paperclip,
  ShieldCheck,
} from "lucide-react";
import { Course, LessonGlossaryItem, LessonWithProgress } from "@/types";
import type { CourseHomeworkResponse } from "@/types/course-homework";
import {
  formatClock,
  isLessonRuleMet,
  type LessonRuleState,
} from "@/components/courses/LessonConditionsCard";
import type { LearningUiMessages } from "@/lib/i18n/types";

export type StudioTab =
  "content" | "attachments" | "glossary" | "work" | "conditions";

function parseGlossary(raw: unknown): LessonGlossaryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { term: string; definition: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as { term?: unknown }).term === "string" &&
        typeof (item as { definition?: unknown }).definition === "string",
    )
    .map((item) => ({
      term: item.term.trim(),
      definition: item.definition.trim(),
    }))
    .filter((item) => item.term.length > 0 && item.definition.length > 0);
}

export function getLessonPlayerRules({
  d,
  course,
  currentLesson,
  homework,
  passedAssessmentIds,
  scrolledToEnd,
  activeTab,
  primaryMedia,
  hasPrimaryVideoAsset,
  hasVideoLesson,
  dbVideoDuration,
  effectiveVideoDuration,
  totalSeconds,
}: {
  d: LearningUiMessages;
  course: Course;
  currentLesson: LessonWithProgress;
  homework: CourseHomeworkResponse | null;
  passedAssessmentIds: Set<string>;
  scrolledToEnd: boolean;
  activeTab: StudioTab;
  primaryMedia: LessonWithProgress["primaryMedia"];
  hasPrimaryVideoAsset: boolean;
  hasVideoLesson: boolean;
  dbVideoDuration: number | null;
  effectiveVideoDuration: number | null;
  totalSeconds: number;
}) {
  const completedLessons = course.lessons.filter((l) => l.completed).length;
  const totalLessons = course.lessons.length;
  const currentIndex = course.lessons.findIndex(
    (l) => l.id === currentLesson.id,
  );
  const prevLesson =
    currentIndex > 0 ? course.lessons[currentIndex - 1] : undefined;
  const nextLesson =
    currentIndex >= 0 ? course.lessons[currentIndex + 1] : undefined;

  const hasNonVideoPrimaryAsset = Boolean(
    primaryMedia && !hasPrimaryVideoAsset,
  );
  const hasRichContent = Boolean(currentLesson.content?.trim());
  const attachments = currentLesson.attachments ?? [];
  const glossaryItems = parseGlossary(currentLesson.glossaryJson);

  const assessmentLinks = course.assessmentLinks ?? [];
  const chapterAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "CHAPTER" && link.chapterId === currentLesson.id,
  );
  const chapterRequiredAssessments = chapterAssessments.filter(
    (link) => link.requiredForCompletion,
  );
  const chapterOptionalAssessments = chapterAssessments.filter(
    (link) => !link.requiredForCompletion,
  );
  const courseLevelAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "PRE_COURSE" || link.placement === "POST_COURSE",
  );
  const allRequiredCourseAssessments = assessmentLinks.filter(
    (link) => link.requiredForCompletion,
  );
  const unmetPreCourseAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "PRE_COURSE" &&
      link.requiredForCompletion &&
      !passedAssessmentIds.has(link.assessmentId),
  );
  const chapterHomework = (course.homeworkAssignments ?? []).filter(
    (hw) => hw.lessonId === currentLesson.id,
  );
  const workCount = chapterAssessments.length + chapterHomework.length;

  const enabledHomeworkItems = homework?.homeworkEnabled ? homework.items : [];
  const firstBlockingChapterIndex = course.lessons.findIndex((lesson) => {
    const hasUnmetQuiz = assessmentLinks.some(
      (link) =>
        link.placement === "CHAPTER" &&
        link.chapterId === lesson.id &&
        link.requiredForCompletion &&
        !passedAssessmentIds.has(link.assessmentId),
    );
    const hasUnmetHw = enabledHomeworkItems.some(
      (item) =>
        item.lessonId === lesson.id &&
        item.requiredForCompletion &&
        item.submission?.currentStatus !== "SUBMITTED" &&
        item.submission?.currentStatus !== "APPROVED",
    );
    return hasUnmetQuiz || hasUnmetHw;
  });
  const isBlockedByPreviousChapter =
    firstBlockingChapterIndex >= 0 && currentIndex > firstBlockingChapterIndex;
  const blockingLesson = isBlockedByPreviousChapter
    ? course.lessons[firstBlockingChapterIndex]
    : null;
  const blockingLessonQuizzes = blockingLesson
    ? assessmentLinks.filter(
        (link) =>
          link.placement === "CHAPTER" &&
          link.chapterId === blockingLesson.id &&
          link.requiredForCompletion &&
          !passedAssessmentIds.has(link.assessmentId),
      )
    : [];
  const blockingLessonHomework = blockingLesson
    ? enabledHomeworkItems.filter(
        (item) =>
          item.lessonId === blockingLesson.id &&
          item.requiredForCompletion &&
          item.submission?.currentStatus !== "SUBMITTED" &&
          item.submission?.currentStatus !== "APPROVED",
      )
    : [];
  const blockingReturnedHomework = blockingLessonHomework.filter(
    (item) => item.submission?.currentStatus === "RETURNED",
  );
  const currentChapterReturnedHomework = enabledHomeworkItems.filter(
    (item) =>
      item.lessonId === currentLesson.id &&
      item.requiredForCompletion &&
      item.submission?.currentStatus === "RETURNED",
  );
  const nextChapterLocked =
    Boolean(nextLesson?.locked) ||
    (firstBlockingChapterIndex >= 0 &&
      currentIndex >= firstBlockingChapterIndex);

  const percentRequired = currentLesson.videoCompletionPercent ?? 100;
  const minutesRequired = currentLesson.minReadMinutes ?? 0;
  const rule: LessonRuleState = hasVideoLesson
    ? effectiveVideoDuration && effectiveVideoDuration > 0
      ? {
          kind: "video",
          requiredSeconds: dbVideoDuration
            ? Math.ceil((dbVideoDuration * percentRequired) / 100)
            : Math.max(
                Math.ceil((effectiveVideoDuration * percentRequired) / 100),
                minutesRequired * 60,
              ),
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
      : {
          kind: "videoPending",
          requiredSeconds: 0,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
    : minutesRequired > 0
      ? {
          kind: "read",
          requiredSeconds: minutesRequired * 60,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
      : {
          kind: "none",
          requiredSeconds: 0,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: 0,
        };

  const homeworkItems = homework?.homeworkEnabled ? homework.items : [];
  const requiredHomeworkItems = homeworkItems.filter(
    (item) => item.requiredForCompletion,
  );
  const chapterRequiredHomework = requiredHomeworkItems.filter(
    (item) => item.lessonId === currentLesson.id,
  );
  const chapterHomeworkMet = chapterRequiredHomework.every(
    (item) =>
      item.submission?.currentStatus === "SUBMITTED" ||
      item.submission?.currentStatus === "APPROVED",
  );

  const requireScrollEnd =
    !hasVideoLesson && !hasNonVideoPrimaryAsset && hasRichContent;
  const ruleMet = currentLesson.completed || isLessonRuleMet(rule);
  const scrollMet =
    currentLesson.completed || !requireScrollEnd || scrolledToEnd;
  const chapterQuizMet = chapterRequiredAssessments.every((link) =>
    passedAssessmentIds.has(link.assessmentId),
  );
  const canComplete =
    !currentLesson.locked &&
    !currentLesson.completed &&
    unmetPreCourseAssessments.length === 0 &&
    !isBlockedByPreviousChapter &&
    ruleMet &&
    scrollMet &&
    chapterQuizMet &&
    chapterHomeworkMet;
  const remainingSeconds = Math.max(
    0,
    rule.requiredSeconds - rule.watchedSeconds,
  );
  const certificationEnabled = course.certificationEnabled !== false;

  const approvedOf = (items: typeof homeworkItems) =>
    items.filter((item) => item.submission?.currentStatus === "APPROVED")
      .length;
  const requiredHomeworkState = requiredHomeworkItems.length
    ? {
        current: approvedOf(requiredHomeworkItems),
        total: requiredHomeworkItems.length,
      }
    : null;
  const chapterHomeworkState = chapterRequiredHomework.length
    ? {
        current: approvedOf(chapterRequiredHomework),
        total: chapterRequiredHomework.length,
      }
    : null;
  const chapterRequiredAssessmentState = chapterRequiredAssessments.length
    ? {
        current: chapterRequiredAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: chapterRequiredAssessments.length,
      }
    : null;
  const chapterAssessmentState = chapterOptionalAssessments.length
    ? {
        current: chapterOptionalAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: chapterOptionalAssessments.length,
      }
    : null;
  const courseRequiredAssessmentState = allRequiredCourseAssessments.length
    ? {
        current: allRequiredCourseAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: allRequiredCourseAssessments.length,
      }
    : null;

  const certificateReady =
    certificationEnabled &&
    totalLessons > 0 &&
    completedLessons >= totalLessons &&
    (!requiredHomeworkState ||
      requiredHomeworkState.current >= requiredHomeworkState.total) &&
    (!courseRequiredAssessmentState ||
      courseRequiredAssessmentState.current >=
        courseRequiredAssessmentState.total);

  const tabs: Array<{
    id: StudioTab;
    label: string;
    count?: number;
    icon: typeof BookOpen;
    highlight?: boolean;
  }> = [
    { id: "content", label: d.tabContent, icon: BookOpen },
    ...(attachments.length > 0
      ? [
          {
            id: "attachments" as const,
            label: d.attachmentsTitle,
            count: attachments.length,
            icon: Paperclip,
          },
        ]
      : []),
    ...(glossaryItems.length > 0
      ? [
          {
            id: "glossary" as const,
            label: d.glossaryTitle,
            count: glossaryItems.length,
            icon: BookMarked,
          },
        ]
      : []),
    ...(workCount > 0
      ? [
          {
            id: "work" as const,
            label: d.tabWork,
            count: workCount,
            icon: FilePenLine,
            highlight: true,
          },
        ]
      : []),
    {
      id: "conditions",
      label: d.conditionsTitle,
      icon: ShieldCheck,
    },
  ];

  const effectiveTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : "content";

  const incompleteReason = !chapterQuizMet
    ? d.assessmentRequiredLocked
    : !chapterHomeworkMet
      ? d.homeworkRequiredLocked
      : !ruleMet
        ? rule.kind === "videoPending"
          ? d.condVideoPending
          : d.completeBlocked(formatClock(remainingSeconds))
        : !scrollMet
          ? d.scrollRequiredHint
          : d.conditionsNotMetToast;

  return {
    completedLessons,
    totalLessons,
    currentIndex,
    prevLesson,
    nextLesson,
    hasNonVideoPrimaryAsset,
    hasRichContent,
    attachments,
    glossaryItems,
    assessmentLinks,
    chapterAssessments,
    chapterRequiredAssessments,
    courseLevelAssessments,
    unmetPreCourseAssessments,
    chapterHomework,
    workCount,
    firstBlockingChapterIndex,
    isBlockedByPreviousChapter,
    blockingLesson,
    blockingLessonQuizzes,
    blockingLessonHomework,
    blockingReturnedHomework,
    currentChapterReturnedHomework,
    nextChapterLocked,
    rule,
    chapterHomeworkMet,
    requireScrollEnd,
    ruleMet,
    chapterQuizMet,
    canComplete,
    certificationEnabled,
    requiredHomeworkState,
    chapterHomeworkState,
    chapterRequiredAssessmentState,
    chapterAssessmentState,
    courseRequiredAssessmentState,
    certificateReady,
    tabs,
    effectiveTab,
    incompleteReason,
  };
}
