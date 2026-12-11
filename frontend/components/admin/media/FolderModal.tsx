'use client';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLoading } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TextField } from '@/components/admin/shared/EnterpriseUI';
import { useLocale } from '@/lib/i18n/use-locale';
import { mediaError } from '@/lib/admin-media';
import api from '@/lib/api';
import type { MediaFolder } from '@/types/admin-tags-media';

export function FolderModal({
  folder,
  parentId,
  onClose,
  onSaved,
}: {
  folder?: MediaFolder;
  parentId: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.common.admin,
    d = t.media;
  const [name, setName] = useState(folder?.name ?? '');
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setError(c.required);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    setError('');
    try {
      if (folder)
        await api.patch(`/admin/media/folders/${folder.id}`, {
          name: name.trim(),
        });
      else await api.post('/admin/media/folders', { name: name.trim(), parentId });
      toast.success(c.saved);
      onSaved();
      onClose();
    } catch (cause) {
      setError(mediaError(cause, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={open => !open && !busyLock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }} closeLabel={c.close} className='admin-console-theme'>
        <DialogHeader>
          <DialogTitle>{folder ? d.renameFolder : d.newFolder}</DialogTitle>
          <DialogDescription>{d.folderHint}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={save} className='space-y-4'>
          <fieldset disabled={busy} className="contents">
          <TextField
            id='media-folder-name'
            label={d.folderName}
            value={name}
            maxLength={200}
            disabled={busy}
            onChange={e => setName(e.target.value)}
            autoFocus
          />
          {error ? (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          ) : null}
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' disabled={busy} onClick={onClose}>
              {c.cancel}
            </Button>
            <ButtonLoading disabled={busy} loading={busy} loadingText={c.saving}>{c.save}</ButtonLoading>
          </div>
        </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
