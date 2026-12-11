import { Download, FileText, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { enterpriseError } from "@/lib/admin-enterprise";
import { downloadCourseHomeworkFile } from "@/lib/api";
import { ProgressLoading } from "@/components/ui/loading";
import type { HomeworkAssignmentEditorState } from "./useHomeworkAssignmentEditor";
import { FilePickerInput } from "@/components/ui/file-dropzone";

export function HomeworkAssignmentAttachments({
  course,
  assignment,
  t,
  hw,
  fileInputRef,
  isCreating,
  isContentLocked,
  uploadProgress,
  isBusy,
  runKeyed,
  uploadingAttachment,
  handleUploadAttachment,
  handleDeleteAttachment,
}: Pick<
  HomeworkAssignmentEditorState,
  | "course"
  | "assignment"
  | "t"
  | "hw"
  | "fileInputRef"
  | "isCreating"
  | "isContentLocked"
  | "uploadProgress"
  | "isBusy"
  | "runKeyed"
  | "uploadingAttachment"
  | "handleUploadAttachment"
  | "handleDeleteAttachment"
>) {
  return !isCreating && assignment ? (
    <div className="space-y-2 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-medium">
          <Paperclip aria-hidden="true" className="size-4" />
          {hw.multi.attachmentsLabel}
        </span>
        {!isContentLocked ? (
          <>
            <FilePickerInput
              ref={fileInputRef}
              className="sr-only"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.rar"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleUploadAttachment(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={uploadingAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload aria-hidden="true" className="size-3.5" />
              {hw.multi.uploadAttachment}
            </Button>
          </>
        ) : null}
      </div>

      {uploadingAttachment && (
        <ProgressLoading
          value={uploadProgress}
          label={t.common.loading.uploading}
        />
      )}
      {assignment.attachments.length > 0 ? (
        <div className="divide-y rounded-lg border bg-background">
          {assignment.attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <FileText
                  aria-hidden="true"
                  className="size-4 shrink-0 text-primary"
                />
                <span className="truncate font-medium">{att.displayName}</span>
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <ButtonLoading
                  loading={isBusy(`download:${att.id}`)}
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={hw.review.downloadFile}
                  onClick={() =>
                    void runKeyed(`download:${att.id}`, async () => {
                      try {
                        await downloadCourseHomeworkFile(
                          `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments/${att.id}/file`,
                          undefined,
                          att.originalName,
                        );
                      } catch (error) {
                        toast.error(enterpriseError(error, t));
                      }
                    })
                  }
                >
                  <Download aria-hidden="true" className="size-4" />
                </ButtonLoading>
                {!isContentLocked ? (
                  <ButtonLoading
                    loading={isBusy(att.id)}
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                    aria-label={t.common.admin.delete}
                    onClick={() => void handleDeleteAttachment(att.id)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </ButtonLoading>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {hw.multi.noAttachments}
        </p>
      )}
    </div>
  ) : null;
}
