'use client';

import { CardFooterAction, InteractiveCard } from "@/components/ui/interactive";
import { useLocale } from '@/lib/i18n/use-locale';
import { getLocalizedApiError } from '@/lib/api-error';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { Building2, LogIn } from 'lucide-react';
import { toast } from 'sonner';
import { MainNav } from '@/components/layout/main-nav';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLoading } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { SelectField } from '@/components/ui/select-field';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { InlineLoading } from '@/components/ui/loading';
import { FormAlert } from '@/components/ui/form-alert';
import {
  control,
  fieldLabel,
  learningModes,
  Organization,
  organizationRequest,
  panel,
} from '@/lib/organizations';

export default function OrganizationsPage() {
  const { data: session, status } = useSession();
  const { t } = useLocale();
  const d = t.organizationWorkspace;
  const token = status === 'authenticated' ? session?.accessToken : undefined;
  const resource = useAsyncResource(
    (signal) => organizationRequest<Organization[]>(token!, '', 'GET', undefined, signal),
    [token],
    { enabled: Boolean(token), preserveDataOnError: true },
  );
  const moduleLabels: Record<string, string> = { teams: d.teams, assessments: d.assessments, certifications: d.certifications, reminders: d.reminders, reports: d.reports };
  const organizations = resource.data ?? [];
  const create = useSafeMutation(async (form: HTMLFormElement) => {
    if (!token) return;
    await organizationRequest(token, '', 'POST', Object.fromEntries(new FormData(form)));
    form.reset();
    toast.success(t.organizationWorkspace.created);
    resource.reload();
  });

  return (
    <div className='flex flex-1 flex-col'>
      <MainNav />
      <main id='main-content' className='container-page flex-1 space-y-8 py-10 sm:py-12'>
        <header className='page-header'>
          <div className='space-y-2'>
            <p className='text-xs font-semibold text-muted-foreground'>{d.spaces}</p>
            <h1 className='page-title'>{d.title}</h1>
            <p className='page-description'>
              {d.intro}
            </p>
          </div>
        </header>

        {status === 'unauthenticated' ? (
          <EmptyState
            icon={LogIn}
            title={d.listSignIn}
            description={d.listHint}
            action={
              <Button asChild>
                <Link href='/auth/signin?callbackUrl=/organizations'>{t.teamCenter.signIn}</Link>
              </Button>
            }
          />
        ) : (
          <>
            {status === 'loading' || resource.isInitialLoading ? (
              <LoadingRegion label={t.common.loading.section} className='grid gap-4 md:grid-cols-2 lg:grid-cols-3'>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className={panel}>
                    <div className='flex items-center justify-between'>
                      <Skeleton className='size-9' />
                      <Skeleton className='h-5 w-20' />
                    </div>
                    <Skeleton className='h-6 w-2/3' />
                    <Skeleton className='h-4 w-1/2' />
                    <Skeleton className='h-4 w-3/4' />
                  </div>
                ))}
              </LoadingRegion>
            ) : !token ? (
              <ErrorState message={t.common.admin.unauthorized} />
            ) : resource.error ? (
              <ErrorState message={getLocalizedApiError(resource.error, t)} onRetry={resource.reload} />
            ) : organizations.length === 0 ? (
              <EmptyState
                icon={Building2}
                title={d.empty}
                description={d.emptyHint}
                action={
                  <Button asChild variant='outline'>
                    <Link href='/courses'>{d.browse}</Link>
                  </Button>
                }
              />
            ) : (
              <>
                <InlineLoading active={resource.isRefreshing} />
                <ul className='grid gap-4 md:grid-cols-2 lg:grid-cols-3'>
                {organizations.map((org) => (
                  <li key={org.id}>
                    <InteractiveCard asChild>
                      <Link
                        href={`/organizations/${org.id}`}
                        className={`${panel} flex h-full flex-col`}
                      >
                        <div className='flex items-center justify-between gap-3'>
                          <span className='flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
                            <Building2 aria-hidden='true' className='size-4' />
                          </span>
                          <Badge variant='secondary' className='capitalize'>
                            {org.mode === 'academic' ? d.academic : d.professional}
                          </Badge>
                        </div>
                        <div className='space-y-1'>
                          <h2 className='text-lg font-semibold'>{org.name}</h2>
                          <p className='text-sm capitalize text-muted-foreground'>
                            {org.role} · {org.timezone}
                          </p>
                        </div>
                        <p className='flex-1 text-sm text-muted-foreground'>
                          {d.courses}{org.modules.length ? ` · ${org.modules.map((m) => moduleLabels[m] ?? m).join(' · ')}` : ''}
                        </p>
                        <CardFooterAction label={d.workspace} />
                      </Link>
                    </InteractiveCard>
                  </li>
                ))}
              </ul>
              </>
            )}

            {resource.backgroundError ? <ErrorState message={getLocalizedApiError(resource.backgroundError, t)} onRetry={resource.reload} /> : null}
            {token && session?.user.role === 'admin' && (
              <form
                className={`${panel} max-w-xl`}
                aria-labelledby='create-org-heading'
                onSubmit={(event) => {
                  event.preventDefault();
                  void create.run(event.currentTarget).catch(() => undefined);
                }}
              >
                <div className='space-y-1'>
                  <h2 id='create-org-heading' className='text-lg font-semibold'>
                    {d.createTitle}
                  </h2>
                  <p className='text-sm text-muted-foreground'>
                    {d.createHint}
                  </p>
                </div>
                <FormAlert message={create.error ? getLocalizedApiError(create.error, t) : null} />
                <label className={fieldLabel}>
                  {d.name}
                  <input className={control} disabled={create.pending} name='name' required maxLength={120} />
                </label>
                <div className='grid gap-4 sm:grid-cols-2'>
                  <SelectField label={d.mode} name='mode' defaultValue='professional' options={learningModes.map(({ value }) => ({ value, label: value === 'academic' ? d.academic : d.professional }))} disabled={create.pending} />
                  <label className={fieldLabel}>
                    {d.timezone}
                    <input
                      className={control} disabled={create.pending}
                      name='timezone'
                      defaultValue={Intl.DateTimeFormat().resolvedOptions().timeZone}
                      required
                    />
                  </label>
                </div>
                <label className={fieldLabel}>
                  {d.adminEmail}
                  <input className={control} disabled={create.pending} name='adminEmail' type='email' autoComplete='off' required />
                </label>
                <ButtonLoading loading={create.pending} loadingText={t.common.loading.saving}>
                  {d.create}
                </ButtonLoading>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
