"use client";
import { useState } from "react";
import { Loader2, Tag as TagIcon } from "lucide-react";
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
  onSaved: () => void;
}) {
  const { t, locale } = useLocale();
  const b = t.assessments.bank;
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const options = tags.map((tag) => ({
    value: tag.id,
    label: resolveMultiLang(tag.nameI18n, locale),
  }));

  const handleSave = async () => {
    if (!questionIds.length) return;
    setBusy(true);
    try {
      for (const questionId of questionIds) {
        await api.patch(`/admin/questions/${questionId}`, { tagIds });
      }
      toast.success(b.bulkTagsSuccess(questionIds.length));
      setTagIds([]);
      onOpenChange(false);
      onSaved();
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
        if (busy) return;
        if (!next) setTagIds([]);
        onOpenChange(next);
      }}
    >
      <DialogContent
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
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="rounded-xl"
          >
            {busy ? (
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <TagIcon aria-hidden="true" className="size-4" />
            )}
            {busy ? t.common.admin.saving : t.common.admin.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
