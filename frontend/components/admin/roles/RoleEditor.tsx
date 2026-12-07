'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { LockKeyhole } from 'lucide-react';
import { MultiLangInput } from '@/components/admin/shared/MultiLangInput';
import { TextField } from '@/components/admin/shared/EnterpriseUI';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PermissionMatrix } from './PermissionMatrix';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError } from '@/lib/admin-enterprise';
import api from '@/lib/api';
import type { EnterpriseRole, ModuleMatrix } from '@/types/admin-org-rbac';

export function RoleEditor({
  role,
  modules,
  nextLevel,
}: {
  role?: EnterpriseRole;
  modules: ModuleMatrix;
  nextLevel: number;
}) {
  const { t } = useLocale();
  const d = t.roles,
    c = t.common.admin;
  const router = useRouter();
  const [name, setName] = useState(role?.nameI18n ?? {});
  const [code, setCode] = useState(role?.code ?? '');
  const [permissions, setPermissions] = useState(role?.permissions ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = Boolean(role?.isSystemAdmin);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!Object.values(name).some(value => value?.trim())) {
      setError(c.nameRequired);
      return;
    }
    if (!code.trim()) {
      setError(c.required);
      return;
    }
    setBusy(true);
    try {
      if (role) await api.patch(`/admin/roles/${role.id}`, { nameI18n: name, permissions });
      else
        await api.post('/admin/roles', {
          code: code.trim(),
          nameI18n: name,
          level: nextLevel,
          permissions,
        });
      toast.success(c.saved);
      router.push('/admin/roles');
    } catch (cause) {
      setError(enterpriseError(cause, t));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={save} className='space-y-5'>
      {locked ? (
        <p className='flex items-center gap-2 rounded-xl border border-purple-100 bg-purple-50 p-4 text-sm text-purple-700'>
          <LockKeyhole aria-hidden className='size-4' />
          {d.locked}
        </p>
      ) : null}
      <fieldset disabled={locked || busy} className='space-y-5'>
        <Card>
          <CardContent className='space-y-5 p-5'>
            <MultiLangInput
              id='role-name'
              label={d.name}
              value={name}
              onChange={setName}
              required
            />
            <TextField
              id='role-code'
              label={d.code}
              value={code}
              readOnly={Boolean(role)}
              onChange={e => setCode(e.target.value)}
              required
            />
          </CardContent>
        </Card>
        <section className='space-y-3'>
          <h2 className='text-lg font-semibold'>{d.matrix}</h2>
          <PermissionMatrix
            modules={modules}
            value={permissions}
            onChange={setPermissions}
            locked={locked || busy}
          />
        </section>
      </fieldset>
      {error ? (
        <p role='alert' className='text-sm text-destructive'>
          {error}
        </p>
      ) : null}
      {!locked ? (
        <div className='flex justify-end'>
          <Button disabled={busy}>{busy ? c.saving : c.save}</Button>
        </div>
      ) : null}
    </form>
  );
}
