"use client";
import { useRef, useState } from "react";
import { Tag as TagIcon } from "lucide-react";
import { toast } from "sonner";
import { ProgressLoading } from "@/components/ui/loading";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MultiPicker } from "@/components/admin/courses/builder/BuilderUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Tag } from "@/types/admin-tags-media";

export function BulkQuestionTagsModal({
  open,
  questionIds,
  tags,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  questionIds: string[];
  tags: Tag[];
  onOpenChange: (open: boolean) => void;
  onSaved: (completed: boolean) => void;
}) {
  const { t, locale } = useLocale();
  const b = t.assessments.bank;
  const [tagIds, setTagIds] = useState<string[]>([]);
  const lock = useRef(false);
  const [processed, setProcessed] = useState(0);
  const [busy, setBusy] = useState(false);

  const options = tags.map((tag) => ({
    value: tag.id,
    label: resolveMultiLang(tag.nameI18n, locale),
  }));

  const handleSave = async () => {
    if (lock.current || !questionIds.length) return;
    lock.current = true;
    setProcessed(0);
    setBusy(true);
    let completed = false;
    try {
      for (const questionId of questionIds) {
        await api.patch(`/admin/questions/${questionId}`, { tagIds });
        setProcessed((count) => count + 1);
      }
      toast.success(b.bulkTagsSuccess(questionIds.length));
      setTagIds([]);
      onOpenChange(false);
      completed = true;

    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      lock.current = false;
      setBusy(false);
      onSaved(completed);
    }
  };

  const close = (next: boolean) => {
    if (lock.current) return;
    if (!next) setTagIds([]);
    onOpenChange(next);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
    >
      <DialogContent
        onEscapeKeyDown={(event) => { if (lock.current) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (lock.current) event.preventDefault(); }}
        closeLabel={t.common.admin.close}
        className="rounded-2xl sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{b.bulkTagsTitle(questionIds.length)}</DialogTitle>
          <DialogDescription>{b.bulkTagsHint}</DialogDescription>
        </DialogHeader>

        <MultiPicker
          label={b.columns.tags}
          options={options}
          value={tagIds}
          onChange={setTagIds}
          disabled={busy}
        />

        {busy && <ProgressLoading current={processed} total={questionIds.length} />}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => close(false)}
            className="rounded-xl"
          >
            {t.common.admin.cancel}
          </Button>
          <ButtonLoading type="button" loading={busy} loadingText={t.common.loading.saving} onClick={() => void handleSave()} className="rounded-xl">
            <TagIcon aria-hidden="true" className="size-4" />
            {t.common.admin.save}
          </ButtonLoading>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
