"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { moveItem } from "@/lib/admin-course-builder";
import { isCanceledError } from "@/lib/api-error";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  ProgramCourseOption,
  ProgramPayload,
} from "@/types/admin-course-builder";

const COURSE_OPTIONS_URL = "/admin/programs/course-options";
const PAGE_SIZE = 30;
const ALL_TAGS = "__all_tags__";

export function ProgramCoursesPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: ProgramPayload["courses"];
  onChange: (value: ProgramPayload["courses"]) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useLocale();
  const p = t.programs;
  const id = useId();
  const [options, setOptions] = useState<ProgramCourseOption[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [tagId, setTagId] = useState<string>(ALL_TAGS);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api
      .get<ProgramCourseOption[]>(COURSE_OPTIONS_URL, { signal })
      .then(({ data }) => {
        if (!signal.aborted) {
          setOptions(data);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (!signal.aborted && !isCanceledError(cause)) setError(cause);
      });
    return () => {
      controller.abort();
    };
  }, [revision]);

  const selectedIds = useMemo(
    () => new Set(value.map((item) => item.courseId)),
    [value],
  );

  const publishedCourses = useMemo(
    () => (options ?? []).filter((course) => course.status === "PUBLISHED"),
    [options],
  );

  const tags = useMemo(() => {
    const unique = new Map<string, ProgramCourseOption["tags"][number]>();
    for (const course of publishedCourses) {
      for (const tag of course.tags) unique.set(tag.id, tag);
    }
    return [...unique.values()].sort((a, b) =>
      resolveMultiLang(a.nameI18n, locale).localeCompare(
        resolveMultiLang(b.nameI18n, locale),
      ),
    );
  }, [locale, publishedCourses]);

  const filteredCourses = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return publishedCourses.filter((course) => {
      if (selectedIds.has(course.id)) return false;
      if (tagId !== ALL_TAGS && !course.tags.some((tag) => tag.id === tagId)) {
        return false;
      }
      if (!needle) return true;
      return `${course.title} ${course.code ?? ""}`
        .toLocaleLowerCase()
        .includes(needle);
    });
  }, [publishedCourses, search, selectedIds, tagId]);

  const visibleCourses = filteredCourses.slice(0, visibleCount);
  const selectedCourses = useMemo(() => {
    const byId = new Map((options ?? []).map((course) => [course.id, course]));
    return value.map((item) => ({
      ...item,
      title: byId.get(item.courseId)?.title ?? item.courseId,
    }));
  }, [options, value]);

  const requiredCount = value.filter((item) => item.isRequired).length;
  const electiveCount = value.length - requiredCount;
  const update = (items: typeof value) =>
    onChange(items.map((item, order) => ({ ...item, order })));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{p.courses}</h3>
          <p className="text-xs text-muted-foreground">{p.publishedOnlyHint}</p>
        </div>
        <p className="text-xs font-medium text-muted-foreground">
          {p.courseSummary(value.length, requiredCount, electiveCount)}
        </p>
      </div>

      <EnterpriseState
        loading={options === null && error === null}
        error={error}
        retry={() => {
          setError(null);
          setRevision((current) => current + 1);
        }}
      >
        {options ? (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <section
              aria-labelledby={`${id}-available-heading`}
              className="min-w-0 space-y-3 rounded-xl border bg-muted/15 p-3 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h4
                  id={`${id}-available-heading`}
                  className="text-sm font-semibold"
                >
                  {p.availableCourses}
                </h4>
                <span className="text-xs text-muted-foreground">
                  {p.availableCourseCount(
                    visibleCourses.length,
                    filteredCourses.length,
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-36 flex-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id={`${id}-search`}
                    type="search"
                    aria-label={p.searchCourses}
                    placeholder={p.searchCourses}
                    className="h-9 pl-8 text-xs"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setVisibleCount(PAGE_SIZE);
                    }}
                  />
                </div>
                {tags.length > 0 ? (
                  <Select
                    value={tagId}
                    onValueChange={(next) => {
                      setTagId(next);
                      setVisibleCount(PAGE_SIZE);
                    }}
                  >
                    <SelectTrigger
                      id={`${id}-tag`}
                      aria-label={p.filterCourseTag}
                      className="h-9 w-36 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL_TAGS}>{p.allCourseTags}</SelectItem>
                      {tags.map((tag) => (
                        <SelectItem key={tag.id} value={tag.id}>
                          {resolveMultiLang(tag.nameI18n, locale)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : null}
              </div>

              {visibleCourses.length ? (
                <ul className="divide-y rounded-lg border bg-card">
                  {visibleCourses.map((course) => (
                    <li
                      key={course.id}
                      className="flex min-w-0 items-center gap-2 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          title={course.title}
                          className="truncate text-sm font-medium"
                        >
                          {course.title}
                        </p>
                        {course.code ? (
                          <p className="font-mono text-[11px] text-muted-foreground">
                            {course.code}
                          </p>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        className="size-7 shrink-0 rounded-full"
                        aria-label={`${p.addCourse}: ${course.title}`}
                        title={p.addCourse}
                        disabled={disabled}
                        onClick={() =>
                          update([
                            ...value,
                            {
                              courseId: course.id,
                              order: value.length,
                              isRequired: true,
                            },
                          ])
                        }
                      >
                        <Plus aria-hidden="true" className="size-3.5" />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                  {p.noAvailableCourses}
                </p>
              )}

              {visibleCourses.length < filteredCourses.length ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={disabled}
                  onClick={() =>
                    setVisibleCount((current) => current + PAGE_SIZE)
                  }
                >
                  {p.showMoreAvailableCourses(
                    filteredCourses.length - visibleCourses.length,
                  )}
                </Button>
              ) : null}
            </section>

            <section
              aria-labelledby={`${id}-selected-heading`}
              className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4"
            >
              <h4
                id={`${id}-selected-heading`}
                className="text-sm font-semibold"
              >
                {p.selectedCourses}
              </h4>
              {selectedCourses.length ? (
                <AdminSortableList
                  items={selectedCourses}
                  getKey={(item) => item.courseId}
                  getLabel={(item) => item.title}
                  disabled={disabled}
                  onReorder={(from, to) => update(moveItem(value, from, to))}
                  className="space-y-1.5"
                  itemClassName="flex min-w-0 items-center gap-2 rounded-lg border bg-background px-2.5 py-2"
                  renderItem={(item, _index, { handle }) => (
                    <>
                      {handle}
                      <span
                        title={item.title}
                        className="min-w-0 flex-1 truncate text-sm font-medium"
                      >
                        {item.title}
                      </span>
                      <button
                        type="button"
                        disabled={disabled}
                        aria-pressed={item.isRequired}
                        aria-label={`${item.isRequired ? p.required : p.elective}: ${item.title}`}
                        onClick={() =>
                          update(
                            value.map((row) =>
                              row.courseId === item.courseId
                                ? { ...row, isRequired: !item.isRequired }
                                : row,
                            ),
                          )
                        }
                        className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                          item.isRequired
                            ? "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300"
                            : "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {item.isRequired ? p.required : p.elective}
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={p.removeCourse(item.title)}
                        title={p.removeCourse(item.title)}
                        disabled={disabled}
                        onClick={() =>
                          update(
                            value.filter(
                              (row) => row.courseId !== item.courseId,
                            ),
                          )
                        }
                      >
                        <X aria-hidden="true" className="size-3.5" />
                      </Button>
                    </>
                  )}
                />
              ) : (
                <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
                  {p.noCourses}
                </p>
              )}
            </section>
          </div>
        ) : null}
      </EnterpriseState>
    </div>
  );
}
