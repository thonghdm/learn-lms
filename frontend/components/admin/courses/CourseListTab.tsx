"use client";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useAuth } from "@/hooks/useAuth";
import { enterpriseError } from "@/lib/admin-enterprise";
import { LearnerOrderModal } from "./LearnerOrderModal";
import type { Tag } from "@/types/admin-tags-media";
import type { EnterpriseUser } from "@/types/admin-org-rbac";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookOpen, ArrowUpDown, RotateCcw, SearchX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { InlineLoading } from "@/components/ui/loading";
import { TableSkeleton } from "@/components/admin/admin-ui";
import { CourseTable } from "@/components/admin/CourseTable";
import { CoursePagination } from "@/components/admin/courses/CoursePagination";
import { CourseQuickViewDrawer } from "@/components/admin/courses/CourseQuickViewDrawer";
import { CourseToolbar } from "@/components/admin/courses/CourseToolbar";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AdminCourseItem,
  AdminCourseSort,
  AdminCoursesPaginatedResponse,
  AdminInstructor,
  CourseStatus,
} from "@/types";

const VALID_STATUSES = new Set(["ALL", "DRAFT", "PUBLISHED", "ARCHIVED"]);
const VALID_SORTS = new Set<AdminCourseSort>([
  "display_order",
  "updated_desc",
  "created_desc",
  "title_asc",
  "title_desc",
]);
const VALID_PAGE_SIZES = new Set([10, 20, 50]);

export function CourseListTab() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { intlTag, locale, t } = useLocale();
  const dict = t.courses;
  const { user } = useAuth();
  const actor = useAdminResource<EnterpriseUser>(
    user && user.role !== "admin" ? `/admin/users/${user.id}` : null,
  );
  const canReorder =
    user?.role === "admin" ||
    actor.data?.roles?.some((role) => role.isSystemAdmin);

  // Parse canonical state from URL query parameters
  const urlSearch = searchParams.get("search") ?? "";
  const rawStatus = (searchParams.get("status") ?? "ALL").toUpperCase();
  const status = (VALID_STATUSES.has(rawStatus) ? rawStatus : "ALL") as
    | "ALL"
    | CourseStatus;
  const tagId = searchParams.get("tagId") ?? "";
  const tags = useCourseOptions<Tag>("/admin/tags");
  const [orderOpen, setOrderOpen] = useState(false);
  const instructorId = searchParams.get("instructorId") ?? "";
  const rawSort = searchParams.get("sort") as AdminCourseSort | null;
  const sort: AdminCourseSort =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "display_order";
  const parsedPage = Number(searchParams.get("page") ?? "1");
  const page = Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const parsedPageSize = Number(searchParams.get("pageSize") ?? "10");
  const pageSize = VALID_PAGE_SIZES.has(parsedPageSize) ? parsedPageSize : 10;

  const [searchDraft, setSearchDraft] = useState({
    url: urlSearch,
    value: urlSearch,
  });
  const searchInput =
    searchDraft.url === urlSearch ? searchDraft.value : urlSearch;
  const setSearchInput = (value: string) =>
    setSearchDraft({ url: urlSearch, value });
  const [busyCourseId, setBusyCourseId] = useState<string | null>(null);
  const busyLockRef = useRef(false);

  const [viewingCourse, setViewingCourse] = useState<AdminCourseItem | null>(
    null,
  );

  const updateQueryParams = useCallback(
    (
      updates: Record<string, string | number | null | undefined>,
      resetPage = false,
    ) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (
          value === undefined ||
          value === null ||
          value === "" ||
          (key === "status" && value === "ALL") ||
          (key === "sort" && value === "display_order") ||
          (key === "page" && Number(value) <= 1) ||
          (key === "pageSize" && Number(value) === 10)
        ) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      if (resetPage) next.delete("page");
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

  const params = new URLSearchParams({
    paginated: "true",
    page: String(page),
    pageSize: String(pageSize),
    sort,
  });
  if (urlSearch) params.set("search", urlSearch);
  if (status !== "ALL") params.set("status", status);
  if (instructorId) params.set("instructorId", instructorId);
  if (tagId) params.set("tagId", tagId);
  const resource = useAdminResource<AdminCoursesPaginatedResponse>(
    `/admin/courses?${params}`,
    { keepPreviousData: true },
  );
  const { reload } = resource;
  const instructorResource =
    useAdminResource<(AdminInstructor & { role: string })[]>("/admin/users");
  const instructors = (instructorResource.data ?? []).filter(
    (user) => user.role === "instructor" || user.role === "admin",
  );
  const courses = resource.data?.items ?? [];
  const pagination = resource.data?.pagination ?? {
    page,
    pageSize,
    total: 0,
    totalPages: 1,
  };
  const counts = resource.data?.counts ?? {
    all: 0,
    published: 0,
    draft: 0,
    archived: 0,
  };
  const isLoading = resource.isInitialLoading;
  const loadError = resource.error ? enterpriseError(resource.error, t) : null;
  useEffect(() => {
    if (
      resource.data &&
      resource.data.pagination.page > resource.data.pagination.totalPages
    )
      updateQueryParams({ page: resource.data.pagination.totalPages });
  }, [resource.data, updateQueryParams]);

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        searchInput.trim() ||
        urlSearch ||
        status !== "ALL" ||
        instructorId ||
        tagId ||
        sort !== "display_order",
      ),
    [searchInput, urlSearch, status, instructorId, sort, tagId],
  );

  const handleResetFilters = () => {
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  };

  const handleDuplicateCourse = async (course: AdminCourseItem) => {
    if (busyLockRef.current) return;
    busyLockRef.current = true;
    setBusyCourseId(course.id);
    try {
      const res = await api.post<AdminCourseItem>(
        `/admin/courses/${course.id}/duplicate`,
      );
      toast.success(dict.toasts.duplicated(res.data.title));
      void reload();
    } catch (error) {
      const classified = classifyApiError(error);
      toast.error(
        classified.kind === "conflict" || classified.kind === "validation"
          ? enterpriseError(error, t)
          : getLocalizedApiError(error, t, { isCriticalNonIdempotent: true }),
      );
      if (classified.isUncertainOutcome) {
        void reload();
      }
      throw error;
    } finally {
      busyLockRef.current = false;
      setBusyCourseId(null);
    }
  };

  const handleChangeStatus = async (
    course: AdminCourseItem,
    nextStatus: CourseStatus,
  ) => {
    if (busyLockRef.current) return;
    busyLockRef.current = true;
    setBusyCourseId(course.id);
    try {
      const res = await api.patch<AdminCourseItem>(
        `/admin/courses/${course.id}/status`,
        {
          status: nextStatus,
        },
      );
      toast.success(dict.toasts.statusUpdated(dict.status[nextStatus]));
      if (viewingCourse?.id === course.id) setViewingCourse(res.data);
      void reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      throw error;
    } finally {
      busyLockRef.current = false;
      setBusyCourseId(null);
    }
  };

  const handleDeleteCourse = async (course: AdminCourseItem) => {
    if (busyLockRef.current) return;
    busyLockRef.current = true;
    setBusyCourseId(course.id);
    try {
      await api.delete(`/admin/courses/${course.id}`);
      toast.success(dict.toasts.deleted);
      if (viewingCourse?.id === course.id) setViewingCourse(null);
      void reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      throw error;
    } finally {
      busyLockRef.current = false;
      setBusyCourseId(null);
    }
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <EnterpriseSelect
          aria-label={t.courseBuilder.tags}
          disabled={tags.loading || Boolean(tags.error)}
          value={tagId}
          onValueChange={(value) => updateQueryParams({ tagId: value }, true)}
          options={[
            { value: "", label: t.courseBuilder.allTags },
            ...tags.data.map((tag) => ({
              value: tag.id,
              label: resolveMultiLang(tag.nameI18n, locale),
            })),
          ]}
        />
        {canReorder ? (
          <Button
            variant="outline"
            className="sm:ml-auto"
            onClick={() => setOrderOpen(true)}
          >
            <ArrowUpDown aria-hidden />
            {t.courseBuilder.learnerOrder}
          </Button>
        ) : null}
      </div>
      <CourseToolbar
        dict={dict}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        status={status}
        onStatusChange={(val) => updateQueryParams({ status: val }, true)}
        instructorId={instructorId}
        onInstructorChange={(val) =>
          updateQueryParams({ instructorId: val }, true)
        }
        sort={sort}
        onSortChange={(val) => updateQueryParams({ sort: val }, true)}
        instructors={instructors}
        counts={counts}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={handleResetFilters}
      />

      <InlineLoading active={resource.isRefreshing} />
      {isLoading ? (
        <TableSkeleton label={dict.table.loadingLabel} columns={8} />
      ) : loadError ? (
        <ErrorState
          title={dict.states.errorTitle}
          message={loadError}
          retryLabel={t.common.admin.retry}
          onRetry={() => void reload()}
        />
      ) : courses.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            icon={SearchX}
            title={dict.states.noResultsTitle}
            description={dict.states.noResultsDescription}
            action={
              <Button variant="outline" onClick={handleResetFilters}>
                <RotateCcw aria-hidden="true" />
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
              <Button onClick={() => router.push("/admin/courses/new")}>
                <BookOpen aria-hidden="true" />
                {dict.page.createButton}
              </Button>
            }
          />
        )
      ) : (
        <div
          aria-busy={resource.isRefreshing || undefined}
          className={
            resource.isRefreshing ? "space-y-4 opacity-80" : "space-y-4"
          }
        >
          <CourseTable
            courses={courses}
            dict={dict}
            intlTag={intlTag}
            busyCourseId={busyCourseId}
            onView={(course) => setViewingCourse(course)}
            onEdit={(course) => router.push(`/admin/courses/${course.id}`)}
            onDuplicate={handleDuplicateCourse}
            onChangeStatus={handleChangeStatus}
            onDelete={handleDeleteCourse}
          />

          <CoursePagination
            disabled={resource.loading}
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={pagination.total}
            totalPages={pagination.totalPages}
            onPageChange={(nextPage) => updateQueryParams({ page: nextPage })}
            onPageSizeChange={(nextPageSize) =>
              updateQueryParams({ pageSize: nextPageSize }, true)
            }
            dict={dict}
          />
        </div>
      )}

      <CourseQuickViewDrawer
        courseId={viewingCourse?.id ?? null}
        initialCourse={viewingCourse}
        open={Boolean(viewingCourse)}
        onOpenChange={(open) => !open && setViewingCourse(null)}
        dict={dict}
        intlTag={intlTag}
      />

      {canReorder && orderOpen ? (
        <LearnerOrderModal
          onClose={() => setOrderOpen(false)}
          onSaved={() => {
            setOrderOpen(false);
            if (sort === "display_order") reload();
            else updateQueryParams({ sort: "display_order" }, true);
          }}
        />
      ) : null}
    </div>
  );
}
