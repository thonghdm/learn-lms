'use client';
import { useSiteSettings } from '@/lib/site-settings-context';
import { Card, CardContent } from '@/components/ui/card';
import { useLocale } from '@/lib/i18n/use-locale';
import type { UsersResponse } from '@/types/admin-org-rbac';

export function AccountStats({ quota, mbti }: Pick<UsersResponse, 'quota' | 'mbti'>) {
  const { t, intlTag } = useLocale();
  const { settings } = useSiteSettings();
  const d = t.users;
  const format = (n: number) => n.toLocaleString(intlTag);
  const total = mbti.extrovertCount + mbti.introvertCount;
  const ratio = total ? (mbti.extrovertCount / total) * 100 : 0;
  const full = quota.used >= quota.limit;
  return (
    <div className='grid gap-4 md:grid-cols-2'>
      <Card className={full ? 'border-destructive/30 bg-destructive-soft' : ''}>
        <CardContent className='space-y-3 p-5'>
          <h2 className='text-sm font-medium text-muted-foreground'>{d.quota}</h2>
          <p className={`text-3xl font-semibold tabular-nums ${full ? 'text-destructive' : ''}`}>
            {format(quota.used)}{' '}
            <span className='text-lg font-normal text-muted-foreground'>
              / {format(quota.limit)}
            </span>
          </p>
          <div className='flex flex-wrap gap-x-5 gap-y-1 text-sm'>
            <span>
              {d.activeCount}: {format(quota.activeCount)}
            </span>
            <span>
              {d.suspendedCount}: {format(quota.suspendedCount)}
            </span>
          </div>
          <p
            className={`text-xs ${full ? 'text-destructive' : 'text-muted-foreground'}`}
            role={full ? 'alert' : undefined}
          >
            {full ? d.quotaFull : d.quotaHint}
          </p>
        </CardContent>
      </Card>
      {settings.mbtiEnabled ? (
      <Card>
        <CardContent className='space-y-3 p-5'>
          <h2 className='text-sm font-medium text-muted-foreground'>{d.mbti}</h2>
          <p className='text-sm'>
            {d.tested}: <strong className='tabular-nums'>{format(mbti.tested)}</strong> ·{' '}
            {d.untested}: <strong className='tabular-nums'>{format(mbti.untested)}</strong>
          </p>
          <div
            role='img'
            aria-label={`${d.extrovert}: ${format(mbti.extrovertCount)}, ${d.introvert}: ${format(mbti.introvertCount)}`}
            className='flex h-3 overflow-hidden rounded-full bg-muted'
          >
            <div className='bg-info' style={{ width: `${ratio}%` }} />
            <div className='bg-primary/60' style={{ width: `${total ? 100 - ratio : 0}%` }} />
          </div>
          <div className='flex flex-wrap justify-between gap-2 text-xs text-muted-foreground'>
            <span>
              {d.extrovert}: {format(mbti.extrovertCount)}
            </span>
            <span>
              {d.introvert}: {format(mbti.introvertCount)}
            </span>
          </div>
        </CardContent>
      </Card>
      ) : null}
    </div>
  );
}
