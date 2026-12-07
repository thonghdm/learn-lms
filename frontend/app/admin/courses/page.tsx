'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, Languages, Plus, RotateCcw, SearchX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { AdminPageHeader, TableSkeleton, getErrorMessage } from '@/components/admin/admin-ui';
import { CourseTable } from '@/components/admin/CourseTable';
import { CreateCourseModal } from '@/components/admin/CreateCourseModal';
import { EditCourseModal } from '@/components/admin/EditCourseModal';
import { CoursePagination } from '@/components/admin/courses/CoursePagination';
import { CourseQuickViewDrawer } from '@/components/admin/courses/CourseQuickViewDrawer';
import { CourseToolbar } from '@/components/admin/courses/CourseToolbar';
import api from '@/lib/api';
import { adminCoursesDictionary } from '@/lib/i18n/admin-courses';
import { SUPPORTED_LOCALES } from '@/lib/i18n/types';
import { useLocale } from '@/lib/i18n/use-locale';
import {
  AdminCourseItem,
  AdminCourseSort,
  AdminCoursesPaginatedResponse,
  AdminInstructor,
  CourseStatus,
  CreateCourseData,
  UpdateCourseData,
} from '@/types';

const VALID_STATUSES = new Set(['ALL', 'DRAFT', 'PUBLISHED', 'ARCHIVED']);
const VALID_SORTS = new Set<AdminCourseSort>([
  'updated_desc',
  'created_desc',
  'title_asc',
  'title_desc',
]);
const VALID_PAGE_SIZES = new Set([10, 20, 50]);

function CoursesManagementContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { locale, setLocale, intlTag } = useLocale();
  const dict = adminCoursesDictionary[locale];

  // Parse canonical state from URL query parameters
  const urlSearch = searchParams.get('search') ?? '';
  const rawStatus = (searchParams.get('status') ?? 'ALL').toUpperCase();
  const status = (VALID_STATUSES.has(rawStatus) ? rawStatus : 'ALL') as 'ALL' | CourseStatus;
  const instructorId = searchParams.get('instructorId') ?? '';
  const rawSort = searchParams.get('sort') as AdminCourseSort | null;
  const sort: AdminCourseSort = rawSort && VALID_SORTS.has(rawSort) ? rawSort : 'updated_desc';
  const parsedPage = Number(searchParams.get('page') ?? '1');
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const parsedPageSize = Number(searchParams.get('pageSize') ?? '10');
  const pageSize = VALID_PAGE_SIZES.has(parsedPageSize) ? parsedPageSize : 10;

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [courses, setCourses] = useState<AdminCourseItem[]>([]);
  const [instructors, setInstructors] = useState<AdminInstructor[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [counts, setCounts] = useState({ all: 0, published: 0, draft: 0, archived: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<AdminCourseItem | null>(null);
  const [viewingCourse, setViewingCourse] = useState<AdminCourseItem | null>(null);

  const requestSeq = useRef(0);

  // Sync external URL navigation (back/forward) into controlled search input
  useEffect(() => {
    setSearchInput(urlSearch);
  }, [urlSearch]);

  const updateQueryParams = useCallback(
    (updates: Record<string, string | number | null | undefined>, resetPage = false) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (
          value === undefined ||
          value === null ||
          value === '' ||
          (key === 'status' && value === 'ALL') ||
          (key === 'sort' && value === 'updated_desc') ||
          (key === 'page' && Number(value) <= 1) ||
          (key === 'pageSize' && Number(value) === 10)
        ) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      if (resetPage) next.delete('page');
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Debounce search input -> URL query param
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlSearch) return;
    const timer = window.setTimeout(() => {
      updateQueryParams({ search: trimmed }, true);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlSearch, updateQueryParams]);

  const fetchCourses = useCallback(
    async (showSkeleton = true) => {
      const seq = ++requestSeq.current;
      if (showSkeleton) setIsLoading(true);
      setLoadError(null);
      try {
        const params: Record<string, string | number> = {
          paginated: 'true',
          page,
          pageSize,
          sort,
        };
        if (urlSearch) params.search = urlSearch;
        if (status !== 'ALL') params.status = status;
        if (instructorId) params.instructorId = instructorId;

        const response = await api.get<AdminCoursesPaginatedResponse>('/admin/courses', { params });
        if (seq !== requestSeq.current) return;

        setCourses(response.data.items);
        setPagination(response.data.pagination);
        setCounts(response.data.counts);

        // If deleting/filtering left us past the last page, step back cleanly
        if (response.data.pagination.page > response.data.pagination.totalPages) {
          updateQueryParams({ page: response.data.pagination.totalPages });
        }
      } catch (error) {
        if (seq !== requestSeq.current) return;
        setLoadError(getErrorMessage(error, dict.states.loadFailed));
      } finally {
        if (seq === requestSeq.current) setIsLoading(false);
      }
    },
    [page, pageSize, sort, urlSearch, status, instructorId, dict.states.loadFailed, updateQueryParams],
  );

  const fetchInstructors = useCallback(async () => {
    try {
      const response = await api.get<(AdminInstructor & { role: string })[]>('/admin/users');
      setInstructors(
        response.data.filter(user => user.role === 'instructor' || user.role === 'admin'),
      );
    } catch (error) {
      toast.error(getErrorMessage(error, dict.states.instructorsLoadFailed));
    }
  }, [dict.states.instructorsLoadFailed]);

  useEffect(() => {
    void fetchCourses();
  }, [fetchCourses]);

  useEffect(() => {
    void fetchInstructors();
  }, [fetchInstructors]);

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        searchInput.trim() ||
          urlSearch ||
          status !== 'ALL' ||
          instructorId ||
          sort !== 'updated_desc',
      ),
    [searchInput, urlSearch, status, instructorId, sort],
  );

  const handleResetFilters = () => {
    setSearchInput('');
    router.replace(pathname, { scroll: false });
  };

  const handleCreateCourse = async (courseData: CreateCourseData) => {
    try {
      await api.post('/admin/courses', courseData);
      toast.success(dict.toasts.created(courseData.title));
      setIsCreateModalOpen(false);
      void fetchCourses(false);
    } catch (error) {
      throw new Error(getErrorMessage(error, dict.toasts.createFailed));
    }
  };

  const handleUpdateCourse = async (id: string, courseData: UpdateCourseData) => {
    try {
      const res = await api.patch<AdminCourseItem>(`/admin/courses/${id}`, courseData);
      toast.success(dict.toasts.updated);
      setEditingCourse(null);
      if (viewingCourse?.id === id) setViewingCourse(res.data);
      void fetchCourses(false);
    } catch (error) {
      throw new Error(getErrorMessage(error, dict.toasts.updateFailed));
    }
  };

  const handleDuplicateCourse = async (course: AdminCourseItem) => {
    if (busyCourseId) return;
    setBusyCourseId(course.id);
    try {
      const res = await api.post<AdminCourseItem>(`/admin/courses/${course.id}/duplicate`);
      toast.success(dict.toasts.duplicated(res.data.title));
      void fetchCourses(false);
    } catch (error) {
      toast.error(getErrorMessage(error, dict.toasts.duplicateFailed));
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleChangeStatus = async (course: AdminCourseItem, nextStatus: CourseStatus) => {
    if (busyCourseId) return;
    setBusyCourseId(course.id);
    try {
      const res = await api.patch<AdminCourseItem>(`/admin/courses/${course.id}/status`, {
        status: nextStatus,
      });
      toast.success(dict.toasts.statusUpdated(dict.status[nextStatus]));
      if (viewingCourse?.id === course.id) setViewingCourse(res.data);
      void fetchCourses(false);
    } catch (error) {
      toast.error(getErrorMessage(error, dict.toasts.statusUpdateFailed));
      throw error;
    } finally {
      setBusyCourseId(null);
    }
  };

  const handleDeleteCourse = async (course: AdminCourseItem) => {
    if (busyCourseId) return;
    setBusyCourseId(course.id);
    try {
      await api.delete(`/admin/courses/${course.id}`);
      toast.success(dict.toasts.deleted);
      if (viewingCourse?.id === course.id) setViewingCourse(null);
      void fetchCourses(false);
    } catch (error) {
      toast.error(getErrorMessage(error, dict.toasts.deleteFailed));
      throw error;
    } finally {
      setBusyCourseId(null);
    }
  };

  const headerActions = (
    <div className='flex items-center gap-2'>
      <div
        role='group'
        aria-label={dict.page.languageLabel}
        className='inline-flex items-center rounded-lg border bg-card p-0.5 text-xs'
      >
        <Languages aria-hidden='true' className='ml-1.5 mr-1 size-3.5 text-muted-foreground' />
        {SUPPORTED_LOCALES.map(item => (
          <button
            key={item.value}
            type='button'
            onClick={() => setLocale(item.value)}
            aria-pressed={locale === item.value}
            className={`rounded-md px-2 py-1 font-medium transition-colors ${
              locale === item.value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {item.shortLabel}
          </button>
        ))}
      </div>

      <Button onClick={() => setIsCreateModalOpen(true)}>
        <Plus aria-hidden='true' />
        {dict.page.createButton}
      </Button>
    </div>
  );

  return (
    <div>
      <AdminPageHeader
        eyebrow={dict.page.eyebrow}
        title={dict.page.title}
        description={dict.page.description}
        action={headerActions}
      />

      <CourseToolbar
        dict={dict}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        status={status}
        onStatusChange={val => updateQueryParams({ status: val }, true)}
        instructorId={instructorId}
        onInstructorChange={val => updateQueryParams({ instructorId: val }, true)}
        sort={sort}
        onSortChange={val => updateQueryParams({ sort: val }, true)}
        instructors={instructors}
        counts={counts}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      />

      {isLoading ? (
        <TableSkeleton label={dict.table.loadingLabel} columns={6} />
      ) : loadError ? (
        <ErrorState
          title={dict.states.errorTitle}
          message={loadError}
          onRetry={() => void fetchCourses()}
        />
      ) : courses.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            icon={SearchX}
            title={dict.states.noResultsTitle}
            description={dict.states.noResultsDescription}
            action={
              <Button variant='outline' onClick={handleResetFilters}>
                <RotateCcw aria-hidden='true' />
                {dict.toolbar.resetFilters}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={BookOpen}
            title={dict.states.emptyTitle}
            description={dict.states.emptyDescription}
            action={
              <Button onClick={() => setIsCreateModalOpen(true)}>
                <Plus aria-hidden='true' />
                {dict.page.createButton}
              </Button>
            }
          />
        )
      ) : (
        <>
          <CourseTable
            courses={courses}
            dict={dict}
            intlTag={intlTag}
            busyCourseId={busyCourseId}
            onView={course => setViewingCourse(course)}
            onEdit={course => setEditingCourse(course)}
            onDuplicate={handleDuplicateCourse}
            onChangeStatus={handleChangeStatus}
            onDelete={handleDeleteCourse}
          />

          <CoursePagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            onPageChange={nextPage => updateQueryParams({ page: nextPage })}
            onPageSizeChange={nextPageSize =>
              updateQueryParams({ pageSize: nextPageSize }, true)
            }
            dict={dict}
          />
        </>
      )}

      <CourseQuickViewDrawer
        courseId={viewingCourse?.id ?? null}
        initialCourse={viewingCourse}
        open={Boolean(viewingCourse)}
        onOpenChange={open => !open && setViewingCourse(null)}
        onEdit={course => setEditingCourse(course)}
        dict={dict}
        intlTag={intlTag}
      />

      <CreateCourseModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={handleCreateCourse}
        instructors={instructors}
        dict={dict}
      />

      {editingCourse ? (
        <EditCourseModal
          course={editingCourse}
          instructors={instructors}
          isOpen={Boolean(editingCourse)}
          onClose={() => setEditingCourse(null)}
          onSubmit={data => handleUpdateCourse(editingCourse.id, data)}
          dict={dict}
        />
      ) : null}
    </div>
  );
}

export default function CoursesManagement() {
  return (
    <Suspense fallback={<TableSkeleton label='Loading courses' columns={6} />}>
      <CoursesManagementContent />
    </Suspense>
  );
}
