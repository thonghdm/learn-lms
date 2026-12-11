'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button, ButtonLoading } from '@/components/ui/button';
import { TextField } from '@/components/admin/shared/EnterpriseUI';
import { UserBasicFields } from './UserBasicFields';
import { TransferAdminCard } from './TransferAdminCard';
import { userDraft, userPayload } from './user-form';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError } from '@/lib/admin-enterprise';
import api from '@/lib/api';
import type { EnterpriseRole, EnterpriseUser, OrgUnit } from '@/types/admin-org-rbac';

export function UserProfileEditor({
  user,
  units,
  roles,
  onSaved,
}: {
  user: EnterpriseUser;
  units: OrgUnit[];
  roles: EnterpriseRole[];
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.common.admin,
    d = t.users;
  const [form, setForm] = useState(() => userDraft(user));
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!form.roleIds.length) {
      setError(d.roleRequired);
      return;
    }
    if (!form.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      setError(c.emailInvalid);
      return;
    }
    if (form.password && (form.password.length < 8 || form.password.length > 72)) {
      setError(c.passwordInvalid);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      const payload = userPayload(form, false);
      const rolesChanged =
        form.roleIds.length !== user.roles.length ||
        user.roles.some(role => !form.roleIds.includes(role.id));
      if (!rolesChanged) payload.roleIds = undefined;
      else if (user.role === 'instructor') payload.role = 'instructor';
      await api.patch(`/admin/users/${user.id}`, payload);
      toast.success(c.saved);
      onSaved();
    } catch (cause) {
      setError(enterpriseError(cause, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className='space-y-6'>
      <form noValidate onSubmit={save} className='space-y-6'>
        <fieldset disabled={busy} className='space-y-6'>
          <Card>
            <CardHeader>
              <CardTitle>{d.basic}</CardTitle>
            </CardHeader>
            <CardContent>
              <UserBasicFields value={form} onChange={setForm} units={units} roles={roles} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{d.credentials}</CardTitle>
            </CardHeader>
            <CardContent className='grid gap-4 sm:grid-cols-2'>
              <div className='space-y-2'>
                <TextField
                  id='profile-username'
                  label={d.username}
                  value={form.username}
                  readOnly
                />
                <p className='text-xs text-muted-foreground'>{d.usernameHint}</p>
              </div>
              <div className='space-y-2'>
                <TextField
                  id='profile-password'
                  label={d.newPassword}
                  type='password'
                  autoComplete='new-password'
                  value={form.password}
                  onChange={e => setForm({ ...form, password: e.target.value })}
                />
                <p className='text-xs text-muted-foreground'>{d.passwordHint}</p>
              </div>
            </CardContent>
          </Card>
        </fieldset>
        {error ? (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        ) : null}
        <div className='flex justify-end gap-2'>
          <Button asChild variant='outline'>
            <Link href='/admin/users'>{c.cancel}</Link>
          </Button>
          <ButtonLoading disabled={busy} loading={busy} loadingText={c.saving}>{c.save}</ButtonLoading>
        </div>
      </form>
      <TransferAdminCard target={user} />
    </div>
  );
}
