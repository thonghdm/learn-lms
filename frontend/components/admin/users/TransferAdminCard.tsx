'use client';
import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { performSignOut } from '@/lib/auth-client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmActionDialog } from '@/components/admin/shared/ConfirmActionDialog';
import { useAdminResource } from '@/hooks/useAdminResource';
import { useLocale } from '@/lib/i18n/use-locale';
import { classifyApiError, getLocalizedApiError } from '@/lib/api-error';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';
import { LoadingOverlay } from '@/components/ui/loading';
import api from '@/lib/api';
import type { EnterpriseUser } from '@/types/admin-org-rbac';

export function TransferAdminCard({ target }: { target: EnterpriseUser }) {
  const { data: session } = useSession();
  const { t } = useLocale();
  const c = t.common.admin,
    d = t.users;
  const actor = useAdminResource<EnterpriseUser>(
    session?.user.id ? `/admin/users/${session.user.id}` : null,
  );
  const [step, setStep] = useState(0);
  const [ambiguousError, setAmbiguousError] = useState('');
  const { pending, run: transfer } = useSafeMutation(async () => {
    await api.post(`/admin/users/${target.id}/transfer-admin`);
    toast.success(d.transferred);
    await performSignOut({ callbackUrl: '/auth/signin' });
  }, { keepPendingOnSuccess: true });
  const admin = actor.data?.role === 'admin' || actor.data?.roles.some(role => role.isSystemAdmin);
  if (!admin || !target.active || target.id === session?.user.id) return null;
  return (
    <Card className='border-destructive/30'>
      <LoadingOverlay open={pending} scope='fullscreen' blocking label={t.common.loading.confirming} className='z-[60]' />
      <CardHeader>
        <CardTitle className='text-destructive'>{d.danger}</CardTitle>
      </CardHeader>
      <CardContent className='space-y-4'>
        <p className='text-sm text-muted-foreground'>{d.transferHint}</p>
        {ambiguousError ? <p role='alert' className='text-sm text-destructive'>{ambiguousError}</p> : null}
        <Button type='button' variant='destructive' disabled={pending} onClick={() => { setAmbiguousError(''); setStep(1); }}>
          {d.transfer}
        </Button>
      </CardContent>
      <ConfirmActionDialog
        open={step === 1}
        onOpenChange={open => !open && setStep(current => (current === 1 ? 0 : current))}
        title={d.transferFirst}
        description={d.transferHint}
        confirmLabel={c.confirm}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          setStep(2);
        }}
      />
      <ConfirmActionDialog
        open={step === 2}
        onOpenChange={open => !open && !pending && setStep(0)}
        title={d.transferSecond}
        description={d.transferFinalHint}
        confirmLabel={c.confirm}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          try {
            await transfer();
          } catch (cause) {
            const message = getLocalizedApiError(cause, t, { isCriticalNonIdempotent: true });
            toast.error(message);
            if (classifyApiError(cause).isUncertainOutcome) {
              setAmbiguousError(message);
              return;
            }
            throw cause;
          }
        }}
      />
    </Card>
  );
}
