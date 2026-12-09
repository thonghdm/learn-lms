'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Award, Play, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CourseCover } from '@/components/courses/course-cover';
import { Progress } from '@/components/ui/progress';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type { LearnerDashboard, LearnerDashboardStatus } from '@/types/learner-dashboard';
import { LearnerPagination } from './LearnerPagination';

type Filter = 'ALL' | LearnerDashboardStatus;

export function CourseHistoryCard({ dashboard }: { dashboard: LearnerDashboard }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const [filter, setFilter] = useState<Filter>('ALL');
  const [page, setPage] = useState(1);

  const counts = useMemo(() => {
    const items = dashboard.courseHistory;
    return {
      ALL: items.length,
      IN_PROGRESS: items.filter((c) => c.status === 'IN_PROGRESS').length,
      COMPLETED: items.filter((c) => c.status === 'COMPLETED').length,
      NOT_STARTED: items.filter((c) => c.status === 'NOT_STARTED').length,
    };
  }, [dashboard.courseHistory]);

  const filtered = useMemo(
    () => (filter === 'ALL' ? dashboard.courseHistory : dashboard.courseHistory.filter((course) => course.status === filter)),
    [dashboard.courseHistory, filter],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / 5));
  const currentPage = Math.min(page, totalPages);
  const courses = filtered.slice((currentPage - 1) * 5, currentPage * 5);

  const filters: { value: Filter; label: string; count: number }[] = [
    { value: 'ALL', label: d.courseHistory.all, count: counts.ALL },
    { value: 'IN_PROGRESS', label: d.courseHistory.inProgress, count: counts.IN_PROGRESS },
    { value: 'COMPLETED', label: d.courseHistory.completed, count: counts.COMPLETED },
    { value: 'NOT_STARTED', label: d.courseHistory.notStarted, count: counts.NOT_STARTED },
  ];

  const updateFilter = (next: Filter) => {
    setFilter(next);
    setPage(1);
  };

  return (
    <div id='course-history' className='scroll-mt-28'>
      <Card>
        <CardHeader className='space-y-3.5'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='space-y-0.5'>
              <CardTitle>{d.courseHistory.title}</CardTitle>
              <p className='text-sm text-muted-foreground'>{d.courseHistory.description}</p>
            </div>
            <Link
              href='/dashboard/courses'
              className='inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline'
            >
              {d.courseHistory.goToPage}
              <ArrowRight aria-hidden='true' className='size-3.5' />
            </Link>
          </div>
          <div className='flex flex-wrap items-center gap-1.5' role='group' aria-label={d.courseHistory.title}>
            {filters.map(({ value, label, count }) => {
              const active = filter === value;
              return (
                <button
                  key={value}
                  type='button'
                  onClick={() => updateFilter(value)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all',
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border/80 bg-background/60 text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  <span>{label}</span>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums',
                      active
                        ? 'bg-primary-foreground/20 text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent>
          {courses.length === 0 ? (
            <div className='rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground'>
              {d.courseHistory.empty}
            </div>
          ) : (
            <div className='max-h-[34rem] divide-y overflow-y-auto rounded-xl border bg-background/40'>
              {courses.map((course) => (
                <CourseHistoryRow key={course.courseId} course={course} />
              ))}
            </div>
          )}
          <LearnerPagination page={currentPage} totalPages={totalPages} onPageChange={setPage} ariaLabel={d.courseHistory.pagination} />
        </CardContent>
      </Card>
    </div>
  );
}

function CourseHistoryRow({ course }: { course: LearnerDashboard['courseHistory'][number] }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const completed = course.status === 'COMPLETED';
  const href = course.nextLessonId && !completed ? `/courses/${course.courseId}/lessons/${course.nextLessonId}` : `/courses/${course.courseId}`;
  const statusLabel =
    course.status === 'COMPLETED'
      ? d.common.statusCompleted
      : course.status === 'IN_PROGRESS'
        ? d.common.statusInProgress
        : d.common.statusNotStarted;

  return (
    <article className='flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center'>
      <CourseCover src={course.imageUrl} title={course.title} alt='' className='aspect-[4/3] w-16 shrink-0 rounded-lg' />
      <div className='min-w-0 flex-1 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h3 className='truncate text-sm font-semibold text-foreground'>{course.title}</h3>
          <Badge variant={completed ? 'success' : 'outline'} className='shrink-0'>
            {statusLabel}
          </Badge>
        </div>
        <div className='flex items-center gap-3'>
          <Progress value={course.progress} aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`} className='h-1.5 flex-1' />
          <span className='w-9 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground'>
            {course.progress}%
          </span>
        </div>
        <p className='text-xs text-muted-foreground'>
          {d.courseHistory.lessons(course.completedLessonCount, course.lessonCount)}
        </p>
      </div>
      <div className='flex shrink-0 items-center justify-end gap-1.5 sm:w-36'>
        {completed ? (
          <Button asChild size='icon-sm' variant='outline' title={d.courseHistory.certificate}>
            <Link href={`/courses/${course.courseId}/certificate`} aria-label={`${d.courseHistory.certificate}: ${course.title}`}>
              <Award aria-hidden='true' className='size-4 text-success' />
            </Link>
          </Button>
        ) : null}
        <Button asChild size='sm' variant={completed ? 'outline' : 'secondary'} className='w-24 justify-center'>
          <Link href={href}>
            {completed ? <RotateCcw aria-hidden='true' className='size-3.5' /> : <Play aria-hidden='true' className='size-3.5' />}
            <span>{completed ? d.courseHistory.review : course.progress ? d.courseHistory.continue : d.courseHistory.start}</span>
          </Link>
        </Button>
      </div>
    </article>
  );
}
