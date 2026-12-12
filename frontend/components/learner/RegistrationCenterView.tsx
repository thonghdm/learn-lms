'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import {
  ArrowRight,
  BookOpen,
  Layers,
  LayoutGrid,
  List,
  Search,
  SearchX,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SelectField } from '@/components/ui/select-field';
import { CardSkeleton, InlineLoading } from '@/components/ui/loading';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { getLocalizedApiError } from '@/lib/api-error';
import { CourseCover } from '@/components/courses/course-cover';
import { MainNav } from '@/components/layout/main-nav';
import { CatalogFilterSheet } from '@/components/learner/CatalogFilterSheet';
import { LearningCenterShell } from '@/components/learner/LearningCenterShell';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { fetchLearnerCatalog } from '@/lib/api';
import { stripHtmlToText } from '@/lib/html-text';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';

type TypeFilter = 'all' | 'program' | 'course';
type EnrollmentFilter = 'all' | 'available' | 'enrolled';
type SortKey = 'display_order' | 'popular' | 'lessons' | 'alphabetical';
type ViewMode = 'auto' | 'grid' | 'list';

export function RegistrationCenterView() {
  const { status: sessionStatus } = useSession();
  const { t, locale } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const [query, setQuery] = useState('');
  const delayedQuery = useDebouncedValue(query.trim(), 220);
  const debouncedQuery = query.trim() ? delayedQuery : '';
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [enrollmentFilter, setEnrollmentFilter] = useState<EnrollmentFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('display_order');
  const [viewMode, setViewMode] = useState<ViewMode>('auto');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [pageSize, setPageSize] = useState<number>(12);
  const [page, setPage] = useState(1);

  const { data, error, loading, isRefreshing, reload } = useAsyncResource(
    (signal) => fetchLearnerCatalog({
      type: typeFilter,
      enrollment: sessionStatus === 'authenticated' ? enrollmentFilter : 'all',
      sort: sortBy,
      q: debouncedQuery || undefined,
      page,
      pageSize,
    }, signal),
    [typeFilter, enrollmentFilter, sessionStatus, sortBy, debouncedQuery, page, pageSize],
    { enabled: sessionStatus !== 'loading', keepPreviousData: true },
  );

  const items = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };
  const counts = data?.counts ?? { all: 0, program: 0, course: 0, enrolled: 0, available: 0 };

  const sortOptions = useMemo(
    () => [
      { value: 'display_order', label: c.sortDisplayOrder },
      { value: 'popular', label: c.sortPopular },
      { value: 'lessons', label: c.sortLessons },
      { value: 'alphabetical', label: c.sortAlpha },
    ],
    [c],
  );

  const typeTabs: { value: TypeFilter; label: string; count: number }[] = [
    { value: 'all', label: c.all, count: counts.all },
    { value: 'program', label: c.programsTab, count: counts.program },
    { value: 'course', label: c.coursesTab, count: counts.course },
  ];

  const enrollmentOptions: { value: EnrollmentFilter; label: string }[] = [
    { value: 'all', label: c.all },
    { value: 'available', label: c.available },
    { value: 'enrolled', label: c.enrolled },
  ];

  const layoutOptions: {
    value: 'list' | 'grid';
    label: string;
    icon: React.ReactNode;
    iconOnly: boolean;
  }[] = [
    {
      value: 'list',
      label: d.courseHistory.viewList,
      icon: <List aria-hidden='true' className='size-4' />,
      iconOnly: true,
    },
    {
      value: 'grid',
      label: d.courseHistory.viewGrid,
      icon: <LayoutGrid aria-hidden='true' className='size-4' />,
      iconOnly: true,
    },
  ];

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setEnrollmentFilter('all');
    setSortBy('display_order');
    setPage(1);
  };

  const resetSecondaryFilters = () => {
    setEnrollmentFilter('all');
    setSortBy('display_order');
    setViewMode('auto');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedQuery) || typeFilter !== 'all' || enrollmentFilter !== 'all';

  const activeSecondaryFilterCount =
    (sessionStatus === 'authenticated' && enrollmentFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'display_order' ? 1 : 0) +
    (viewMode !== 'auto' ? 1 : 0);

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (sessionStatus === 'authenticated' && enrollmentFilter !== 'all') {
    const label = enrollmentOptions.find((o) => o.value === enrollmentFilter)?.label ?? enrollmentFilter;
    activeChips.push({
      key: 'enrollment',
      label,
      onRemove: () => {
        setEnrollmentFilter('all');
        setPage(1);
      },
    });
  }
  if (sortBy !== 'display_order') {
    const label = sortOptions.find((o) => o.value === sortBy)?.label ?? sortBy;
    activeChips.push({
      key: 'sort',
      label,
      onRemove: () => {
        setSortBy('display_order');
        setPage(1);
      },
    });
  }

  const desktopViewMode: 'grid' | 'list' = viewMode === 'list' ? 'list' : 'grid';
  const mobileSheetViewMode: 'list' | 'grid' = viewMode === 'grid' ? 'grid' : 'list';

  const renderGridView = () => (
    <div className={cn('grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', loading && 'opacity-60')}>
      {items.map((item) => {
        const isProgram = item.kind === 'program';
        const href = isProgram ? `/programs/${item.id}` : `/courses/${item.id}`;
        const plainDescription = stripHtmlToText(item.description);
        const firstTag = item.tags[0]?.nameI18n
          ? resolveMultiLang(item.tags[0].nameI18n, locale)
          : null;

        const cardInner = (
          <article
            className={cn(
              'interactive-card relative z-10 flex h-full flex-col overflow-hidden rounded-xl border bg-card',
              isProgram && 'border-primary/25',
            )}
          >
            <Link href={href} className='relative block overflow-hidden bg-muted focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2'>
              <CourseCover
                src={item.imageUrl}
                title={item.title}
                alt=''
                kind={item.kind}
                className='aspect-[16/10] w-full'
              />
              <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-cover-overlay/45 to-transparent' />
              <div className='absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5'>
                {isProgram ? (
                  <span className='inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground'>
                    <Layers aria-hidden='true' className='size-3' />
                    {c.programBadge}
                  </span>
                ) : firstTag ? (
                  <span className='inline-flex max-w-[12rem] items-center truncate rounded-full bg-card/90 px-2.5 py-0.5 text-[11px] font-medium text-foreground ring-1 ring-border/60 backdrop-blur-md'>
                    {firstTag}
                  </span>
                ) : null}
                {isProgram && item.staged ? (
                  <span className='inline-flex items-center rounded-full bg-cover-overlay/60 px-2 py-0.5 text-[11px] font-medium text-cover-foreground backdrop-blur-sm'>
                    {c.stagedBadge}
                  </span>
                ) : null}
                {item.enrollmentMode === 'APPROVAL_REQUIRED' && !item.enrolled ? (
                  <span className='inline-flex items-center rounded-full bg-warning/95 px-2 py-0.5 text-[11px] font-semibold text-warning-foreground backdrop-blur-sm'>
                    {c.approvalRequiredBadge}
                  </span>
                ) : null}
              </div>
              {item.code ? (
                <span className='absolute bottom-2 left-2.5 rounded-md bg-cover-overlay/55 px-2 py-0.5 font-mono text-[11px] font-medium text-cover-foreground backdrop-blur-sm'>
                  {item.code}
                </span>
              ) : null}
            </Link>

            <div className='flex flex-1 flex-col justify-between gap-3.5 p-4'>
              <div className='space-y-2'>
                <Link href={href} className='block rounded-sm'>
                  <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground'>
                    {item.title}
                  </h2>
                </Link>
                {plainDescription ? (
                  <p className='line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-muted-foreground'>
                    {plainDescription}
                  </p>
                ) : (
                  <div className='min-h-[2.25rem]' />
                )}
                <div className='flex items-center gap-3 text-[11px] text-muted-foreground'>
                  {isProgram ? (
                    <span className='inline-flex items-center gap-1 font-medium text-foreground/80'>
                      <Layers aria-hidden='true' className='size-3.5' />
                      {c.coursesInProgram(item.courseCount)}
                    </span>
                  ) : (
                    <span className='inline-flex items-center gap-1'>
                      <BookOpen aria-hidden='true' className='size-3.5' />
                      {c.lessonsCount(item.lessonCount)}
                    </span>
                  )}
                  <span className='inline-flex items-center gap-1'>
                    <Users aria-hidden='true' className='size-3.5' />
                    {c.enrolledCount(item.enrollmentCount)}
                  </span>
                </div>
              </div>

              <div className='flex items-center justify-between gap-2 border-t pt-3'>
                <EnrollmentPill
                  enrolled={item.enrolled}
                  requestStatus={item.requestStatus}
                  enrolledLabel={c.enrolledBadge}
                  notEnrolledLabel={c.notEnrolledBadge}
                  pendingLabel={c.pendingApprovalBadge}
                  rejectedLabel={c.rejectedBadge}
                />
                <Link
                  href={href}
                  className='inline-flex items-center gap-1 rounded-sm text-xs font-semibold text-primary underline-offset-4 hover:underline'
                >
                  <span>
                    {isProgram
                      ? c.viewProgram
                      : item.enrolled
                        ? c.continueLearning
                        : c.viewCourse}
                  </span>
                  <ArrowRight aria-hidden='true' className='size-3.5 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover:translate-x-0.5' />
                </Link>
              </div>
            </div>
          </article>
        );

        if (isProgram) {
          return (
            <div key={`${item.kind}:${item.id}`} className='group relative pr-2.5 pb-2.5'>
              <div
                aria-hidden='true'
                className='pointer-events-none absolute top-2.5 right-0 bottom-0 left-2.5 rounded-xl border border-border/70 bg-muted/70'
              />
              <div
                aria-hidden='true'
                className='pointer-events-none absolute top-1.25 right-1.25 bottom-1.25 left-1.25 rounded-xl border border-border/90 bg-card/85'
              />
              {cardInner}
            </div>
          );
        }

        return (
          <div key={`${item.kind}:${item.id}`} className='group h-full'>
            {cardInner}
          </div>
        );
      })}
    </div>
  );

  const renderListView = () => (
    <Card className={cn('overflow-hidden rounded-xl shadow-none transition-opacity', loading && 'opacity-60')}>
      <CardContent className='divide-y p-0'>
        {items.map((item) => {
          const isProgram = item.kind === 'program';
          const href = isProgram ? `/programs/${item.id}` : `/courses/${item.id}`;
          const plainDescription = stripHtmlToText(item.description);
          const firstTag = item.tags[0]?.nameI18n
            ? resolveMultiLang(item.tags[0].nameI18n, locale)
            : null;
          const actionText = isProgram
            ? c.viewProgram
            : item.enrolled
              ? c.continueLearning
              : c.viewCourse;

          return (
            <Link
              key={`${item.kind}:${item.id}`}
              href={href}
              className='interactive-row group flex flex-col gap-2.5 px-3.5 py-3 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 sm:flex-row sm:items-center sm:gap-3 sm:px-4 sm:py-3.5'
            >
              <div className='flex min-w-0 flex-1 items-start gap-3 sm:items-center'>
                <CourseCover
                  src={item.imageUrl}
                  title={item.title}
                  alt=''
                  kind={item.kind}
                  className='aspect-[4/3] w-20 shrink-0 rounded-lg sm:aspect-[16/10]'
                  fallbackClassName='min-h-0 [&_svg]:size-6'
                />
                <div className='min-w-0 flex-1 space-y-1'>
                  <div className='flex flex-wrap items-center gap-1.5'>
                    <h2 className='line-clamp-2 text-sm font-semibold leading-snug text-foreground sm:line-clamp-1'>
                      {item.title}
                    </h2>
                    {isProgram ? (
                      <span className='inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground'>
                        <Layers aria-hidden='true' className='size-3' />
                        {c.programBadge}
                      </span>
                    ) : firstTag ? (
                      <span className='rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground'>
                        {firstTag}
                      </span>
                    ) : null}
                    {item.enrollmentMode === 'APPROVAL_REQUIRED' && !item.enrolled ? (
                      <span className='rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning'>
                        {c.approvalRequiredBadge}
                      </span>
                    ) : null}
                    {item.code ? (
                      <span className='font-mono text-[11px] text-muted-foreground'>{item.code}</span>
                    ) : null}
                  </div>
                  {plainDescription ? (
                    <p className='hidden line-clamp-1 text-xs text-muted-foreground sm:block'>{plainDescription}</p>
                  ) : null}
                  <div className='flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground'>
                    <span>
                      {isProgram ? c.coursesInProgram(item.courseCount) : c.lessonsCount(item.lessonCount)}
                    </span>
                    <span aria-hidden='true'>·</span>
                    <span>{c.enrolledCount(item.enrollmentCount)}</span>
                  </div>
                </div>
              </div>
              <div className='flex shrink-0 items-center justify-between gap-3 pt-0.5 sm:justify-end sm:pt-0'>
                <EnrollmentPill
                  enrolled={item.enrolled}
                  requestStatus={item.requestStatus}
                  enrolledLabel={c.enrolledBadge}
                  notEnrolledLabel={c.notEnrolledBadge}
                  pendingLabel={c.pendingApprovalBadge}
                  rejectedLabel={c.rejectedBadge}
                />
                <span className='inline-flex items-center gap-1 text-xs font-semibold text-primary sm:hidden'>
                  <span>{actionText}</span>
                  <ArrowRight aria-hidden='true' className='size-3.5' />
                </span>
                <ArrowRight aria-hidden='true' className='hidden size-4 text-muted-foreground group-hover:text-primary motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover:translate-x-0.5 sm:block' />
              </div>
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );

  const content = (
    <main aria-busy={loading} id='main-content' className='flex-1 bg-background'>
      <div className='container-page space-y-4 py-5 sm:space-y-6 sm:py-8'>
        <header className='space-y-1'>
          <h1 className='text-xl font-semibold tracking-tight text-foreground sm:text-3xl'>{c.title}</h1>
          <p className='text-xs text-muted-foreground sm:text-sm'>
            {loading && !data
              ? d.common.loading
              : c.subtitleWithPrograms(counts.course, counts.program)}
          </p>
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
                  placeholder={c.searchPlaceholder}
                  className='h-9 bg-card pl-9 text-base md:text-sm [@media(pointer:coarse)]:min-h-11'
                />
              </div>
              <Button
                type='button'
                variant='outline'
                onClick={() => setFilterSheetOpen(true)}
                className='shrink-0 gap-1.5 bg-card md:hidden'
              >
                <SlidersHorizontal aria-hidden='true' className='size-4' />
                <span>{c.filtersButton}</span>
                {activeSecondaryFilterCount > 0 ? (
                  <Badge variant='secondary' className='h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums'>
                    {activeSecondaryFilterCount}
                  </Badge>
                ) : null}
              </Button>
            </div>

            <SegmentedControl
              options={typeTabs}
              value={typeFilter}
              onValueChange={(next) => {
                setTypeFilter(next);
                setPage(1);
              }}
              ariaLabel={c.filterByType}
              size='sm'
              surface='muted'
              className='self-start max-md:w-full max-md:[&>button]:flex-1'
            />

            {sessionStatus === 'authenticated' ? (
              <SegmentedControl
                options={enrollmentOptions}
                value={enrollmentFilter}
                onValueChange={(next) => {
                  setEnrollmentFilter(next);
                  setPage(1);
                }}
                ariaLabel={c.filterByEnrollment}
                size='sm'
                surface='card'
                className='hidden md:inline-flex'
              />
            ) : null}
          </div>

          <div className='hidden items-center justify-end gap-2 md:flex'>
            <SelectField
              size='sm'
              className='w-44'
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as SortKey);
                setPage(1);
              }}
              options={sortOptions}
            />
            <SegmentedControl
              options={layoutOptions}
              value={desktopViewMode}
              onValueChange={(next) => setViewMode(next)}
              ariaLabel={c.viewMode}
              size='sm'
              surface='card'
            />
          </div>

          {activeChips.length > 0 ? (
            <div
              role='region'
              aria-label={c.activeFiltersAria}
              className='flex flex-wrap items-center gap-2 md:hidden'
            >
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type='button'
                  aria-label={c.removeFilter(chip.label)}
                  onClick={chip.onRemove}
                  className='inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 items-center gap-1.5 rounded-full border border-accent-foreground/45 bg-accent px-3 text-xs font-medium text-accent-foreground transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2'
                >
                  <span>{chip.label}</span>
                  <X aria-hidden='true' className='size-3.5' />
                </button>
              ))}
              <button
                type='button'
                onClick={resetSecondaryFilters}
                className='inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 items-center rounded-full px-2.5 text-xs font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2'
              >
                {c.resetFilters}
              </button>
            </div>
          ) : null}
        </div>

        <InlineLoading active={isRefreshing} />
        {sessionStatus === 'loading' || (loading && !data) ? (
          <CardSkeleton count={8} columns={4} />
        ) : error ? (
          <ErrorState title={c.title} message={getLocalizedApiError(error, t, { fallback: c.loadError })} onRetry={reload} retryLabel={d.common.retry} />
        ) : loading && items.length === 0 ? null : items.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title={hasActiveFilters ? c.emptyFiltered : c.empty}
            description={d.description}
            action={
              hasActiveFilters ? (
                <Button type='button' variant='outline' onClick={resetFilters}>
                  {c.clearFilters}
                </Button>
              ) : undefined
            }
          />
        ) : viewMode === 'auto' ? (
          <>
            <div className='hidden md:block'>{renderGridView()}</div>
            <div className='md:hidden'>{renderListView()}</div>
          </>
        ) : viewMode === 'grid' ? (
          renderGridView()
        ) : (
          renderListView()
        )}

        {!error && pagination.total > 0 ? (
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
        ) : null}
      </div>

      <CatalogFilterSheet
        open={filterSheetOpen}
        onOpenChange={setFilterSheetOpen}
        isAuthenticated={sessionStatus === 'authenticated'}
        enrollmentFilter={enrollmentFilter}
        onEnrollmentChange={(next) => {
          setEnrollmentFilter(next);
          setPage(1);
        }}
        enrollmentOptions={enrollmentOptions}
        sortBy={sortBy}
        onSortChange={(next) => {
          setSortBy(next);
          setPage(1);
        }}
        sortOptions={sortOptions}
        viewMode={mobileSheetViewMode}
        onViewModeChange={(next) => setViewMode(next)}
        resultCount={pagination.total}
        onReset={resetSecondaryFilters}
      />
    </main>
  );

  if (sessionStatus === 'authenticated') {
    return <LearningCenterShell unreadNotifications={0}>{content}</LearningCenterShell>;
  }

  return (
    <div className='flex flex-1 flex-col bg-background'>
      <MainNav />
      {content}
    </div>
  );
}

function EnrollmentPill({
  enrolled,
  requestStatus,
  enrolledLabel,
  notEnrolledLabel,
  pendingLabel,
  rejectedLabel,
}: {
  enrolled: boolean;
  requestStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | null;
  enrolledLabel: string;
  notEnrolledLabel: string;
  pendingLabel: string;
  rejectedLabel: string;
}) {
  const [variant, label] = enrolled
    ? ['success' as const, enrolledLabel]
    : requestStatus === 'PENDING'
      ? ['warning' as const, pendingLabel]
      : requestStatus === 'REJECTED'
        ? ['destructive' as const, rejectedLabel]
        : ['secondary' as const, notEnrolledLabel];

  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}
