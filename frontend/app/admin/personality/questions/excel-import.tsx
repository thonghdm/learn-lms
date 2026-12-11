"use client";

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const labels: Record<string, string> = { code: s.code, trait: s.trait, prompt: s.prompt, duplicate: s.excelDuplicate };

  async function request(action: 'preview' | 'commit') {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    const body = new FormData();
    body.append('file', file);
    try {
      const response = await api.post<{ rows: Row[] }>(endpoint + '/' + action, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (action === 'preview') setRows(response.data.rows);
      else {
        setOpen(false);
        setRows([]);
        setFile(undefined);
        onImported();
      }
    } catch {
      setRows([]);
      setError(action === 'preview' ? s.excelInvalid : s.error);
    } finally { setBusy(false); }
  }

  async function download() {
    setError('');
    try {
      const { data } = await api.get<Blob>(endpoint + '/template', { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'personality-questions.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError(s.error); }
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (busy) return;
    setOpen(next);
    if (!next) { setRows([]); setFile(undefined); setError(''); }
  }}>
    <DialogTrigger asChild><Button size="sm" variant="outline">{s.excel}</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{s.excel}</DialogTitle><DialogDescription>{s.excelInstructions}</DialogDescription></DialogHeader>
      <div><Button variant="outline" onClick={() => void download()}>{s.excelTemplate}</Button></div>
      <Input type="file" accept=".xlsx" aria-label={s.excel} disabled={busy} onChange={(event) => {
        setFile(event.target.files?.[0]); setRows([]); setError('');
      }} />
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">{s.loading}</p>}
      {rows.length > 0 && <ul className="max-h-56 overflow-y-auto text-sm">
        {rows.map(({ rowNumber, question, errors }) => <li className="border-b py-2" key={rowNumber}>
          {s.excelRow} {rowNumber} · {question.code}
          {errors.length > 0 && <span className="ml-2 text-destructive">{errors.map((key) => labels[key] ?? s.error).join(', ')}</span>}
        </li>)}
      </ul>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={!file || busy} onClick={() => void request('preview')}>{s.preview}</Button>
        <Button disabled={busy || !rows.length || rows.some(({ errors }) => errors.length > 0)}
          onClick={() => void request('commit')}>{s.excel}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
