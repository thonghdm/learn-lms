"use client";
import { useRef, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { allPages } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
export function useCourseOptions<T>(url: string | null) {
  const [state, setState] = useState<{
    url: string | null;
    data: T[];
    error: unknown;
  }>({ url: null, data: [], error: null });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    allPages<T>(url, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ url, data, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ url, data: [], error });
      });
    return () => controller.abort();
  }, [url, revision]);
  return {
    data: state.url === url ? state.data : [],
    error: state.url === url ? state.error : null,
    loading: Boolean(url && state.url !== url),
    reload: () => {
      setState({ url: null, data: [], error: null });
      setRevision((n) => n + 1);
    },
  };
}
export function useBuilderMutation() {
  const { t } = useLocale();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async <T,>(
    work: () => Promise<T>,
    success: string | ((result: T) => string) = t.common.admin.saved,
  ) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      const result = await work();
      toast.success(typeof success === "function" ? success(result) : success);
      return true;
    } catch (error) {
      toast.error(enterpriseError(error, t));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { busy, run };
}
export function useDirtyForm(
  dirty: boolean,
  onDirtyChange?: (dirty: boolean) => void,
) {
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}
export function useListPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const changeSearch = useCallback((value: string) => {
    setSearch(value);
    setPage(1);
  }, []);
  return {
    search,
    page,
    pageSize,
    setPage,
    setSearch: changeSearch,
    setPageSize: (size: number) => {
      setPageSize(size);
      setPage(1);
    },
  };
}
