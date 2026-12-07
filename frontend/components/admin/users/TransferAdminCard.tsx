'use client';
import { useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmActionDialog } from '@/components/admin/shared/ConfirmActionDialog';
import { useAdminResource } from '@/hooks/useAdminResource';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError } from '@/lib/admin-enterprise';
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
  const admin = actor.data?.role === 'admin' || actor.data?.roles.some(role => role.isSystemAdmin);
  if (!admin || !target.active || target.id === session?.user.id) return null;
  return (
    <Card className='border-rose-200'>
      <CardHeader>
        <CardTitle className='text-rose-700'>{d.danger}</CardTitle>
      </CardHeader>
      <CardContent className='space-y-4'>
        <p className='text-sm text-muted-foreground'>{d.transferHint}</p>
        <Button type='button' variant='destructive' onClick={() => setStep(1)}>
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
        onOpenChange={open => !open && setStep(0)}
        title={d.transferSecond}
        description={d.transferFinalHint}
        confirmLabel={c.confirm}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          try {
            await api.post(`/admin/users/${target.id}/transfer-admin`);
            toast.success(d.transferred);
            await signOut({ callbackUrl: '/auth/signin' });
          } catch (cause) {
            toast.error(enterpriseError(cause, t));
            throw cause;
          }
        }}
      />
    </Card>
  );
}
