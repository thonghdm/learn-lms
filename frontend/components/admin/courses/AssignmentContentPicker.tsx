"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronUp,
  Layers,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentCourseOption,
  AssignmentProgramOption,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";

type ContentOption = AssignmentCourseOption | AssignmentProgramOption;
type ContentMode = "course" | "program";

const RENDER_BATCH = 40;
const MAX_CHIPS = 8;

const ICON_TONES = [
  "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  "bg-amber-500/15 text-amber-600 dark:text-amber-300",
  "bg-indigo-500/15 text-indigo-600 dark:text-indigo-300",
  "bg-violet-500/15 text-violet-600 dark:text-violet-300",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  "bg-rose-500/15 text-rose-600 dark:text-rose-300",
] as const;

export function AssignmentContentPicker({
  mode,
  options,
  selectedIds,
  onChange,
}: {
  mode: ContentMode;
  options: CourseAssignmentOptions;
  selectedIds: string[];
  onChange: (ids: string[]) => void;
}) {
  const { t, locale } = useLocale();
  const copy = t.courseAssignments.studio.content;
  const [expanded, setExpanded] = useState(false);
  const [onlySelected, setOnlySelected] = useState(false);
  const [search, setSearch] = useState("");
  const [tagFilter, setTagFilter] = useState("ALL");
  const [renderLimit, setRenderLimit] = useState(RENDER_BATCH);

  const items: ContentOption[] = useMemo(
    () =>
      mode === "course"
        ? (options.courses ?? [])
        : (options.programs ?? []).filter(
            (program) => program.status !== "ARCHIVED",
          ),
    [mode, options.courses, options.programs],
  );

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const tags = useMemo(() => {
    if (mode !== "course") return [];
    const byId = new Map(
      (options.courses ?? []).flatMap((course) =>
        course.tags.map((tag) => [tag.id, tag] as const),
      ),
    );
    return [...byId.values()].sort((left, right) =>
      resolveMultiLang(left.nameI18n, locale).localeCompare(
        resolveMultiLang(right.nameI18n, locale),
        locale,
      ),
    );
  }, [locale, mode, options.courses]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase(locale);
    return items.filter((item) => {
      if (onlySelected && !selectedSet.has(item.id)) return false;
      const itemTags = "tags" in item ? item.tags : [];
      if (
        tagFilter !== "ALL" &&
        !itemTags.some((tag) => tag.id === tagFilter)
      ) {
        return false;
      }
      if (!keyword) return true;
      const searchable = [
        item.title,
        item.code ?? "",
        ...itemTags.map((tag) => resolveMultiLang(tag.nameI18n, locale)),
      ]
        .join(" ")
        .toLocaleLowerCase(locale);
      return searchable.includes(keyword);
    });
  }, [items, locale, onlySelected, search, selectedSet, tagFilter]);

  const visibleItems = filteredItems.slice(0, renderLimit);
  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);

  const selectedItems = useMemo(
    () =>
      selectedIds.flatMap((id) => {
        const found = items.find((option) => option.id === id);
        return found ? [found] : [];
      }),
    [items, selectedIds],
  );

  const allFilteredSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedSet.has(item.id));

  const toggleItem = (id: string) =>
    onChange(
      selectedSet.has(id)
        ? selectedIds.filter((selectedId) => selectedId !== id)
        : [...selectedIds, id],
    );

  const toggleAllFiltered = () => {
    if (!filteredItems.length) return;
    const filteredIds = filteredItems.map((item) => item.id);
    if (allFilteredSelected) {
      const removeSet = new Set(filteredIds);
      onChange(selectedIds.filter((id) => !removeSet.has(id)));
    } else {
      onChange([...new Set([...selectedIds, ...filteredIds])]);
    }
  };

  const heading = mode === "course" ? copy.courseHeading : copy.programHeading;
  const addLabel = mode === "course" ? copy.addCourse : copy.addProgram;

  return (
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
          >
            1
          </span>
          <h2 className="text-sm font-semibold">{heading}</h2>
        </div>
        <div className="flex items-center gap-2">
          {selectedItems.length > 0 ? (
            <>
              <Badge variant="secondary">
                {copy.selectedCount(selectedItems.length)}
              </Badge>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => onChange([])}
              >
                {copy.clearAll}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {selectedItems.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedItems.slice(0, MAX_CHIPS).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-label={copy.remove(item.title)}
              onClick={() => toggleItem(item.id)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15"
            >
              <span className="max-w-[220px] truncate">{item.title}</span>
              <X aria-hidden="true" className="size-3 shrink-0" />
            </button>
          ))}
          {selectedItems.length > MAX_CHIPS ? (
            <Badge variant="outline">
              +{selectedItems.length - MAX_CHIPS}
            </Badge>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setExpanded((current) => !current)}
        aria-expanded={expanded}
        className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-primary/35 bg-primary/5 px-3 text-sm font-medium text-primary transition-colors hover:border-primary/55 hover:bg-primary/10"
      >
        {expanded ? (
          <>
            <ChevronUp aria-hidden="true" className="size-4" />
            {copy.collapsePicker}
          </>
        ) : (
          <>
            <Plus aria-hidden="true" className="size-4" />
            {addLabel}
          </>
        )}
      </button>

      {expanded ? (
        <div className="space-y-2.5 rounded-lg border bg-muted/20 p-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                className="h-9 bg-background pl-9"
                aria-label={copy.search}
                placeholder={copy.search}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setRenderLimit(RENDER_BATCH);
                }}
              />
            </div>
            {mode === "course" && tags.length > 0 ? (
              <div className="w-full shrink-0 sm:w-52">
                <Select
                  value={tagFilter}
                  onValueChange={(next) => {
                    setTagFilter(next);
                    setRenderLimit(RENDER_BATCH);
                  }}
                >
                  <SelectTrigger
                    size="sm"
                    className="h-9 w-full bg-background"
                    aria-label={copy.tagFilter}
                  >
                    <SelectValue placeholder={copy.allTags} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{copy.allTags}</SelectItem>
                    {tags.map((tag) => (
                      <SelectItem key={tag.id} value={tag.id}>
                        {resolveMultiLang(tag.nameI18n, locale)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOnlySelected(false)}
                className={`rounded-md px-2 py-1 font-medium transition-colors ${
                  !onlySelected
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {copy.allItemsTab(items.length)}
              </button>
              <button
                type="button"
                onClick={() => setOnlySelected(true)}
                className={`rounded-md px-2 py-1 font-medium transition-colors ${
                  onlySelected
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {copy.selectedOnlyTab(selectedIds.length)}
              </button>
            </div>
            {filteredItems.length > 0 ? (
              <button
                type="button"
                onClick={toggleAllFiltered}
                className="font-medium text-primary hover:underline"
              >
                {allFilteredSelected
                  ? copy.unselectFiltered(filteredItems.length)
                  : copy.selectFiltered(filteredItems.length)}
              </button>
            ) : null}
          </div>

          {visibleItems.length > 0 ? (
            <div className="max-h-72 overflow-y-auto overscroll-contain rounded-lg border bg-background">
              <div className="divide-y">
                {visibleItems.map((item, index) => {
                  const selected = selectedSet.has(item.id);
                  const itemTags = "tags" in item ? item.tags : [];
                  const countText =
                    "lessonCount" in item
                      ? copy.lessonCount(item.lessonCount)
                      : copy.courseCount(item.courseCount);
                  const metaParts = [
                    ...itemTags
                      .slice(0, 2)
                      .map((tag) => resolveMultiLang(tag.nameI18n, locale)),
                    ...(item.code ? [item.code] : []),
                    countText,
                  ];
                  const Icon = mode === "course" ? BookOpen : Layers;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleItem(item.id)}
                      className={`flex w-full items-center gap-3 px-3 py-2 text-left transition-colors ${
                        selected
                          ? "bg-primary/8 hover:bg-primary/12"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${
                          ICON_TONES[index % ICON_TONES.length]
                        }`}
                      >
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {item.title}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {metaParts.join(" · ")}
                        </span>
                      </span>
                      <span
                        aria-hidden="true"
                        className={`inline-flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                          selected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/30 bg-background"
                        }`}
                      >
                        {selected ? <Check className="size-3.5" /> : null}
                      </span>
                    </button>
                  );
                })}
              </div>
              {remainingCount > 0 ? (
                <div className="border-t p-2 text-center">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      setRenderLimit((current) => current + RENDER_BATCH)
                    }
                  >
                    {copy.showMore(remainingCount)}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed bg-background py-6 text-center text-sm text-muted-foreground">
              {copy.noMatches}
            </p>
          )}

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setExpanded(false)}
            >
              <Check aria-hidden="true" className="size-3.5" />
              {copy.doneSelecting(selectedIds.length)}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
