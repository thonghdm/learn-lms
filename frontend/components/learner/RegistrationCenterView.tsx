'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { SelectField } from '@/components/ui/select-field';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { CourseCover } from '@/components/courses/course-cover';
import { MainNav } from '@/components/layout/main-nav';
import { Footer } from '@/components/layout/footer';
import { LearningCenterShell } from '@/components/learner/LearningCenterShell';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { fetchLearnerCatalog } from '@/lib/api';
import { stripHtmlToText } from '@/lib/html-text';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type { LearnerCatalogResponse } from '@/types/learner-dashboard';

type TypeFilter = 'all' | 'program' | 'course';
type EnrollmentFilter = 'all' | 'available' | 'enrolled';
type SortKey = 'display_order' | 'popular' | 'lessons' | 'alphabetical';
type ViewMode = 'grid' | 'list';

export function RegistrationCenterView() {
  const { status: sessionStatus } = useSession();
  const { t, locale } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const [data, setData] = useState<LearnerCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [enrollmentFilter, setEnrollmentFilter] = useState<EnrollmentFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('display_order');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [pageSize, setPageSize] = useState<number>(12);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const response = await fetchLearnerCatalog({
        type: typeFilter,
        enrollment: sessionStatus === 'authenticated' ? enrollmentFilter : 'all',
        q: debouncedQuery || undefined,
        sort: sortBy,
        page,
        pageSize,
      });
      setData(response);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [typeFilter, enrollmentFilter, sessionStatus, debouncedQuery, sortBy, page, pageSize]);

  useEffect(() => {
    if (sessionStatus === 'loading') return;
    const timer = window.setTimeout(() => void loadCatalog(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCatalog, sessionStatus]);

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

  const resetFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setTypeFilter('all');
    setEnrollmentFilter('all');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(debouncedQuery) || typeFilter !== 'all' || enrollmentFilter !== 'all';

  const content = (
    <main id='main-content' className='flex-1'>
      <div className='container-page space-y-6 py-7 sm:py-8'>
        {/* Header */}
        <header className='space-y-1'>
          <h1 className='text-2xl font-bold tracking-tight text-foreground'>{c.title}</h1>
          <p className='text-sm text-muted-foreground'>
            {loading && !data
              ? d.common.loading
              : c.subtitleWithPrograms(counts.course, counts.program)}
          </p>
        </header>

        {/* Toolbar: Search + Type Tabs + Enrollment Filter + Sort + View Toggle (Mobile-first) */}
        <div className='flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between'>
          <div className='flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center'>
            <div className='relative w-full sm:w-64'>
              <Search aria-hidden='true' className='pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground' />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={c.searchPlaceholder}
                className='h-9 bg-card pl-9'
              />
            </div>

            <div className='no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0' role='group' aria-label={c.title}>
              {typeTabs.map((tab) => {
                const active = typeFilter === tab.value;
                return (
                  <button
                    key={tab.value}
                    type='button'
                    onClick={() => {
                      setTypeFilter(tab.value);
                      setPage(1);
                    }}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-all',
                      active
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums',
                        active
                          ? 'bg-primary-foreground/20 text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {sessionStatus === 'authenticated' ? (
              <div className='no-scrollbar flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg border bg-card p-0.5'>
                {(
                  [
                    { value: 'all' as const, label: c.all },
                    { value: 'available' as const, label: c.available },
                    { value: 'enrolled' as const, label: c.enrolled },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type='button'
                    onClick={() => {
                      setEnrollmentFilter(opt.value);
                      setPage(1);
                    }}
                    className={cn(
                      'shrink-0 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors',
                      enrollmentFilter === opt.value
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className='flex items-center justify-between gap-2 sm:justify-end'>
            <SelectField
              size='sm'
              className='flex-1 sm:w-44 sm:flex-none'
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as SortKey);
                setPage(1);
              }}
              options={sortOptions}
            />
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

        {/* Body */}
        {loading && !data ? (
          <LoadingRegion label={d.common.loading} className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className='h-72 rounded-2xl' />
            ))}
          </LoadingRegion>
        ) : error ? (
          <ErrorState title={c.title} message={c.loadError} onRetry={loadCatalog} retryLabel={d.common.retry} />
        ) : items.length === 0 ? (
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
        ) : viewMode === 'grid' ? (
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
                    'relative z-10 flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-primary/45 group-hover:shadow-md',
                    isProgram && 'border-primary/25',
                  )}
                >
                  <Link href={href} className='relative block overflow-hidden bg-muted'>
                    <CourseCover
                      src={item.imageUrl}
                      title={item.title}
                      alt=''
                      className='aspect-[16/10] w-full transition-transform duration-300 group-hover:scale-[1.03]'
                    />
                    <div className='pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/45 to-transparent' />
                    <div className='absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5'>
                      {isProgram ? (
                        <span className='inline-flex items-center gap-1 rounded-full bg-primary/95 px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground shadow-xs backdrop-blur-md'>
                          <Layers aria-hidden='true' className='size-3' />
                          {c.programBadge}
                        </span>
                      ) : firstTag ? (
                        <span className='inline-flex max-w-[12rem] items-center truncate rounded-full bg-card/90 px-2.5 py-0.5 text-[11px] font-medium text-foreground ring-1 ring-border/60 backdrop-blur-md shadow-xs'>
                          {firstTag}
                        </span>
                      ) : null}
                      {isProgram && item.staged ? (
                        <span className='inline-flex items-center rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm'>
                          {c.stagedBadge}
                        </span>
                      ) : null}
                      {item.enrollmentMode === 'APPROVAL_REQUIRED' && !item.enrolled ? (
                        <span className='inline-flex items-center rounded-full bg-warning/95 px-2 py-0.5 text-[10px] font-semibold text-warning-foreground shadow-xs backdrop-blur-sm'>
                          {c.approvalRequiredBadge}
                        </span>
                      ) : null}
                    </div>
                    {item.code ? (
                      <span className='absolute bottom-2 left-2.5 rounded-md bg-black/55 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-sm'>
                        {item.code}
                      </span>
                    ) : null}
                  </Link>

                  <div className='flex flex-1 flex-col justify-between gap-3.5 p-4'>
                    <div className='space-y-2'>
                      <Link href={href} className='block'>
                        <h2 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug text-foreground transition-colors group-hover:text-primary'>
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
                            <Layers aria-hidden='true' className='size-3.5 text-primary' />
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
                        className='inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors hover:text-primary/80'
                      >
                        <span>
                          {isProgram
                            ? c.viewProgram
                            : item.enrolled
                              ? c.continueLearning
                              : c.viewCourse}
                        </span>
                        <ArrowRight aria-hidden='true' className='size-3.5 transition-transform group-hover:translate-x-0.5' />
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
                      className='pointer-events-none absolute top-2.5 right-0 bottom-0 left-2.5 rounded-2xl border border-border/70 bg-muted/70 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:translate-y-0.5'
                    />
                    <div
                      aria-hidden='true'
                      className='pointer-events-none absolute top-1.25 right-1.25 bottom-1.25 left-1.25 rounded-2xl border border-border/90 bg-card/85 shadow-2xs transition-transform duration-200 group-hover:translate-x-0.5 group-hover:translate-y-0.5'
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
        ) : (
          <Card className={cn('overflow-hidden rounded-2xl transition-opacity', loading && 'opacity-60')}>
            <CardContent className='divide-y p-0'>
              {items.map((item) => {
                const isProgram = item.kind === 'program';
                const href = isProgram ? `/programs/${item.id}` : `/courses/${item.id}`;
                const plainDescription = stripHtmlToText(item.description);
                const firstTag = item.tags[0]?.nameI18n
                  ? resolveMultiLang(item.tags[0].nameI18n, locale)
                  : null;
                return (
                  <Link
                    key={`${item.kind}:${item.id}`}
                    href={href}
                    className='group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center'
                  >
                    <div className='flex min-w-0 flex-1 items-start gap-3 sm:items-center'>
                      <CourseCover
                        src={item.imageUrl}
                        title={item.title}
                        alt=''
                        className='aspect-[16/10] w-20 shrink-0 rounded-lg'
                      />
                      <div className='min-w-0 flex-1 space-y-1'>
                        <div className='flex flex-wrap items-center gap-1.5'>
                          <h2 className='truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary'>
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
                          <p className='line-clamp-1 text-xs text-muted-foreground'>{plainDescription}</p>
                        ) : null}
                        <div className='flex items-center gap-3 text-[11px] text-muted-foreground'>
                          <span>
                            {isProgram ? c.coursesInProgram(item.courseCount) : c.lessonsCount(item.lessonCount)}
                          </span>
                          <span>·</span>
                          <span>{c.enrolledCount(item.enrollmentCount)}</span>
                        </div>
                      </div>
                    </div>
                    <div className='flex shrink-0 items-center justify-between gap-3 border-t pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0'>
                      <EnrollmentPill
                        enrolled={item.enrolled}
                        requestStatus={item.requestStatus}
                        enrolledLabel={c.enrolledBadge}
                        notEnrolledLabel={c.notEnrolledBadge}
                        pendingLabel={c.pendingApprovalBadge}
                        rejectedLabel={c.rejectedBadge}
                      />
                      <ArrowRight aria-hidden='true' className='size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary' />
                    </div>
                  </Link>
                );
              })}
            </CardContent>
          </Card>
        )}

        {/* Footer Pagination Bar (Shared PaginationBar, Backend-driven) */}
        {!error && pagination.total > 0 ? (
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
        ) : null}
      </div>
    </main>
  );

  if (sessionStatus === 'authenticated') {
    return <LearningCenterShell unreadNotifications={0}>{content}</LearningCenterShell>;
  }

  return (
    <div className='flex min-h-screen flex-col bg-background'>
      <MainNav />
      {content}
      <Footer />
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
  const isPending = !enrolled && requestStatus === 'PENDING';
  const isRejected = !enrolled && requestStatus === 'REJECTED';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap',
        enrolled
          ? 'bg-success-soft text-success'
          : isPending
            ? 'bg-warning-soft text-warning'
            : isRejected
              ? 'bg-destructive-soft text-destructive'
              : 'bg-muted text-muted-foreground',
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'size-1.5 rounded-full',
          enrolled
            ? 'bg-success'
            : isPending
              ? 'bg-warning'
              : isRejected
                ? 'bg-destructive'
                : 'bg-muted-foreground/70',
        )}
      />
      {enrolled
        ? enrolledLabel
        : isPending
          ? pendingLabel
          : isRejected
            ? rejectedLabel
            : notEnrolledLabel}
    </span>
  );
}
