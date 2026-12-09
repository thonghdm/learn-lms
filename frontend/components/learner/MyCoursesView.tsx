'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { ArrowRight, Award, BookOpen, Layers, LayoutGrid, List, Play, RotateCcw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Progress } from '@/components/ui/progress';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { CourseCover } from '@/components/courses/course-cover';
import { fetchLearnerMyCourses } from '@/lib/api';
import { stripHtmlToText } from '@/lib/html-text';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type {
  LearnerDashboardStatus,
  LearnerMyCourseItem,
  LearnerMyCoursesResponse,
  LearnerMyProgramItem,
} from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

type Kind = 'program' | 'course';
type Filter = 'ALL' | LearnerDashboardStatus;
type ViewMode = 'grid' | 'list';

export function MyCoursesView() {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const [kind, setKind] = useState<Kind>('course');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);

  const [data, setData] = useState<LearnerMyCoursesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const response = await fetchLearnerMyCourses({
        kind,
        status: filter,
        q: debouncedQuery || undefined,
        page,
        pageSize,
      });
      setData(response);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [kind, filter, debouncedQuery, page, pageSize]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? {
    ALL: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    NOT_STARTED: 0,
    coursesTotal: 0,
    programsTotal: 0,
  };

  if (sessionStatus === 'loading' || (loading && !data)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-8 w-56' />
            <div className='mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className='h-72 rounded-2xl' />
              ))}
            </div>
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState title={d.nav.courses} message={d.common.loadError} onRetry={load} retryLabel={d.common.retry} />
        </main>
      </LearningCenterShell>
    );
  }

  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: 'ALL', label: d.courseHistory.all, count: counts.ALL },
    { value: 'IN_PROGRESS', label: d.courseHistory.inProgress, count: counts.IN_PROGRESS },
    { value: 'COMPLETED', label: d.courseHistory.completed, count: counts.COMPLETED },
    { value: 'NOT_STARTED', label: d.courseHistory.notStarted, count: counts.NOT_STARTED },
  ];

  return (
    <LearningCenterShell unreadNotifications={0}>
      <main id='main-content' className='flex-1'>
        <div className='container-page space-y-5 py-7 sm:py-8'>
          <header className='space-y-1'>
            <h1 className='text-2xl font-bold tracking-tight text-foreground'>{d.nav.courses}</h1>
            <p className='text-sm text-muted-foreground'>{d.courseHistory.description}</p>
          </header>

          {/* Row 1: Status Filter Pills */}
          <div className='flex flex-wrap items-center gap-1.5' role='group' aria-label={d.nav.courses}>
            {tabs.map((tab) => {
              const active = filter === tab.value;
              return (
                <button
                  key={tab.value}
                  type='button'
                  onClick={() => {
                    setFilter(tab.value);
                    setPage(1);
                  }}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-all',
                    active
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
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

          {/* Row 2: Kind Switcher (Lộ trình / Khóa học) + Search + View Switcher */}
          <div className='flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <div className='inline-flex w-fit items-center gap-1 rounded-lg border bg-card p-1'>
              <button
                type='button'
                onClick={() => {
                  setKind('program');
                  setFilter('ALL');
                  setPage(1);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  kind === 'program'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Layers aria-hidden='true' className='size-3.5' />
                <span>{c.programsTab}</span>
                <span className='tabular-nums opacity-75'>({counts.programsTotal})</span>
              </button>
              <button
                type='button'
                onClick={() => {
                  setKind('course');
                  setFilter('ALL');
                  setPage(1);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  kind === 'course'
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <BookOpen aria-hidden='true' className='size-3.5' />
                <span>{c.coursesTab}</span>
                <span className='tabular-nums opacity-75'>({counts.coursesTotal})</span>
              </button>
            </div>

            <div className='flex items-center gap-2'>
              <div className='relative w-full sm:w-64'>
                <Search aria-hidden='true' className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder={d.courseHistory.searchPlaceholder}
                  className='h-9 bg-card pl-9'
                />
              </div>
              <div className='flex shrink-0 rounded-lg border bg-card p-0.5'>
                <Button
                  type='button'
                  size='icon-sm'
                  variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                  onClick={() => setViewMode('list')}
                  aria-label={d.courseHistory.viewList}
                >
                  <List aria-hidden='true' className='size-4' />
                </Button>
                <Button
                  type='button'
                  size='icon-sm'
                  variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                  onClick={() => setViewMode('grid')}
                  aria-label={d.courseHistory.viewGrid}
                >
                  <LayoutGrid aria-hidden='true' className='size-4' />
                </Button>
              </div>
            </div>
          </div>

          {/* Content Grid / List (BE Paginated) */}
          {items.length === 0 ? (
            <Card className='rounded-2xl'>
              <CardContent className='flex flex-col items-center gap-3 py-16 text-center'>
                <span className='flex size-12 items-center justify-center rounded-2xl bg-accent text-primary'>
                  {kind === 'program' ? (
                    <Layers aria-hidden='true' className='size-6' />
                  ) : (
                    <BookOpen aria-hidden='true' className='size-6' />
                  )}
                </span>
                <p className='text-sm text-muted-foreground'>{d.courseHistory.empty}</p>
              </CardContent>
            </Card>
          ) : viewMode === 'grid' ? (
            <div className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', loading && 'opacity-60')}>
              {items.map((item) =>
                item.kind === 'program' ? (
                  <ProgramGridCard key={item.programId} program={item} />
                ) : (
                  <CourseGridCard key={item.courseId} course={item} />
                ),
              )}
            </div>
          ) : (
            <Card className={cn('overflow-hidden rounded-2xl transition-opacity', loading && 'opacity-60')}>
              <div className='divide-y'>
                {items.map((item) =>
                  item.kind === 'program' ? (
                    <ProgramListRow key={item.programId} program={item} />
                  ) : (
                    <CourseListRow key={item.courseId} course={item} />
                  ),
                )}
              </div>
            </Card>
          )}

          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pageSize}
            itemCount={items.length}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            ariaLabel={d.courseHistory.pagination}
          />
        </div>
      </main>
    </LearningCenterShell>
  );
}

function ProgramGridCard({ program }: { program: LearnerMyProgramItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;
  const href = `/programs/${program.programId}`;
  const plainDesc = stripHtmlToText(program.description);

  return (
    <div className='group relative pr-2.5 pb-2.5'>
      <div
        aria-hidden='true'
        className='pointer-events-none absolute top-2.5 right-0 bottom-0 left-2.5 rounded-2xl border border-border/70 bg-muted/70 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:translate-y-0.5'
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute top-1.25 right-1.25 bottom-1.25 left-1.25 rounded-2xl border border-border/90 bg-card/85 shadow-2xs transition-transform duration-200 group-hover:translate-x-0.5 group-hover:translate-y-0.5'
      />
      <article className='relative z-10 flex h-full flex-col overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-xs transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/45 group-hover:shadow-md'>
        <Link href={href} className='relative block overflow-hidden bg-muted'>
          <CourseCover
            src={program.imageUrl}
            title={program.title}
            alt=''
            className='aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-[1.03]'
          />
          <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/45 to-transparent' />
          <div className='absolute top-2.5 left-2.5 flex items-center gap-1.5'>
            <span className='inline-flex items-center gap-1 rounded-full bg-primary/95 px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-xs backdrop-blur-md'>
              <Layers aria-hidden='true' className='size-3' />
              {c.programBadge}
            </span>
            {program.staged ? (
              <span className='rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm'>
                {c.stagedBadge}
              </span>
            ) : null}
          </div>
        </Link>
        <div className='flex flex-1 flex-col justify-between gap-4 p-4'>
          <div className='space-y-2'>
            <Link href={href} className='block'>
              <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-primary'>
                {program.title}
              </h2>
            </Link>
            {plainDesc ? (
              <p className='line-clamp-2 min-h-[2.25rem] text-xs text-muted-foreground'>{plainDesc}</p>
            ) : (
              <div className='min-h-[2.25rem]' />
            )}
            <div className='space-y-1.5'>
              <div className='flex items-center justify-between text-xs text-muted-foreground'>
                <span>
                  {program.completion.targetTotal > 0
                    ? c.programProgress(program.completion.targetCompleted, program.completion.targetTotal)
                    : c.programProgress(program.completedCourseCount, program.courseCount)}
                </span>
                <span className='font-semibold tabular-nums text-foreground'>{program.progress}%</span>
              </div>
              <Progress value={program.progress} aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`} className='h-1.5' />
            </div>
          </div>
          <div className='flex items-center justify-between border-t pt-3'>
            <Link href={href} className='inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-primary/80'>
              <span>{c.viewProgram}</span>
              <ArrowRight aria-hidden='true' className='size-3.5 transition-transform group-hover:translate-x-0.5' />
            </Link>
          </div>
        </div>
      </article>
    </div>
  );
}

function ProgramListRow({ program }: { program: LearnerMyProgramItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;
  const href = `/programs/${program.programId}`;
  return (
    <Link href={href} className='group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center'>
      <CourseCover src={program.imageUrl} title={program.title} alt='' className='aspect-[16/10] w-20 shrink-0 rounded-lg' />
      <div className='min-w-0 flex-1 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='truncate text-sm font-semibold text-foreground group-hover:text-primary'>{program.title}</h2>
          <Badge variant='secondary'>{c.programBadge}</Badge>
        </div>
        <div className='flex items-center gap-3'>
          <Progress value={program.progress} aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`} className='h-1.5 max-w-xs flex-1' />
          <span className='text-xs font-medium tabular-nums text-muted-foreground'>
            {program.completion.targetTotal > 0
              ? c.programProgress(program.completion.targetCompleted, program.completion.targetTotal)
              : c.programProgress(program.completedCourseCount, program.courseCount)} · {program.progress}%
          </span>
        </div>
      </div>
      <ArrowRight aria-hidden='true' className='size-4 shrink-0 text-muted-foreground group-hover:text-primary' />
    </Link>
  );
}

function CourseGridCard({ course }: { course: LearnerMyCourseItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const completed = course.status === 'COMPLETED';
  const inProgress = course.status === 'IN_PROGRESS';
  const href =
    course.nextLessonId && !completed
      ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
      : `/courses/${course.courseId}`;
  const statusLabel = completed
    ? d.common.statusCompleted
    : inProgress
      ? d.common.statusInProgress
      : d.common.statusNotStarted;

  return (
    <article className='group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md'>
      <Link href={href} className='relative block overflow-hidden bg-muted'>
        <CourseCover
          src={course.imageUrl}
          title={course.title}
          alt=''
          className='aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-[1.03]'
        />
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/45 to-transparent' />
        <div className='absolute top-2.5 left-2.5 flex items-center gap-1.5'>
          <span
            className={cn(
              'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md shadow-xs',
              completed
                ? 'bg-success/90 text-success-foreground'
                : inProgress
                  ? 'bg-primary/90 text-primary-foreground'
                  : 'bg-card/90 text-foreground ring-1 ring-border/60',
            )}
          >
            {statusLabel}
          </span>
        </div>
        {course.code ? (
          <span className='absolute bottom-2 left-2.5 rounded-md bg-black/55 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-sm'>
            {course.code}
          </span>
        ) : null}
      </Link>

      <div className='flex flex-1 flex-col justify-between gap-4 p-4'>
        <div className='space-y-2.5'>
          <Link href={href} className='block'>
            <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-primary'>
              {course.title}
            </h2>
          </Link>
          <div className='space-y-1.5'>
            <div className='flex items-center justify-between text-xs text-muted-foreground'>
              <span>{d.courseHistory.lessons(course.completedLessonCount, course.lessonCount)}</span>
              <span className='font-semibold tabular-nums text-foreground'>{course.progress}%</span>
            </div>
            <Progress value={course.progress} aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`} className='h-1.5' />
          </div>
        </div>

        <div className='flex items-center justify-between gap-2 border-t pt-3'>
          <Link
            href={href}
            className='inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:text-primary/80'
          >
            {completed ? <RotateCcw aria-hidden='true' className='size-3.5' /> : <Play aria-hidden='true' className='size-3.5' />}
            <span>
              {completed ? d.courseHistory.review : course.progress > 0 ? d.courseHistory.continue : d.courseHistory.start}
            </span>
            <ArrowRight aria-hidden='true' className='size-3.5 transition-transform group-hover:translate-x-0.5' />
          </Link>
          {completed ? (
            <Button asChild size='sm' variant='ghost' className='h-7 gap-1 px-2 text-xs text-success hover:bg-success-soft hover:text-success'>
              <Link href={`/courses/${course.courseId}/certificate`}>
                <Award aria-hidden='true' className='size-3.5' />
                <span>{d.courseHistory.certificate}</span>
              </Link>
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function CourseListRow({ course }: { course: LearnerMyCourseItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const completed = course.status === 'COMPLETED';
  const href =
    course.nextLessonId && !completed
      ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
      : `/courses/${course.courseId}`;
  const statusLabel = completed
    ? d.common.statusCompleted
    : course.status === 'IN_PROGRESS'
      ? d.common.statusInProgress
      : d.common.statusNotStarted;

  return (
    <div className='flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center'>
      <CourseCover src={course.imageUrl} title={course.title} alt='' className='aspect-[4/3] w-16 shrink-0 rounded-lg' />
      <div className='min-w-0 flex-1 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='truncate text-sm font-semibold text-foreground'>{course.title}</h2>
          <Badge variant={completed ? 'success' : 'outline'}>{statusLabel}</Badge>
        </div>
        <div className='flex items-center gap-3'>
          <Progress value={course.progress} aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`} className='h-1.5 max-w-xs flex-1' />
          <span className='text-xs font-medium tabular-nums text-muted-foreground'>
            {course.progress}% · {d.courseHistory.lessons(course.completedLessonCount, course.lessonCount)}
          </span>
        </div>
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
            {completed ? d.courseHistory.review : course.progress > 0 ? d.courseHistory.continue : d.courseHistory.start}
          </Link>
        </Button>
      </div>
    </div>
  );
}
