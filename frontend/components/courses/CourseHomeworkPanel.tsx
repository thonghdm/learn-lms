'use client';

import { useCallback, useEffect, useState } from 'react';
import { Download, Eye, FileText, Loader2, Upload, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { SafeRichText } from '@/components/ui/safe-rich-text';
import { Textarea } from '@/components/ui/textarea';
import { enterpriseError } from '@/lib/admin-enterprise';
import {
  downloadCourseHomeworkFile,
  fetchCourseHomework,
  fetchCourseHomeworkBlobUrl,
  submitCourseHomework,
} from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';
import type {
  CourseHomeworkAssignment,
  CourseHomeworkResponse,
} from '@/types/course-homework';

function formatDate(value: string | null, intlTag: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat(intlTag, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function statusVariant(status: string) {
  if (status === 'APPROVED') return 'success' as const;
  if (status === 'RETURNED') return 'warning' as const;
  if (status === 'FAILED') return 'destructive' as const;
  return 'secondary' as const;
}

function canLearnerSubmit(
  homeworkEnabled: boolean,
  assignment: CourseHomeworkAssignment,
): boolean {
  if (!homeworkEnabled || assignment.status !== 'PUBLISHED') return false;
  const now = Date.now();
  if (
    assignment.availableFrom &&
    new Date(assignment.availableFrom).getTime() > now
  ) {
    return false;
  }
  const submission = assignment.submission;
  if (!submission) {
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (
    submission.currentStatus === 'APPROVED' ||
    submission.currentStatus === 'FAILED'
  ) {
    return false;
  }
  const maxAllowed =
    assignment.maxAttempts === null
      ? null
      : assignment.maxAttempts + (submission.additionalAttemptsGranted ?? 0);
  if (maxAllowed !== null && submission.currentAttemptNumber >= maxAllowed) {
    return false;
  }
  if (submission.currentStatus === 'SUBMITTED') {
    if (!assignment.allowResubmitBeforeReview) return false;
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (submission.currentStatus === 'RETURNED') {
    const currentAttempt = submission.attempts.at(-1);
    if (
      currentAttempt?.resubmitDueAt &&
      new Date(currentAttempt.resubmitDueAt).getTime() < now
    ) {
      return false;
    }
    return true;
  }
  return false;
}

function HomeworkItem({
  courseId,
  homeworkEnabled,
  assignment,
  token,
  intlTag,
  onSubmitted,
}: {
  courseId: string;
  homeworkEnabled: boolean;
  assignment: CourseHomeworkAssignment;
  token: string;
  intlTag: string;
  onSubmitted: () => Promise<void>;
}) {
  const { t } = useLocale();
  const copy = t.courseHomework;
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [nowTs] = useState(() => Date.now());
  const submission = assignment.submission;
  const currentAttempt = submission?.attempts.at(-1);
  const opensAtText = formatDate(assignment.availableFrom, intlTag);
  const isScheduledLocked =
    !submission &&
    Boolean(
      assignment.availableFrom &&
        new Date(assignment.availableFrom).getTime() > nowTs,
    );
  const canSubmit = canLearnerSubmit(homeworkEnabled, assignment);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const send = async () => {
    if (!file) {
      toast.error(copy.fileRequired);
      return;
    }
    setBusy(true);
    try {
      await submitCourseHomework(courseId, assignment.id, file, note, token);
      setFile(null);
      setNote('');
      toast.success(copy.submitSuccess);
      await onSubmitted();
    } catch (error) {
      toast.error(enterpriseError(error, t) || copy.submitError);
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = async (path: string, filename: string) => {
    try {
      await downloadCourseHomeworkFile(path, token, filename);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  };

  const handleTogglePdfPreview = async (attemptId: string) => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    setPreviewLoading(true);
    try {
      const url = await fetchCourseHomeworkBlobUrl(
        `/courses/${courseId}/homework/attempts/${attemptId}/file`,
        token,
      );
      setPreviewUrl(url);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>{assignment.title}</CardTitle>
            <CardDescription className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {assignment.lesson ? copy.lesson(assignment.lesson.title) : null}
              <span>
                {formatDate(assignment.dueAt, intlTag)
                  ? copy.dueAt(formatDate(assignment.dueAt, intlTag)!)
                  : copy.noDueDate}
              </span>
            </CardDescription>
          </div>
          <Badge variant={assignment.requiredForCompletion ? 'info' : 'outline'}>
            {assignment.requiredForCompletion ? copy.required : copy.optional}
          </Badge>
        </div>
        {isScheduledLocked && opensAtText ? (
          <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3.5 py-2.5 text-sm text-indigo-800 dark:text-indigo-200">
            {t.courseBuilder.homeworkStudio.schedule.opensAt(opensAtText)}
          </div>
        ) : assignment.prompt ? (
          <SafeRichText
            html={assignment.prompt}
            className="text-sm text-muted-foreground"
          />
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {assignment.attachments.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">{copy.attachments}</p>
            <div className="flex flex-wrap gap-2">
              {assignment.attachments.map((attachment) => (
                <Button
                  key={attachment.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void handleDownload(
                      `/courses/${courseId}/homework/attachments/${attachment.id}/file`,
                      attachment.originalName,
                    )
                  }
                >
                  <Download aria-hidden="true" className="size-4" />
                  {attachment.displayName}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {submission ? (
          <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                <FileText aria-hidden="true" className="size-4" />
                <span>{copy.status[submission.currentStatus]}</span>
              </div>
              <Badge variant={statusVariant(submission.currentStatus)}>
                {copy.attempt(submission.currentAttemptNumber)}
              </Badge>
            </div>
            {currentAttempt?.resubmitDueAt ? (
              <p className="text-xs text-muted-foreground">
                {copy.resubmitDue(
                  formatDate(currentAttempt.resubmitDueAt, intlTag)!,
                )}
              </p>
            ) : null}
            {currentAttempt?.reviewNote ? (
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  {copy.reviewNote}:{' '}
                </span>
                {currentAttempt.reviewNote}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {currentAttempt?.mimeType === 'application/pdf' ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={previewLoading}
                  onClick={() => void handleTogglePdfPreview(currentAttempt.id)}
                >
                  {previewUrl ? (
                    <X aria-hidden="true" className="size-4" />
                  ) : (
                    <Eye aria-hidden="true" className="size-4" />
                  )}
                  {currentAttempt.originalName}
                </Button>
              ) : null}
              {submission.attempts.map((attempt) => (
                <Button
                  key={attempt.id}
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    void handleDownload(
                      `/courses/${courseId}/homework/attempts/${attempt.id}/file`,
                      attempt.originalName,
                    )
                  }
                >
                  <Download aria-hidden="true" className="size-4" />
                  {copy.attempt(attempt.attemptNumber)}
                </Button>
              ))}
            </div>
            {previewUrl ? (
              <iframe
                src={previewUrl}
                title={currentAttempt?.originalName ?? copy.title}
                className="h-[420px] w-full rounded-lg border bg-background"
              />
            ) : null}
          </div>
        ) : null}

        {canSubmit ? (
          <div className="space-y-3 border-t pt-4">
            <label
              className="block text-sm font-medium"
              htmlFor={`homework-file-${assignment.id}`}
            >
              {submission ? copy.resubmit : copy.submit}
            </label>
            <Input
              id={`homework-file-${assignment.id}`}
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.rar,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip,application/x-zip-compressed,application/vnd.rar,application/x-rar-compressed"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              aria-label={copy.chooseFile}
              disabled={busy}
            />
            <p className="text-xs text-muted-foreground">{copy.chooseFile}</p>
            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={copy.notePlaceholder}
              aria-label={copy.notePlaceholder}
              disabled={busy}
            />
            <Button type="button" onClick={() => void send()} disabled={busy}>
              {busy ? (
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Upload aria-hidden="true" className="size-4" />
              )}
              {busy ? copy.submitting : copy.submit}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function CourseHomeworkPanel({
  courseId,
  token,
  assignmentId,
}: {
  courseId: string;
  token: string;
  assignmentId?: string;
}) {
  const { t, intlTag } = useLocale();
  const copy = t.courseHomework;
  const [data, setData] = useState<CourseHomeworkResponse | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      setData(await fetchCourseHomework(courseId, token));
    } catch {
      setError(true);
    }
  }, [courseId, token]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  if (error) {
    return (
      <Card className={assignmentId ? undefined : 'mt-8'}>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6">
          <p className="text-sm text-destructive">{copy.loadError}</p>
          <Button type="button" variant="outline" onClick={() => void load()}>
            {copy.retry}
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!data) {
    return (
      <p
        className={
          assignmentId
            ? 'text-sm text-muted-foreground'
            : 'mt-8 text-sm text-muted-foreground'
        }
      >
        {copy.loading}
      </p>
    );
  }

  const visibleItems = assignmentId
    ? data.items.filter((item) => item.id === assignmentId)
    : data.items;

  if (visibleItems.length === 0) {
    return null;
  }

  return (
    <section
      className={assignmentId ? 'space-y-4' : 'mt-10 space-y-4'}
      aria-labelledby={assignmentId ? undefined : 'course-homework-heading'}
    >
      {!assignmentId ? (
        <div>
          <h2
            id="course-homework-heading"
            className="text-2xl font-semibold tracking-tight"
          >
            {copy.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {copy.description}
          </p>
        </div>
      ) : null}
      {!data.homeworkEnabled ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          {copy.disabled}
        </div>
      ) : null}
      {visibleItems.map((assignment) => (
        <HomeworkItem
          key={assignment.id}
          courseId={courseId}
          homeworkEnabled={data.homeworkEnabled}
          assignment={assignment}
          token={token}
          intlTag={intlTag}
          onSubmitted={load}
        />
      ))}
    </section>
  );
}
