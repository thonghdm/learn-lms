'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Bell, CheckCheck, CircleDot } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import {
  fetchLearnerNotifications,
  markAllLearnerNotificationsRead,
  markLearnerNotificationRead,
} from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type { LearnerNotificationItem } from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

type Filter = 'ALL' | 'UNREAD';

export function NotificationsCenterView() {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const [items, setItems] = useState<LearnerNotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await fetchLearnerNotifications());
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  const unreadCount = useMemo(() => items.filter((item) => !item.readAt).length, [items]);
  const visible = useMemo(
    () => (filter === 'UNREAD' ? items.filter((item) => !item.readAt) : items),
    [filter, items],
  );

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    try {
      await markLearnerNotificationRead(id);
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, readAt: nowIso } : item)));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    try {
      await markAllLearnerNotificationsRead();
      const nowIso = new Date().toISOString();
      setItems((prev) => prev.map((item) => (item.readAt ? item : { ...item, readAt: nowIso })));
    } finally {
      setMarkingAll(false);
    }
  };

  if (sessionStatus === 'loading' || loading) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-8 w-48' />
            <Skeleton className='mt-4 h-80 rounded-xl' />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState title={d.notifications.title} message={d.common.loadError} onRetry={load} retryLabel={d.common.retry} />
        </main>
      </LearningCenterShell>
    );
  }

  return (
    <LearningCenterShell unreadNotifications={unreadCount}>
      <main id='main-content' className='flex-1'>
        <div className='container-page space-y-6 py-7 sm:py-8'>
          <header className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
            <div className='space-y-1'>
              <h1 className='text-2xl font-bold tracking-tight text-foreground'>{d.notifications.title}</h1>
              <p className='text-sm text-muted-foreground'>{d.notifications.description}</p>
            </div>
            {unreadCount > 0 ? (
              <Button type='button' size='sm' variant='outline' disabled={markingAll} onClick={handleMarkAllRead}>
                <CheckCheck aria-hidden='true' className='size-4' />
                {d.notifications.markAllRead}
              </Button>
            ) : null}
          </header>

          <div className='flex items-center gap-1.5' role='group' aria-label={d.notifications.title}>
            {(
              [
                { value: 'ALL' as const, label: d.notifications.all, count: items.length },
                { value: 'UNREAD' as const, label: d.notifications.unreadTab, count: unreadCount },
              ]
            ).map((tab) => {
              const active = filter === tab.value;
              return (
                <button
                  key={tab.value}
                  type='button'
                  onClick={() => setFilter(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                      : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums',
                      active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <Card>
              <CardContent className='flex flex-col items-center gap-3 py-14 text-center'>
                <span className='flex size-12 items-center justify-center rounded-2xl bg-accent text-primary'>
                  <Bell aria-hidden='true' className='size-6' />
                </span>
                <p className='text-sm text-muted-foreground'>{d.notifications.none}</p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <div className='max-h-[42rem] divide-y overflow-y-auto pr-1'>
                {visible.map((item) => {
                  const isUnread = !item.readAt;
                  return (
                    <article
                      key={item.id}
                      className={cn(
                        'flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-start sm:justify-between',
                        isUnread ? 'bg-accent/35' : 'hover:bg-muted/35',
                      )}
                    >
                      <div className='min-w-0 space-y-1'>
                        <div className='flex flex-wrap items-center gap-2'>
                          {isUnread ? <CircleDot aria-hidden='true' className='size-3.5 shrink-0 text-primary' /> : null}
                          <h2 className='text-sm font-semibold text-foreground'>{item.subject}</h2>
                          <Badge variant={isUnread ? 'default' : 'outline'}>
                            {isUnread ? d.notifications.unreadLabel : d.notifications.readLabel}
                          </Badge>
                        </div>
                        <p className='text-sm leading-relaxed text-muted-foreground'>{item.message}</p>
                        <p className='text-xs text-muted-foreground'>
                          {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}
                        </p>
                      </div>
                      {isUnread ? (
                        <Button
                          type='button'
                          size='sm'
                          variant='ghost'
                          disabled={busyId === item.id}
                          onClick={() => handleMarkRead(item.id)}
                          className='shrink-0'
                        >
                          {d.notifications.markRead}
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </Card>
          )}
        </div>
      </main>
    </LearningCenterShell>
  );
}
