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
import { EnterpriseState, TextField } from '@/components/admin/shared/EnterpriseUI';
import { UserBasicFields } from './UserBasicFields';
import { userDraft, userPayload } from './user-form';
import { useAdminResource } from '@/hooks/useAdminResource';
import { enterpriseError, flattenUnits } from '@/lib/admin-enterprise';
import { useLocale } from '@/lib/i18n/use-locale';
import api from '@/lib/api';
import type { OrgUnitsResponse, RolesResponse } from '@/types/admin-org-rbac';

export function CreateAccountModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.common.admin,
    d = t.users;
  const units = useAdminResource<OrgUnitsResponse>('/admin/org-units?pageSize=100');
  const roles = useAdminResource<RolesResponse>('/admin/roles');
  const [form, setForm] = useState(userDraft);
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.username.trim()) {
      setError(c.required);
      return;
    }
    if (form.password.length < 8 || form.password.length > 72) {
      setError(c.passwordInvalid);
      return;
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError(c.emailInvalid);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      await api.post('/admin/users', userPayload(form, true));
      toast.success(c.saved);
      onSaved();
      onClose();
    } catch (cause) {
      setError(enterpriseError(cause, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={open => !open && !busyLock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }}
        closeLabel={c.close}
        className='admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl'
      >
        <DialogHeader>
          <DialogTitle>{d.createTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <EnterpriseState
          skeletonVariant="form"
          loading={units.loading || roles.loading}
          error={units.error || roles.error}
          retry={() => {
            units.reload();
            roles.reload();
          }}
        >
          <form noValidate onSubmit={save} className='space-y-5'>
            <fieldset disabled={busy} className='space-y-5'>
              <div className='grid gap-4 sm:grid-cols-2'>
                <TextField
                  id='create-username'
                  label={d.username}
                  required
                  value={form.username}
                  onChange={e => setForm({ ...form, username: e.target.value })}
                />
                <TextField
                  id='create-password'
                  label={d.password}
                  type='password'
                  autoComplete='new-password'
                  required
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <UserBasicFields
                value={form}
                onChange={setForm}
                units={flattenUnits(units.data?.tree ?? [])}
                roles={roles.data?.items ?? []}
              />
            </fieldset>
            {error ? (
              <p role='alert' className='text-sm text-destructive'>
                {error}
              </p>
            ) : null}
            <div className='flex justify-end gap-2'>
              <Button type='button' variant='outline' disabled={busy} onClick={onClose}>
                {c.cancel}
              </Button>
              <ButtonLoading disabled={busy} loading={busy} loadingText={c.saving}>{d.add}</ButtonLoading>
            </div>
          </form>
        </EnterpriseState>
      </DialogContent>
    </Dialog>
  );
}
