'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ClipboardCheck, Clock3, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type { AssessmentStatus } from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';
import { LearnerPagination } from './LearnerPagination';
import { useLearnerDashboard } from './useLearnerDashboard';

type Filter = 'ALL' | AssessmentStatus;
const PAGE_SIZE = 10;

export function AssessmentsCenterView() {
  const { dashboard, loading, error, reload } = useLearnerDashboard();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const items = dashboard?.assessments ?? [];
    return {
      ALL: items.length,
      NOT_STARTED: items.filter((a) => a.status === 'NOT_STARTED').length,
      SCHEDULED: items.filter((a) => a.status === 'SCHEDULED').length,
      PASSED: items.filter((a) => a.status === 'PASSED').length,
      FAILED: items.filter((a) => a.status === 'FAILED').length,
    };
  }, [dashboard]);

  const filtered = useMemo(() => {
    const items = dashboard?.assessments ?? [];
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'ALL' && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.courseTitle?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [dashboard, filter, query]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  if (loading) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-8 w-56' />
            <Skeleton className='mt-4 h-96 rounded-xl' />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error || !dashboard) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState title={d.assessments.title} message={d.common.loadError} onRetry={reload} retryLabel={d.common.retry} />
        </main>
      </LearningCenterShell>
    );
  }

  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: 'ALL', label: d.assessments.all, count: counts.ALL },
    { value: 'NOT_STARTED', label: d.assessments.notStarted, count: counts.NOT_STARTED },
    { value: 'SCHEDULED', label: d.assessments.scheduled, count: counts.SCHEDULED },
    { value: 'PASSED', label: d.assessments.passed, count: counts.PASSED },
    { value: 'FAILED', label: d.assessments.failed, count: counts.FAILED },
  ];

  return (
    <LearningCenterShell unreadNotifications={dashboard.unreadNotifications}>
      <main id='main-content' className='flex-1'>
        <div className='container-page space-y-6 py-7 sm:py-8'>
          <header className='space-y-1'>
            <h1 className='text-2xl font-bold tracking-tight text-foreground'>{d.assessments.title}</h1>
            <p className='text-sm text-muted-foreground'>{d.assessments.description}</p>
          </header>

          <div className='flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between'>
            <div className='flex flex-wrap items-center gap-1.5' role='group' aria-label={d.assessments.title}>
              {tabs.map((tab) => {
                const active = filter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type='button'
                    onClick={() => { setFilter(tab.value); setPage(1); }}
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
            <div className='relative w-full sm:w-72'>
              <Search aria-hidden='true' className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder={d.assessments.searchPlaceholder}
                className='h-9 bg-card pl-9'
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <Card className='rounded-2xl'>
              <CardContent className='py-14 text-center text-sm text-muted-foreground'>
                {d.assessments.empty}
              </CardContent>
            </Card>
          ) : (
            <Card className='overflow-hidden rounded-2xl'>
              <div className='divide-y'>
                {visible.map((assessment) => {
                  const status =
                    assessment.status === 'PASSED'
                      ? { label: d.assessments.passed, variant: 'success' as const }
                      : assessment.status === 'FAILED'
                        ? { label: d.assessments.failed, variant: 'destructive' as const }
                        : assessment.status === 'SCHEDULED'
                          ? { label: d.assessments.scheduled, variant: 'secondary' as const }
                          : assessment.status === 'IN_PROGRESS'
                            ? { label: d.assessments.inProgress, variant: 'warning' as const }
                            : { label: d.assessments.notStarted, variant: 'outline' as const };
                  return (
                    <article
                      key={assessment.id}
                      className='grid gap-3 px-5 py-4 transition-colors hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center'
                    >
                      <div className='flex min-w-0 items-start gap-3'>
                        <span className='mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary'>
                          <ClipboardCheck aria-hidden='true' className='size-4' />
                        </span>
                        <div className='min-w-0 space-y-1'>
                          <div className='flex flex-wrap items-center gap-2'>
                            <h2 className='truncate text-sm font-semibold text-foreground'>{assessment.title}</h2>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </div>
                          <p className='truncate text-xs text-muted-foreground'>
                            {assessment.courseTitle ?? d.common.course}
                          </p>
                          <div className='flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground'>
                            {assessment.bestScore !== null ? <span>{d.assessments.score(assessment.bestScore)}</span> : null}
                            {assessment.graded ? <span>{d.assessments.passScore(assessment.passScore)}</span> : null}
                            {assessment.availableFrom ? (
                              <span>
                                <Clock3 aria-hidden='true' className='mr-1 inline size-3.5' />
                                {d.assessments.available}: {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(new Date(assessment.availableFrom))}
                              </span>
                            ) : null}
                            {assessment.dueAt ? (
                              <span>
                                {d.assessments.due}: {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(new Date(assessment.dueAt))}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>
                      {assessment.courseId ? (
                        <Button asChild size='sm' variant='outline' className='shrink-0'>
                          <Link href={`/courses/${assessment.courseId}`}>
                            {d.assessments.openCourse}
                            <ArrowUpRight aria-hidden='true' className='size-4' />
                          </Link>
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            </Card>
          )}
          <LearnerPagination
            page={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            ariaLabel={d.assessments.pagination}
          />
        </div>
      </main>
    </LearningCenterShell>
  );
}
