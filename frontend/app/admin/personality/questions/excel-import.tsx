"use client";

import { useRef, useState } from 'react';
import { Button, ButtonLoading } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { LoadingOverlay, ProgressLoading } from '@/components/ui/loading';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';
import { getLocalizedApiError } from '@/lib/api-error';
import { downloadBlob } from '@/lib/blob-utils';
import api from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';

type Row = { rowNumber: number; question: { code: string }; errors: string[] };
const endpoint = '/admin/personality/questions/import';

export function ExcelQuestionImport({ onImported }: { onImported: () => void }) {
  const { t } = useLocale();
  const s = t.personality;
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [rows, setRows] = useState<Row[]>([]);
  const lock = useRef(false);
  const [activeAction, setActiveAction] = useState<'preview' | 'commit' | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const busy = activeAction !== null;
  const [error, setError] = useState('');
  const labels: Record<string, string> = { code: s.code, trait: s.trait, prompt: s.prompt, duplicate: s.excelDuplicate };

  async function request(action: 'preview' | 'commit') {
    if (!file || lock.current) return;
    lock.current = true;
    setActiveAction(action);
    setProgress(null);
    setError('');
    const body = new FormData();
    body.append('file', file);
    try {
      const response = await api.post<{ rows: Row[] }>(endpoint + '/' + action, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: ({ loaded, total }) => {
          if (total && total > 0) setProgress(Math.round(loaded * 100 / total));
        },
      });
      if (action === 'preview') setRows(response.data.rows);
      else {
        setOpen(false);
        setRows([]);
        setFile(undefined);
        onImported();
      }
    } catch (err) {
      if (action === "preview") setRows([]);
      setError(
        getLocalizedApiError(err, t, {
          fallback: action === 'preview' ? s.excelInvalid : s.error,
          isCriticalNonIdempotent: action === 'commit',
        }),
      );
    } finally {
      lock.current = false;
      setActiveAction(null);
    }
  }

  const { pending: downloading, run: download } = useSafeMutation(async () => {
    setError('');
    try {
      const { data } = await api.get<Blob>(endpoint + '/template', { responseType: 'blob' });
      downloadBlob(data, 'personality-questions.xlsx');
    } catch (err) {
      setError(getLocalizedApiError(err, t, { fallback: s.error }));
    }
  });

  return <Dialog open={open} onOpenChange={(next) => {
    if (lock.current) return;
    setOpen(next);
    if (!next) { setRows([]); setFile(undefined); setError(''); }
  }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">{s.excel}</Button></DialogTrigger>
    <DialogContent onEscapeKeyDown={event => { if (lock.current) event.preventDefault(); }} onPointerDownOutside={event => { if (lock.current) event.preventDefault(); }} className="max-h-[85dvh] overflow-hidden">
      <LoadingOverlay
        open={activeAction === 'commit'}
        blocking
        label={t.common.loading.importing}
        description={
          <div className="space-y-3">
            <p>{t.common.loading.doNotClose}</p>
            <ProgressLoading
              value={progress}
              indeterminate={progress === 100}
              label={progress === 100 ? t.common.loading.processing : t.common.loading.uploading}
            />
          </div>
        }
      />
      <DialogHeader><DialogTitle>{s.excel}</DialogTitle><DialogDescription>{s.excelInstructions}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
        <div><ButtonLoading variant="outline" loading={downloading} disabled={busy} loadingText={t.common.loading.downloading}
   onClick={() => void download()}>{s.excelTemplate}</ButtonLoading></div>
        <Input type="file" accept=".xlsx" aria-label={s.excel} disabled={busy} onChange={(event) => {
          setFile(event.target.files?.[0]); setRows([]); setError('');
        }} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {activeAction === 'preview' && <ProgressLoading value={progress} indeterminate={progress === 100} label={progress === 100 ? t.common.loading.processing : t.common.loading.uploading} />}
        {rows.length > 0 && <ul className="max-h-56 overflow-y-auto text-sm">
          {rows.map(({ rowNumber, question, errors }) => <li className="border-b py-2" key={rowNumber}>
            {s.excelRow} {rowNumber} · {question.code}
            {errors.length > 0 && <span className="ml-2 text-destructive">{errors.map((key) => labels[key] ?? s.error).join(', ')}</span>}
          </li>)}
        </ul>}
      </div>
      <div className="flex flex-wrap gap-2">
        <ButtonLoading variant="outline" disabled={!file || busy} loading={activeAction === "preview"} loadingText={t.common.loading.processing}
   onClick={() => void request('preview')}>{s.preview}</ButtonLoading>
        <ButtonLoading disabled={busy || !rows.length || rows.some(({ errors }) => errors.length > 0)}
          loading={activeAction === "commit"}
          loadingText={t.common.loading.importing}
          onClick={() => void request('commit')}>{s.excel}</ButtonLoading>
      </div>
    </DialogContent>
  </Dialog>;
}
