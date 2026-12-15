'use client';

import { CardFooterAction, InteractiveCard } from '@/components/ui/interactive';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProgramWaitingBadge } from '@/components/learner/ProgramWaitingBadge';
import { useSession } from 'next-auth/react';
import { ArrowRight, Award, BookOpen, Layers, LayoutGrid, List, Play, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter, SheetTrigger } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Progress } from '@/components/ui/progress';
import { CardSkeleton, InlineLoading } from '@/components/ui/loading';
import { useMyCourses } from '@/components/learner/useMyCourses';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { getLocalizedApiError } from '@/lib/api-error';
import { CourseCover } from '@/components/courses/course-cover';
import { EmptyState } from '@/components/ui/empty-state';
import { stripHtmlToText } from '@/lib/html-text';
import { useLocale } from '@/lib/i18n/use-locale';
import { useSiteSettings } from '@/lib/site-settings-context';
import { cn } from '@/lib/utils';
import type {
  LearnerDashboardStatus,
  LearnerMyCourseItem,
  LearnerMyProgramItem,
} from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

type Kind = 'program' | 'course';
type Filter = 'ALL' | LearnerDashboardStatus;
type ViewMode = 'auto' | 'grid' | 'list';

export function MyCoursesView() {
  const { data, status } = useSession();
  const { settings, loaded: settingsLoaded } = useSiteSettings();
  const initialKind: Kind =
    settings.myCoursesDefaultTab === 'PROGRAMS' ? 'program' : 'course';
  return (
    <MyCoursesSession
      key={JSON.stringify([status, data?.user?.id, settingsLoaded])}
      sessionStatus={status}
      settingsLoaded={settingsLoaded}
      initialKind={initialKind}
    />
  );
}

function MyCoursesSession({
  sessionStatus,
  settingsLoaded,
  initialKind,
}: {
  sessionStatus: ReturnType<typeof useSession>['status'];
  settingsLoaded: boolean;
  initialKind: Kind;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const [kind, setKind] = useState<Kind>(initialKind);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query.trim(), 220);
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [open, setOpen] = useState(false);
  const [draftFilter, setDraftFilter] = useState<Filter>('ALL');
  const [draftMode, setDraftMode] = useState<ViewMode>('auto');
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);


  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  const { data, counts: totals, error, loading, isRefreshing, backgroundError, reload } = useMyCourses(
    { kind, status: filter, q: debouncedQuery || undefined, page, pageSize },
    sessionStatus === 'authenticated' && settingsLoaded,
  );
  const filtered = Boolean(query.trim()) || filter !== 'ALL';
  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? {
    ALL: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    NOT_STARTED: 0,
    coursesTotal: totals?.coursesTotal ?? 0,
    programsTotal: totals?.programsTotal ?? 0,
  };

  const tabs: { value: Filter; label: string; count: number }[] = [
    { value: 'ALL', label: d.courseHistory.all, count: counts.ALL },
    { value: 'IN_PROGRESS', label: d.courseHistory.inProgress, count: counts.IN_PROGRESS },
    { value: 'COMPLETED', label: d.courseHistory.completed, count: counts.COMPLETED },
    { value: 'NOT_STARTED', label: d.courseHistory.notStarted, count: counts.NOT_STARTED },
  ];

  const modes = [
    { value: 'list', label: d.courseHistory.viewList, icon: <List />, iconOnly: true },
    { value: 'grid', label: d.courseHistory.viewGrid, icon: <LayoutGrid />, iconOnly: true },
  ] as const;
  const filterCount = Number(filter !== 'ALL') + Number(viewMode !== 'auto');

  function apply(nextFilter: Filter, mode: ViewMode) {
    setFilter(nextFilter);
    setViewMode(mode);
    setPage(1);
    setOpen(false);
  }

  return (
    <LearningCenterShell unreadNotifications={0}>
      <main aria-busy={loading} id='main-content' className='flex-1'>
        <div className='container-page space-y-4 py-4 sm:space-y-6 sm:py-8'>
          <header className='space-y-1'>
            <h1 className='text-xl font-semibold tracking-tight text-foreground sm:text-3xl'>{d.nav.courses}</h1>
            <p className='text-sm text-muted-foreground'>{d.courseHistory.description}</p>
          </header>

          <div className='flex flex-col gap-2.5 sm:gap-3 xl:flex-row xl:items-center xl:justify-between'>
            <div className='flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center'>
              <div className='flex items-center gap-2'>
                <div className='relative min-w-0 flex-1 md:w-64 md:flex-none'>
                  <Search aria-hidden='true' className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
                  <Input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                    }}
                    aria-label={d.courseHistory.searchPlaceholder}
                    maxLength={120}
                    placeholder={d.courseHistory.searchPlaceholder}
                    className='h-9 bg-card pl-9 text-base md:text-sm [@media(pointer:coarse)]:min-h-11'
                  />
                </div>
                <Sheet open={open} onOpenChange={(next) => {
                  setDraftFilter(filter);
                  setDraftMode(viewMode);
                  setOpen(next);
                }}>
                  <SheetTrigger asChild>
                    <Button variant='outline' className='shrink-0 bg-card md:hidden'>
                      <SlidersHorizontal />{c.filtersButton}
                      {filterCount > 0 && <Badge variant='secondary'>{filterCount}</Badge>}
                    </Button>
                  </SheetTrigger>
                  <SheetContent side='bottom' closeLabel={t.common.admin.close}>
                    <SheetHeader><SheetTitle>{c.filtersButton}</SheetTitle></SheetHeader>
                    <div className='min-h-0 space-y-3 overflow-y-auto p-4'>
                      <SegmentedControl wrap size='sm' ariaLabel={d.nav.courses} options={tabs} value={draftFilter} onValueChange={setDraftFilter} />
                      <p className='text-sm font-semibold text-foreground'>{c.viewMode}</p>
                      <SegmentedControl ariaLabel={c.viewMode} options={modes} value={draftMode === 'auto' ? 'list' : draftMode} onValueChange={setDraftMode} />
                    </div>
                    <SheetFooter className='shrink-0 px-4'>
                      <Button variant='outline' onClick={() => apply('ALL', 'auto')}>{c.resetFilters}</Button>
                      <Button onClick={() => apply(draftFilter, draftMode)}>{c.applyFilters(tabs.find(tab => tab.value === draftFilter)?.count ?? 0)}</Button>
                    </SheetFooter>
                  </SheetContent>
                </Sheet>
              </div>
              <SegmentedControl<Kind>
                ariaLabel={c.filterByType}
                wrap
                size='sm'
                surface='muted'
                value={kind}
                options={[
                  { value: 'course', label: c.coursesTab, count: counts.coursesTotal },
                  { value: 'program', label: c.programsTab, count: counts.programsTotal },
                ]}
                onValueChange={(value) => {
                  setKind(value);
                  apply('ALL', viewMode);
                }}
              />
              <SegmentedControl
                wrap
                size='sm'
                surface='card'
                className='hidden md:inline-flex'
                ariaLabel={d.nav.courses}
                options={tabs}
                value={filter}
                onValueChange={(value) => apply(value, viewMode)}
              />
            </div>
            <div className='hidden items-center justify-end gap-2 md:flex'>
              <SegmentedControl
                ariaLabel={c.viewMode}
                size='sm'
                surface='card'
                options={modes}
                value={viewMode === 'auto' ? 'grid' : viewMode}
                onValueChange={setViewMode}
              />
            </div>
            {filterCount > 0 && (
              <div className='flex flex-wrap gap-2 md:hidden'>
                {filter !== 'ALL' && <Button variant='outline' onClick={() => apply('ALL', viewMode)}>{tabs.find(tab => tab.value === filter)?.label}<X /></Button>}
                {viewMode !== 'auto' && <Button variant='outline' onClick={() => setViewMode('auto')}>{modes.find(mode => mode.value === viewMode)?.label}<X /></Button>}
              </div>
            )}
          </div>

          <InlineLoading active={isRefreshing && Boolean(data)} />
          {Boolean(backgroundError) && data && <ErrorState message={getLocalizedApiError(backgroundError, t)} onRetry={reload} retryLabel={d.common.retry} />}
          {sessionStatus !== 'authenticated' || !settingsLoaded || (loading && !data) ? (
            <CardSkeleton count={8} columns={4} />
          ) : error ? (
            <ErrorState title={d.nav.courses} message={getLocalizedApiError(error, t, { fallback: d.common.loadError })} onRetry={reload} retryLabel={d.common.retry} />
          ) : loading && items.length === 0 ? null : items.length === 0 ? (
            <EmptyState
              icon={kind === 'program' ? Layers : BookOpen}
              title={filtered ? d.courseHistory.noMatches : kind === 'program' ? d.courseHistory.emptyPrograms : d.courseHistory.emptyCourses}
              action={filtered ? (
                <Button variant='outline' onClick={() => { setQuery(''); apply('ALL', 'auto'); }}>{c.resetFilters}</Button>
              ) : (
                <Button asChild><Link href='/courses'>{c.title}</Link></Button>
              )}
            />
          ) : (
            <>
            {viewMode !== 'list' && (
            <div className={cn('gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', viewMode === 'auto' ? 'hidden md:grid' : 'grid', loading && 'opacity-60')}>
              {items.map((item) =>
                item.kind === 'program' ? (
                  <ProgramGridCard key={item.programId} program={item} />
                ) : (
                  <CourseGridCard key={item.courseId} course={item} />
                ),
              )}
            </div>
            )}
            {viewMode !== 'grid' && (
            <Card className={cn('overflow-hidden rounded-xl transition-opacity', viewMode === 'auto' && 'md:hidden', loading && 'opacity-60')}>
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
            </>
          )}

          <PaginationBar
            disabled={loading}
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
        className='pointer-events-none absolute top-2.5 right-0 bottom-0 left-2.5 rounded-xl border border-border/70 bg-muted/70'
      />
      <div
        aria-hidden='true'
        className='pointer-events-none absolute top-1.25 right-1.25 bottom-1.25 left-1.25 rounded-xl border border-border/90 bg-card/85'
      />
      <InteractiveCard className='z-10 flex h-full flex-col overflow-hidden'>
        <Link href={href} className='relative block focus-visible:-outline-offset-2 overflow-hidden bg-muted'>
          <CourseCover
            src={program.imageUrl}
            title={program.title}
            alt=''
            className='aspect-[16/10] w-full'
          />
          <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-cover-overlay/45 to-transparent' />
          <div className='absolute top-2.5 left-2.5 flex items-center gap-1.5'>
            <span className='inline-flex items-center gap-1 rounded-full bg-primary/95 px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground backdrop-blur-md'>
              <Layers aria-hidden='true' className='size-3' />
              {c.programBadge}
            </span>
            {program.staged ? (
              <span className='rounded-full bg-cover-overlay/60 px-2 py-0.5 text-[11px] font-medium text-cover-foreground backdrop-blur-sm'>
                {c.stagedBadge}
              </span>
            ) : null}
          </div>
        </Link>
        <div className='flex flex-1 flex-col justify-between gap-4 p-4'>
          <div className='space-y-2'>
            <Link href={href} className='block min-h-11'>
              <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground transition-colors'>
                {program.title}
              </h2>
            </Link>
            <ProgramWaitingBadge waiting={program.waiting} />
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
          <CardFooterAction href={href} label={c.viewProgram} />
        </div>
      </InteractiveCard>
    </div>
  );
}

function ProgramListRow({ program }: { program: LearnerMyProgramItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;
  const href = `/programs/${program.programId}`;
  return (
    <Link href={href} className='group interactive-row grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 p-3 focus-visible:-outline-offset-2 sm:flex sm:p-4'>
      <CourseCover src={program.imageUrl} title={program.title} alt='' className='aspect-[4/3] w-20 shrink-0 rounded-lg' />
      <div className='min-w-0 flex-1 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='truncate text-sm font-semibold text-foreground' title={program.title}>{program.title}</h2>
          <Badge variant='secondary'>{c.programBadge}</Badge>
          <ProgramWaitingBadge waiting={program.waiting} />
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Progress value={program.progress} aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`} className='h-1.5 min-w-16 max-w-xs flex-1' />
          <span className='text-xs font-medium tabular-nums text-muted-foreground'>
            {program.completion.targetTotal > 0
              ? c.programProgress(program.completion.targetCompleted, program.completion.targetTotal)
              : c.programProgress(program.completedCourseCount, program.courseCount)} · {program.progress}%
          </span>
        </div>
      </div>
      <ArrowRight aria-hidden='true' className='hidden size-4 shrink-0 text-muted-foreground sm:block' />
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
    <InteractiveCard className='flex flex-col overflow-hidden'>
      <Link href={href} className='relative block focus-visible:-outline-offset-2 overflow-hidden bg-muted'>
        <CourseCover
          src={course.imageUrl}
          title={course.title}
          alt=''
          className='aspect-[16/10] w-full'
        />
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-cover-overlay/45 to-transparent' />
        <div className='absolute inset-x-2.5 top-2.5 flex flex-wrap items-center gap-1.5'>
          {course.mandatory && <Badge variant='secondary'>{d.courseHistory.mandatoryBadge}</Badge>}
          <Badge dot variant={completed ? 'success' : inProgress ? 'info' : 'outline'}>{statusLabel}</Badge>
        </div>
        {course.code ? (
          <span className='absolute bottom-2 left-2.5 rounded-md bg-cover-overlay/55 px-2 py-0.5 font-mono text-[11px] font-medium text-cover-foreground backdrop-blur-sm'>
            {course.code}
          </span>
        ) : null}
      </Link>

      <div className='flex flex-1 flex-col justify-between gap-4 p-4'>
        <div className='space-y-2.5'>
          <Link href={href} className='block min-h-11'>
            <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground transition-colors'>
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

        <CardFooterAction
          href={href}
          label={completed ? d.courseHistory.review : course.progress > 0 ? d.courseHistory.continue : d.courseHistory.start}
        >
          {completed && course.hasCertificate ? (
            <Button asChild size='sm' variant='ghost' className='h-7 gap-1 px-2 text-xs text-success hover:bg-success-soft hover:text-success'>
              <Link href={`/courses/${course.courseId}/certificate`}>
                <Award aria-hidden='true' className='size-3.5' />
                <span>{d.courseHistory.certificate}</span>
              </Link>
            </Button>
          ) : null}
        </CardFooterAction>
      </div>
    </InteractiveCard>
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
    <div className='interactive-row grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 p-3 focus-visible:-outline-offset-2 sm:flex sm:p-4'>
      <CourseCover src={course.imageUrl} title={course.title} alt='' className='aspect-[4/3] w-20 shrink-0 rounded-lg' />
      <div className='min-w-0 flex-1 space-y-1.5'>
        <div className='flex flex-wrap items-center gap-2'>
          <h2 className='truncate text-sm font-semibold text-foreground' title={course.title}>{course.title}</h2>
          {course.mandatory && <Badge variant='secondary'>{d.courseHistory.mandatoryBadge}</Badge>}
          <Badge variant={completed ? 'success' : 'outline'}>{statusLabel}</Badge>
        </div>
        <div className='flex flex-wrap items-center gap-2'>
          <Progress value={course.progress} aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`} className='h-1.5 min-w-16 max-w-xs flex-1' />
          <span className='text-xs font-medium tabular-nums text-muted-foreground'>
            {course.progress}% · {d.courseHistory.lessons(course.completedLessonCount, course.lessonCount)}
          </span>
        </div>
      </div>
      <div className='col-span-2 flex shrink-0 items-center justify-end gap-2'>
        {completed && course.hasCertificate ? (
          <Button asChild size='icon-sm' variant='outline' title={d.courseHistory.certificate}>
            <Link href={`/courses/${course.courseId}/certificate`} aria-label={`${d.courseHistory.certificate}: ${course.title}`}>
              <Award aria-hidden='true' className='size-4 text-success' />
            </Link>
          </Button>
        ) : null}
        <Button asChild size='sm' variant={completed ? 'outline' : 'secondary'} className='justify-center'>
          <Link href={href}>
            {completed ? <RotateCcw aria-hidden='true' className='size-3.5' /> : <Play aria-hidden='true' className='size-3.5' />}
            {completed ? d.courseHistory.review : course.progress > 0 ? d.courseHistory.continue : d.courseHistory.start}
          </Link>
        </Button>
      </div>
    </div>
  );
}
