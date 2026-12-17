import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useBlobUrl } from "@/hooks/useBlobUrl";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  FilePenLine,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { enterpriseError } from "@/lib/admin-enterprise";
import {
  downloadCourseHomeworkFile,
  fetchCourseHomeworkBlob,
  submitCourseHomework,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseHomeworkAssignment } from "@/types/course-homework";
import { canLearnerSubmit } from "./homework-submission-policy";

function formatDate(value: string | null, intlTag: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
export function useHomeworkItem({
  courseId,
  homeworkEnabled,
  assignment,
  token,
  intlTag,
  defaultExpanded,
  collapsible,
  onSubmitted,
}: {
  courseId: string;
  homeworkEnabled: boolean;
  assignment: CourseHomeworkAssignment;
  token: string;
  intlTag: string;
  defaultExpanded: boolean;
  collapsible: boolean;
  onSubmitted: () => Promise<void>;
}) {
  const { t } = useLocale();
  const copy = t.courseHomework;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const {
    url: previewUrl,
    loading: previewLoading,
    error: previewError,
    load: loadPreview,
    clear: clearPreview,
  } = useBlobUrl();
  const { isBusy: isDownloading, runKeyed } = useKeyedBusy();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const submitLock = useRef(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [nowTs] = useState(() => Date.now());

  const submission = assignment.submission;
  const currentAttempt = submission?.attempts.at(-1);
  const opensAtText = formatDate(assignment.availableFrom, intlTag);
  const dueAtText = formatDate(assignment.dueAt, intlTag);
  const isScheduledLocked =
    !submission &&
    Boolean(
      assignment.availableFrom &&
      new Date(assignment.availableFrom).getTime() > nowTs,
    );
  const isOverdue =
    !submission &&
    !isScheduledLocked &&
    Boolean(assignment.dueAt && new Date(assignment.dueAt).getTime() < nowTs);
  const canSubmit = canLearnerSubmit(homeworkEnabled, assignment);

  const send = async () => {
    if (submitLock.current) return;
    if (!file) {
      toast.error(copy.fileRequired);
      return;
    }
    submitLock.current = true;
    setUploadProgress(null);
    setBusy(true);
    const signature = `${assignment.id}:${file.name}:${file.size}:${file.lastModified}:${note.trim()}`;
    if (idempotencyRef.current?.signature !== signature) {
      idempotencyRef.current = {
        signature,
        key:
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }
    try {
      await submitCourseHomework(
        courseId,
        assignment.id,
        file,
        note,
        token,
        (progress) => { if (mounted.current) setUploadProgress(progress); },
        idempotencyRef.current.key,
      );
      if (!mounted.current) return;
      idempotencyRef.current = null;
      clearPreview();
      setFile(null);
      setNote("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success(copy.submitSuccess);
      await onSubmitted();
    } catch (error) {
      if (mounted.current) toast.error(enterpriseError(error, t) || copy.submitError);
    } finally {
      submitLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const handleDownload = (id: string, path: string, filename: string) =>
    runKeyed(id, async () => {
      try {
        await downloadCourseHomeworkFile(path, token, filename);
      } catch (error) {
        toast.error(enterpriseError(error, t));
      }
    });

  const handleTogglePdfPreview = (attemptId: string) => {
    if (previewUrl) {
      clearPreview();
      return;
    }
    return loadPreview((signal) =>
      fetchCourseHomeworkBlob(
        `/courses/${courseId}/homework/attempts/${attemptId}/file`,
        token,
        signal,
      ),
    );
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (submitLock.current || busy) return;
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  const statusDisplay = (() => {
    if (submission) {
      if (submission.currentStatus === "APPROVED") {
        return {
          label: copy.status.APPROVED,
          variant: "success" as const,
          accent: "border-success",
          iconBg: "bg-success-soft text-success",
          Icon: CheckCircle2,
        };
      }
      if (submission.currentStatus === "RETURNED") {
        return {
          label: copy.status.RETURNED,
          variant: "warning" as const,
          accent: "border-warning",
          iconBg: "bg-warning-soft text-warning",
          Icon: AlertCircle,
        };
      }
      if (submission.currentStatus === "FAILED") {
        return {
          label: copy.status.FAILED,
          variant: "destructive" as const,
          accent: "border-destructive",
          iconBg: "bg-destructive-soft text-destructive",
          Icon: AlertCircle,
        };
      }
      return {
        label: copy.status[submission.currentStatus],
        variant: "info" as const,
        accent: "border-border",
        iconBg: "bg-muted text-muted-foreground",
        Icon: Clock3,
      };
    }
    if (isScheduledLocked) {
      return {
        label: copy.scheduled,
        variant: "secondary" as const,
        accent: "border-muted-foreground/40",
        iconBg: "bg-muted text-muted-foreground",
        Icon: Lock,
      };
    }
    if (isOverdue) {
      return {
        label: copy.overdue,
        variant: "destructive" as const,
        accent: "border-destructive",
        iconBg: "bg-destructive-soft text-destructive",
        Icon: AlertCircle,
      };
    }
    return {
      label: copy.notSubmitted,
      variant: "outline" as const,
      accent: "border-border",
      iconBg: "bg-muted text-muted-foreground",
      Icon: FilePenLine,
    };
  })();

  const StatusIcon = statusDisplay.Icon;
  const isArchiveFile = file ? /\.(zip|rar)$/i.test(file.name) : false;
  const showSubmitForm = canSubmit && (!collapsible || expanded);

  return {
    courseId,
    assignment,
    intlTag,
    collapsible,
    t,
    copy,
    fileInputRef,
    file,
    setFile,
    dragOver,
    setDragOver,
    note,
    setNote,
    busy,
    expanded,
    setExpanded,
    previewUrl,
    previewLoading,
    previewError,
    isDownloading,
    uploadProgress,
    submission,
    currentAttempt,
    opensAtText,
    dueAtText,
    isScheduledLocked,
    isOverdue,
    canSubmit,
    send,
    handleDownload,
    handleTogglePdfPreview,
    handleDrop,
    statusDisplay,
    StatusIcon,
    isArchiveFile,
    showSubmitForm,
  };
}

export type HomeworkItemState = ReturnType<typeof useHomeworkItem>;
