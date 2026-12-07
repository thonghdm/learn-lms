"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminTextarea } from "@/components/admin/shared/AdminTextarea";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";

export function BatchChaptersModal({
  open,
  courseId,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  courseId: string;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const [rawText, setRawText] = useState("");
  const [busy, setBusy] = useState(false);

  const titles = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titles.length) {
      toast.error(b.batchAddEmptyError);
      return;
    }
    setBusy(true);
    try {
      for (const title of titles) {
        await api.post(`/admin/courses/${courseId}/chapters`, {
          title: title.slice(0, 200),
          minReadMinutes: 0,
          videoCompletionPercent: 100,
        });
      }
      toast.success(b.batchAddSuccess(titles.length));
      setRawText("");
      onOpenChange(false);
      onCreated();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        closeLabel={t.common.admin.close}
        className="sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>{b.batchAddTitle}</DialogTitle>
          <DialogDescription>{b.batchAddHint}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <AdminTextarea
            id="batch-chapter-titles"
            label={b.chapterTitle}
            rows={7}
            disabled={busy}
            placeholder={b.batchAddPlaceholder}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            className="min-h-40 max-h-64"
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
              className="rounded-xl"
            >
              {t.common.admin.cancel}
            </Button>
            <Button
              type="submit"
              disabled={busy || titles.length === 0}
              className="rounded-xl"
            >
              <Plus aria-hidden="true" className="size-4" />
              {busy
                ? t.common.admin.saving
                : b.batchAddSubmit(titles.length)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
