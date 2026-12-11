"use client";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { MultiLangInput } from "@/components/admin/shared/MultiLangInput";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button, ButtonLoading } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import type { Tag } from "@/types/admin-tags-media";

export function TagModal({
  tag,
  onClose,
  onSaved,
}: {
  tag?: Tag;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.common.admin,
    d = t.tags;
  const [name, setName] = useState(tag?.nameI18n ?? {});
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!Object.values(name).some((value) => value?.trim())) {
      setError(c.nameRequired);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      const payload = { nameI18n: name };
      if (tag) await api.patch(`/admin/tags/${tag.id}`, payload);
      else await api.post("/admin/tags", payload);
      toast.success(c.saved);
      onSaved();
      onClose();
    } catch (cause) {
      setError(
        isAxiosError(cause) && cause.response?.status === 409
          ? d.duplicate
          : enterpriseError(cause, t),
      );
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !busyLock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }}
        closeLabel={c.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>{tag ? d.editTitle : d.createTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={save} className="space-y-5">
          <fieldset disabled={busy}>
            <MultiLangInput
              id="tag-name"
              label={d.name}
              required
              value={name}
              onChange={setName}
              error={error}
            />
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {c.cancel}
            </Button>
            <ButtonLoading disabled={busy} loading={busy} loadingText={c.saving}>{c.save}</ButtonLoading>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
