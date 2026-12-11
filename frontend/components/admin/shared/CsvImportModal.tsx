'use client';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button, ButtonLoading } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { LoadingOverlay, ProgressLoading } from '@/components/ui/loading';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';
import { getLocalizedApiError } from '@/lib/api-error';
import api from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';
import type { ImportResult } from '@/types/admin-org-rbac';

export function CsvImportModal({
  endpoint,
  hint,
  onClose,
  onImported,
}: {
  endpoint: string;
  hint: string;
  onClose: () => void;
  onImported: () => void;
}) {
  const { t, intlTag } = useLocale();
  const c = t.common.admin;
  const [csv, setCsv] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const { pending: busy, run: importCsv } = useSafeMutation(async () => {
    setProgress(null);
    const { data } = await api.post<ImportResult>(endpoint, { csv }, {
      onUploadProgress: ({ loaded, total }) => {
        if (total && total > 0) setProgress(Math.round(loaded * 100 / total));
      },
    });
    setResult(data);
    onImported();
  });
  const submit = async () => {
    if (!csv.trim() || new Blob([csv]).size > 2000000) {
      setError(c.csvInvalid);
      return;
    }
    setError('');
    try {
      await importCsv();
    } catch (cause) {
      setError(getLocalizedApiError(cause, t, { isCriticalNonIdempotent: true }));
    }
  };
  return (
    <Dialog open onOpenChange={open => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={c.close}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busy) event.preventDefault(); }}
        className='admin-console-theme max-h-[90dvh] overflow-hidden sm:max-w-2xl'
      >
        <LoadingOverlay
          open={busy}
          blocking
          label={t.common.loading.importing}
          description={
            <div className="space-y-3">
              <p>{t.common.loading.doNotClose}</p>
              <ProgressLoading
                value={progress}
                label={progress === 100 ? t.common.loading.processing : t.common.loading.uploading}
                indeterminate={progress === 100}
              />
            </div>
          }
        />
        <DialogHeader>
          <DialogTitle>{c.importCsv}</DialogTitle>
          <DialogDescription>{c.importHint}</DialogDescription>
        </DialogHeader>
        <div className='min-h-0 flex-1 space-y-4 overflow-y-auto'>
          <p className='rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm text-sky-800'>
            {hint}
          </p>
          <div className='space-y-2'>
            <Label htmlFor='csv-file'>{c.csvFile}</Label>
            <Input
              id='csv-file'
              type='file'
              accept='.csv,text/csv'
              disabled={busy}
              onChange={async event => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 2000000) {
                  setError(c.csvInvalid);
                  return;
                }
                try {
                  setCsv(await file.text());
                  setResult(null);
                  setError('');
                } catch {
                  toast.error(c.csvInvalid);
                }
              }}
            />
          </div>
          <div className='space-y-2'>
            <Label htmlFor='csv-text'>{c.csvText}</Label>
            <textarea
              id='csv-text'
              rows={7}
              value={csv}
              disabled={busy}
              onChange={event => {
                setCsv(event.target.value);
                setResult(null);
              }}
              className='w-full rounded-lg border bg-background p-3 font-mono text-sm focus-visible:outline-2 focus-visible:outline-primary'
            />
          </div>
          {error ? (
            <p role='alert' className='text-sm text-destructive'>
              {error}
            </p>
          ) : null}
          {result ? (
            <div role='status' className='space-y-2 rounded-lg border p-3 text-sm'>
              <p>
                {c.importSuccess}: {(result.created ?? result.succeeded ?? 0).toLocaleString(intlTag)}{' '}
                · {c.importFailed}: {result.failed.toLocaleString(intlTag)}
              </p>
              <ul className='max-h-40 overflow-y-auto'>
                {result.results
                  .filter(row => !row.success)
                  .map(row => (
                    <li key={row.row}>
                      {c.row} {row.row.toLocaleString(intlTag)}: {c.importRowError}
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </div>
        <div className='flex justify-end gap-2'>
          <Button variant='outline' onClick={onClose} disabled={busy}>
            {c.close}
          </Button>
          <ButtonLoading
            onClick={() => void submit()}
            disabled={!csv.trim() || result !== null}
            loading={busy}
            loadingText={t.common.loading.importing}
          >
            {c.importSubmit}
          </ButtonLoading>
        </div>
      </DialogContent>
    </Dialog>
  );
}
