import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import { hasUnsavedChanges, localDateTime } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type {
  AdminHomeworkAssignment,
  AdminHomeworkGraderOption,
  HomeworkAssignmentStatus,
} from "@/types/course-homework";

interface AssignmentDraft {
  title: string;
  prompt: string;
  lessonId: string | null;
  sessionId: string | null;
  status: HomeworkAssignmentStatus;
  availableFrom: string;
  dueAt: string;
  requiredForCompletion: boolean;
  allowResubmitBeforeReview: boolean;
  resubmitDays: number;
  maxAttempts: string;
  graderIds: string[];
}

function draftFromAssignment(a: AdminHomeworkAssignment): AssignmentDraft {
  return {
    title: a.title,
    prompt: a.prompt ?? "",
    lessonId: a.lessonId ?? null,
    sessionId: a.sessionId ?? null,
    status: a.status,
    availableFrom: localDateTime(a.availableFrom),
    dueAt: localDateTime(a.dueAt),
    requiredForCompletion: a.requiredForCompletion,
    allowResubmitBeforeReview: a.allowResubmitBeforeReview,
    resubmitDays: a.resubmitDays,
    maxAttempts: a.maxAttempts === null ? "" : String(a.maxAttempts),
    graderIds: Array.isArray(a.graderIds) ? a.graderIds : [],
  };
}

function emptyDraft(): AssignmentDraft {
  return {
    title: "",
    prompt: "",
    lessonId: null,
    sessionId: null,
    status: "PUBLISHED",
    availableFrom: "",
    dueAt: "",
    requiredForCompletion: false,
    allowResubmitBeforeReview: true,
    resubmitDays: 7,
    maxAttempts: "",
    graderIds: [],
  };
}

export function useHomeworkAssignmentEditor({
  course,
  assignment,
  graders,
  gradersLoading,
  gradersError,
  onReloadGraders,
  onSaved,
  onArchived,
  onCancelCreate,
  onInspectSubmissions,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  assignment: AdminHomeworkAssignment | null;
  graders: AdminHomeworkGraderOption[];
  gradersLoading: boolean;
  gradersError: unknown;
  onReloadGraders: () => void;
  onSaved: (createdId?: string) => void;
  onArchived: () => void;
  onCancelCreate: () => void;
  onInspectSubmissions: (assignmentId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const hw = b.homeworkStudio;
  const presets = t.courseAssignments.studio.settings;
  const { busy, run } = useBuilderMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCreating = assignment === null;
  const isLegacyDefault = assignment?.assignmentKey === "legacy-default";
  const isContentLocked = Boolean(assignment && assignment.submissionCount > 0);

  const [initial] = useState<AssignmentDraft>(() =>
    assignment ? draftFromAssignment(assignment) : emptyDraft(),
  );
  const [value, setValue] = useState<AssignmentDraft>(initial);
  const [dueReason, setDueReason] = useState("");
  const uploadLock = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const { isBusy, runKeyed } = useKeyedBusy();
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<
    "save" | "archive" | null
  >(null);

  const dirty = hasUnsavedChanges(initial, value);
  useDirtyForm(dirty, onDirtyChange);

  const dueAtChangedWithSubmissions =
    isContentLocked && value.dueAt !== initial.dueAt;

  const set = <K extends keyof AssignmentDraft>(
    key: K,
    next: AssignmentDraft[K],
  ) => setValue((prev) => ({ ...prev, [key]: next }));

  const selectedLessonIndex = useMemo(
    () => course.lessons.findIndex((l) => l.id === value.lessonId),
    [course.lessons, value.lessonId],
  );
  const selectedLesson =
    selectedLessonIndex >= 0 ? course.lessons[selectedLessonIndex] : null;
  const offline = course.deliveryMode === "OFFLINE";
  const sessions = course.offlineSessions ?? [];
  const selectedSessionIndex = sessions.findIndex(
    (item) => item.id === value.sessionId,
  );
  const selectedSession = sessions[selectedSessionIndex];
  const o = t.offlineCourseAdmin;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isLegacyDefault && !value.title.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    if (dueAtChangedWithSubmissions && !dueReason.trim()) {
      toast.error(hw.multi.dueReasonRequired);
      return;
    }

    if (isLegacyDefault && assignment) {
      const legacyPayload = {
        homeworkEnabled: value.status === "PUBLISHED",
        ...(!isContentLocked
          ? {
              homeworkTitle: value.title.trim() || course.title,
              homeworkPrompt: value.prompt,
            }
          : {}),
        homeworkAvailableFrom: value.availableFrom
          ? new Date(value.availableFrom).toISOString()
          : null,
        homeworkDueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
        homeworkRequiredForCompletion: value.requiredForCompletion,
        homeworkAllowResubmitBeforeReview: value.allowResubmitBeforeReview,
        homeworkResubmitDays: value.resubmitDays,
        homeworkGraderIds: value.graderIds,
        ...(dueAtChangedWithSubmissions ? { reason: dueReason.trim() } : {}),
      };
      setSubmittingAction("save");
      try {
        if (
          await run(() =>
            api.patch(`/admin/courses/${course.id}/homework`, legacyPayload),
          )
        ) {
          onSaved(assignment.id);
        }
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    const parsedMaxAttempts =
      value.maxAttempts.trim() === ""
        ? null
        : Math.max(1, Number.parseInt(value.maxAttempts, 10) || 1);

    const payload = {
      ...(!isContentLocked
        ? {
            title: value.title.trim() || course.title,
            prompt: value.prompt,
          }
        : {}),
      lessonId: value.lessonId,
      sessionId: value.sessionId,
      status: value.status,
      availableFrom: value.availableFrom
        ? new Date(value.availableFrom).toISOString()
        : null,
      dueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
      requiredForCompletion: value.requiredForCompletion,
      allowResubmitBeforeReview: value.allowResubmitBeforeReview,
      resubmitDays: value.resubmitDays,
      maxAttempts: parsedMaxAttempts,
      graderIds: value.graderIds,
      ...(dueAtChangedWithSubmissions ? { reason: dueReason.trim() } : {}),
    };

    if (isCreating) {
      let createdId: string | undefined;
      setSubmittingAction("save");
      try {
        if (
          await run(async () => {
            const res = await api.post<{ id: string }>(
              `/admin/courses/${course.id}/homework/assignments`,
              payload,
            );
            createdId = res.data.id;
          })
        ) {
          onSaved(createdId);
        }
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    setSubmittingAction("save");
    try {
      if (
        assignment &&
        (await run(() =>
          api.patch(
            `/admin/courses/${course.id}/homework/assignments/${assignment.id}`,
            payload,
          ),
        ))
      ) {
        onSaved(assignment.id);
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (!assignment || isContentLocked) return;
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploadProgress(null);
    setUploadingAttachment(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("displayName", file.name);
      await api.post(
        `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments`,
        form,
        {
          headers: { "Content-Type": undefined },
          onUploadProgress: ({ loaded, total }) => {
            if (total && total > 0)
              setUploadProgress(Math.round((loaded * 100) / total));
          },
        },
      );
      toast.success(t.common.admin.saved);
      onSaved(assignment.id);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      uploadLock.current = false;
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = (attachmentId: string) =>
    runKeyed(attachmentId, async () => {
      if (!assignment || isContentLocked) return;
      try {
        await api.delete(
          `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments/${attachmentId}`,
          { data: { reason: "Removed by course administrator" } },
        );
        toast.success(t.common.admin.deleted);
        onSaved(assignment.id);
      } catch (error) {
        toast.error(enterpriseError(error, t));
      }
    });

  const handleArchive = async () => {
    if (!assignment || isLegacyDefault) return;
    setSubmittingAction("archive");
    try {
      if (
        await run(() =>
          api.post(
            `/admin/courses/${course.id}/homework/assignments/${assignment.id}/archive`,
          ),
        )
      ) {
        onArchived();
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  const headingTitle = isCreating
    ? hw.multi.addAssignment
    : value.title.trim() ||
      (isLegacyDefault ? hw.multi.defaultLabel : assignment.title);

  return {
    course,
    assignment,
    graders,
    gradersLoading,
    gradersError,
    onReloadGraders,
    onCancelCreate,
    onInspectSubmissions,
    t,
    b,
    hw,
    presets,
    busy,
    fileInputRef,
    isCreating,
    isLegacyDefault,
    isContentLocked,
    initial,
    value,
    setValue,
    dueReason,
    setDueReason,
    uploadProgress,
    isBusy,
    runKeyed,
    uploadingAttachment,
    submittingAction,
    dirty,
    dueAtChangedWithSubmissions,
    set,
    selectedLessonIndex,
    selectedLesson,
    offline,
    sessions,
    selectedSessionIndex,
    selectedSession,
    o,
    handleSubmit,
    handleUploadAttachment,
    handleDeleteAttachment,
    handleArchive,
    headingTitle,
  };
}

export type HomeworkAssignmentEditorState = ReturnType<
  typeof useHomeworkAssignmentEditor
>;
