"use client";

import { ExcelQuestionImport } from './excel-import';

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { isAxiosError } from "axios";
import {
  Archive,
  ArrowRight,
  Check,
  Copy,
  Eye,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { InlineLoading } from "@/components/ui/loading";
import { TableSkeleton, TableSurface } from "@/components/admin/admin-ui";
import { AdminPagination } from "@/components/admin/shared/AdminPagination";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  ActiveBadge,
  EnterpriseSelect,
} from "@/components/admin/shared/EnterpriseUI";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { SUPPORTED_LOCALES } from "@/lib/i18n/types";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";
import { usePersonalityAdminAccess } from "../access";
import {
  axes,
  DIMENSION_BADGE_STYLES,
  languages,
  LOCALE_SHORT_LABELS,
  questionEndpoint,
  type BankQuestion,
  type BankResponse,
  type PersonalityAxis,
} from "../fields";
import {
  QuestionFormDialog,
  type QuestionFormState,
} from "./QuestionFormDialog";
import { QuestionPreviewDialog } from "./QuestionPreviewDialog";

const blankForm: QuestionFormState = {
  code: "",
  dimension: "EI",
  trait: "E",
  prompt: { ...languages },
  active: true,
};

function TranslationPills({ prompt }: { prompt: LocalizedPersonality }) {
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {SUPPORTED_LOCALES.map(({ value }) => {
        const filled = Boolean(prompt[value]?.trim());
        return (
          <span
            key={value}
            className={cn(
              "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none",
              filled
                ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-700 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300"
                : "border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400",
            )}
          >
            {filled ? (
              <Check aria-hidden="true" className="size-2.5" />
            ) : (
              <span
                aria-hidden="true"
                className="size-1.5 rounded-full bg-current opacity-60"
              />
            )}
            {LOCALE_SHORT_LABELS[value]}
          </span>
        );
      })}
    </div>
  );
}

export default function PersonalityQuestionsPage() {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const access = usePersonalityAdminAccess();

  const [search, setSearch] = useState("");
  const [axis, setAxis] = useState<"" | PersonalityAxis>("");
  const [trait, setTrait] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [form, setForm] = useState<QuestionFormState>();
  const [formError, setFormError] = useState<string | null>(null);
  const saveLock = useRef(false);
  const restoreLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<BankQuestion>();
  const [archivingItem, setArchivingItem] = useState<BankQuestion | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search);
  const query = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (debouncedSearch.trim()) query.set("search", debouncedSearch.trim());
  if (axis) query.set("dimension", axis);
  if (trait) query.set("trait", trait);
  if (status) query.set("status", status);

  const bank = useAdminResource<BankResponse>(`${questionEndpoint}?${query}`, { keepPreviousData: true });
  const counts = bank.data?.counts ?? [];
  const totalBankCount = counts.reduce((sum, row) => sum + row._count._all, 0);
  const items = bank.data?.items ?? [];
  const total = bank.data?.pagination.total ?? 0;
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  const hasFilters = Boolean(search.trim() || axis || trait || status);

  const traitLetters = (axis || axes.join("")).split("");

  function clearAllFilters() {
    setSearch("");
    setAxis("");
    setTrait("");
    setStatus("");
    setPage(1);
  }

  function openCreate() {
    setFormError(null);
    setForm({
      ...blankForm,
      dimension: axis || "EI",
      trait: (axis || "EI")[0],
      prompt: { ...languages },
    });
  }

  function openEdit(item: BankQuestion) {
    setFormError(null);
    setForm({
      id: item.id,
      code: item.code,
      dimension: item.dimension as PersonalityAxis,
      trait: item.trait,
      prompt: { ...item.prompt },
      active: item.active,
    });
  }

  function openDuplicate(item: BankQuestion) {
    setFormError(null);
    const suggested = `${item.code}_COPY`.slice(0, 32);
    setForm({
      id: item.id,
      duplicate: true,
      sourceCode: item.code,
      sourcePrompt: item.prompt,
      code: suggested,
      dimension: item.dimension as PersonalityAxis,
      trait: item.trait,
      prompt: { ...item.prompt },
      active: item.active,
    });
  }

  function resolveQuestionError(err: unknown): string {
    if (isAxiosError<{ message?: unknown }>(err)) {
      const msg = err.response?.data?.message;
      const messages = Array.isArray(msg) ? msg : [msg];
      if (
        err.response?.status === 409 ||
        messages.includes("duplicateQuestionCode")
      ) {
        return qb.duplicateCodeError;
      }
    }
    return enterpriseError(err, t);
  }

  async function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setFormError(null);
    const { id, duplicate, code, dimension, trait: formTrait, prompt, active } =
      form;
    const body = { code, dimension, trait: formTrait, prompt, active };
    try {
      if (duplicate && id) {
        await api.post(`${questionEndpoint}/${id}/duplicate`, { code });
        toast.success(qb.duplicatedToast);
      } else if (id) {
        await api.patch(`${questionEndpoint}/${id}`, body);
        toast.success(qb.updatedToast);
      } else {
        await api.post(questionEndpoint, body);
        toast.success(qb.createdToast);
      }
      setForm(undefined);
      bank.reload();
    } catch (err) {
      setFormError(resolveQuestionError(err));
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  async function handleArchiveConfirm() {
    if (!archivingItem) return;
    try {
      await api.post(`${questionEndpoint}/${archivingItem.id}/archive`);
      toast.success(qb.archivedToast);
      bank.reload();
    } catch (err) {
      toast.error(enterpriseError(err, t));
      throw err;
    }
  }

  async function handleRestore(item: BankQuestion) {
    if (restoreLock.current) return;
    restoreLock.current = true;
    setRestoringId(item.id);
    try {
      await api.patch(`${questionEndpoint}/${item.id}`, { active: true });
      toast.success(qb.restoredToast);
      bank.reload();
    } catch (err) {
      toast.error(enterpriseError(err, t));
    } finally {
      restoreLock.current = false;
      setRestoringId(null);
    }
  }

  return (
    <section className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {s.questions}
          </h2>
          <p className="text-sm text-muted-foreground">{qb.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {access.assessments ? (
            <Button asChild variant="outline" size="sm" className="h-9">
              <Link href="/admin/personality/assessments">
                <span>{qb.goToAssessments}</span>
                <ArrowRight aria-hidden="true" className="size-3.5" />
              </Link>
            </Button>
          ) : null}
          {access.createQuestion && <ExcelQuestionImport onImported={bank.reload} />}
          {access.createQuestion ? (
            <Button onClick={openCreate} size="sm" className="h-9">
              <Plus aria-hidden="true" className="size-4" />
              <span>{s.create}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Dimension Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <button
          type="button"
          aria-pressed={axis === ""}
          onClick={() => {
            setAxis("");
            setTrait("");
            setPage(1);
          }}
          className={cn(
            "col-span-2 flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all sm:col-span-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            axis === ""
              ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary/25"
              : "bg-card hover:border-foreground/20 hover:bg-muted/30",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {s.all}
            </span>
            <Badge variant="secondary" className="font-mono text-xs tabular-nums">
              {totalBankCount}
            </Badge>
          </div>
          <p className="mt-2 truncate text-sm font-medium text-foreground">
            {s.questions}
          </p>
        </button>

        {axes.map((value) => {
          const count =
            counts.find((row) => row.dimension === value)?._count._all ?? 0;
          const active = axis === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setAxis(value);
                setTrait("");
                setPage(1);
              }}
              className={cn(
                "flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active
                  ? "border-primary bg-primary/5 shadow-xs ring-1 ring-primary/25"
                  : "bg-card hover:border-foreground/20 hover:bg-muted/30",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <Badge
                  variant="outline"
                  className={cn(
                    "font-mono text-xs font-semibold",
                    DIMENSION_BADGE_STYLES[value],
                  )}
                >
                  {value}
                </Badge>
                <span className="text-lg font-semibold tabular-nums text-foreground">
                  {count}
                </span>
              </div>
              <div className="mt-2 min-w-0">
                <p className="truncate text-xs font-medium text-foreground">
                  {qb.dimensionNames[value]}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {qb.axisTargetHint(count)}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3.5 shadow-xs sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative min-w-52 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label={s.search}
            placeholder={qb.searchPlaceholder}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-9 pr-8"
          />
          {search ? (
            <button
              type="button"
              aria-label={qb.clearFilters}
              onClick={() => {
                setSearch("");
                setPage(1);
              }}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <EnterpriseSelect
            aria-label={s.trait}
            className="w-full sm:w-44"
            value={trait || "ALL"}
            onValueChange={(value) => {
              setTrait(value === "ALL" ? "" : value);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: qb.allTraits },
              ...traitLetters.map((letter) => ({
                value: letter,
                label: `${letter} · ${qb.traitLabels[letter as keyof typeof qb.traitLabels]}`,
              })),
            ]}
          />

          <EnterpriseSelect
            aria-label={s.status}
            className="w-full sm:w-44"
            value={status || "ALL"}
            onValueChange={(value) => {
              setStatus(value === "ALL" ? "" : value);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: qb.allStatuses },
              { value: "active", label: s.active },
              { value: "archived", label: s.archived },
            ]}
          />

          {hasFilters ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearAllFilters}
              className="h-9 text-muted-foreground hover:text-foreground"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              <span>{qb.clearFilters}</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Content */}
      <InlineLoading active={bank.isRefreshing} />
      {bank.isInitialLoading ? (
        <TableSkeleton label={s.loading} columns={6} />
      ) : bank.error ? (
        <ErrorState
          title={t.common.admin.errorTitle}
          message={s.error}
          retryLabel={s.retry}
          onRetry={bank.reload}
        />
      ) : !bank.isRefreshing && items.length === 0 ? (
        <EmptyState
          title={hasFilters ? qb.noMatchTitle : qb.emptyTitle}
          description={
            hasFilters ? qb.noMatchDescription : qb.emptyDescription
          }
          action={
            hasFilters ? (
              <Button variant="outline" onClick={clearAllFilters}>
                <RotateCcw aria-hidden="true" className="size-4" />
                <span>{qb.clearFilters}</span>
              </Button>
            ) : access.createQuestion ? (
              <Button onClick={openCreate}>
                <Plus aria-hidden="true" className="size-4" />
                <span>{s.create}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block" aria-busy={bank.isRefreshing || undefined}>
            <TableSurface>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">{s.code}</TableHead>
                    <TableHead>{s.prompt}</TableHead>
                    <TableHead className="w-44">
                      {s.dimension} / {s.trait}
                    </TableHead>
                    <TableHead className="w-36">{s.status}</TableHead>
                    <TableHead className="w-32">{s.updated}</TableHead>
                    <TableHead className="w-36 text-right">
                      {t.common.admin.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="font-mono text-xs font-semibold"
                        >
                          {item.code}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-md whitespace-normal">
                        <p className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
                          {item.prompt[locale]}
                        </p>
                        <TranslationPills prompt={item.prompt} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              "font-mono text-xs font-semibold",
                              DIMENSION_BADGE_STYLES[item.dimension],
                            )}
                          >
                            {item.dimension}
                          </Badge>
                          <Badge variant="secondary" className="text-xs">
                            {item.trait} ·{" "}
                            {
                              qb.traitLabels[
                                item.trait as keyof typeof qb.traitLabels
                              ]
                            }
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <ActiveBadge active={item.active} />
                      </TableCell>
                      <TableCell className="text-sm tabular-nums text-muted-foreground">
                        {new Date(item.updatedAt).toLocaleDateString(locale)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`${s.preview}: ${item.code}`}
                            title={s.preview}
                            onClick={() => setPreview(item)}
                          >
                            <Eye aria-hidden="true" className="size-4" />
                          </Button>
                          {access.editQuestion ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`${s.edit}: ${item.code}`}
                              title={s.edit}
                              onClick={() => openEdit(item)}
                            >
                              <Pencil aria-hidden="true" className="size-4" />
                            </Button>
                          ) : null}
                          {access.createQuestion || access.editQuestion ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label={`${qb.moreActions}: ${item.code}`}
                                  title={qb.moreActions}
                                >
                                  <MoreHorizontal
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent
                                align="end"
                                className="admin-console-theme"
                              >
                                {access.createQuestion ? (
                                  <DropdownMenuItem
                                    onSelect={() => openDuplicate(item)}
                                  >
                                    <Copy aria-hidden="true" className="size-4" />
                                    <span>{s.duplicate}</span>
                                  </DropdownMenuItem>
                                ) : null}
                                {access.editQuestion && access.createQuestion ? (
                                  <DropdownMenuSeparator />
                                ) : null}
                                {access.editQuestion ? (
                                  item.active ? (
                                    <DropdownMenuItem
                                      className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                                      onSelect={() => setArchivingItem(item)}
                                    >
                                      <Archive
                                        aria-hidden="true"
                                        className="size-4"
                                      />
                                      <span>{s.archive}</span>
                                    </DropdownMenuItem>
                                  ) : (
                                    <DropdownMenuItem
                                      disabled={restoringId !== null}
                                      onSelect={() => void handleRestore(item)}
                                    >
                                      <RotateCcw
                                        aria-hidden="true"
                                        className="size-4"
                                      />
                                      <span>
                                        {restoringId === item.id
                                          ? qb.restoring
                                          : qb.restore}
                                      </span>
                                    </DropdownMenuItem>
                                  )
                                ) : null}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableSurface>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden" aria-busy={bank.isRefreshing || undefined}>
            {items.map((item) => (
              <article
                key={item.id}
                className="space-y-3 rounded-xl border bg-card p-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="font-mono text-xs font-semibold"
                    >
                      {item.code}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        "font-mono text-xs font-semibold",
                        DIMENSION_BADGE_STYLES[item.dimension],
                      )}
                    >
                      {item.dimension}
                    </Badge>
                    <Badge variant="secondary" className="text-xs">
                      {item.trait} ·{" "}
                      {
                        qb.traitLabels[
                          item.trait as keyof typeof qb.traitLabels
                        ]
                      }
                    </Badge>
                  </div>
                  <ActiveBadge active={item.active} />
                </div>

                <p className="text-sm font-medium leading-relaxed text-foreground">
                  {item.prompt[locale]}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <TranslationPills prompt={item.prompt} />
                  <span className="tabular-nums">
                    {new Date(item.updatedAt).toLocaleDateString(locale)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t pt-2.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => setPreview(item)}
                  >
                    <Eye aria-hidden="true" className="size-3.5" />
                    <span>{s.preview}</span>
                  </Button>
                  {access.editQuestion ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => openEdit(item)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      <span>{s.edit}</span>
                    </Button>
                  ) : null}
                  {access.createQuestion ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 text-xs"
                      onClick={() => openDuplicate(item)}
                    >
                      <Copy aria-hidden="true" className="size-3.5" />
                      <span>{s.duplicate}</span>
                    </Button>
                  ) : null}
                  {access.editQuestion ? (
                    item.active ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setArchivingItem(item)}
                      >
                        <Archive aria-hidden="true" className="size-3.5" />
                        <span>{s.archive}</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 text-xs"
                        disabled={restoringId !== null}
                        onClick={() => void handleRestore(item)}
                      >
                        <RotateCcw aria-hidden="true" className="size-3.5" />
                        <span>
                          {restoringId === item.id ? qb.restoring : qb.restore}
                        </span>
                      </Button>
                    )
                  ) : null}
                </div>
              </article>
            ))}
          </div>

          <AdminPagination
            disabled={bank.loading}
            page={page}
            pageSize={pageSize}
            totalPages={Math.ceil(total / pageSize)}
            onPageChange={setPage}
            onPageSizeChange={(value) => {
              setPageSize(value);
              setPage(1);
            }}
            rowsPerPageLabel={t.courses.pagination.rowsPerPage}
            summaryText={t.common.admin.paginationSummary(from, to, total)}
            previousLabel={t.courses.pagination.previous}
            nextLabel={t.courses.pagination.next}
          />
        </>
      )}

      <QuestionFormDialog
        form={form}
        saving={saving}
        errorMessage={formError}
        onOpenChange={(open) => {
          if (!open) setForm(undefined);
        }}
        onChange={setForm}
        onSubmit={handleFormSubmit}
      />

      <QuestionPreviewDialog
        key={preview?.id ?? "none"}
        question={preview}
        onClose={() => setPreview(undefined)}
      />

      <ConfirmActionDialog
        open={Boolean(archivingItem)}
        onOpenChange={(open) => {
          if (!open) setArchivingItem(null);
        }}
        title={qb.archiveConfirmTitle}
        description={qb.archiveConfirmDescription}
        confirmLabel={qb.archiveConfirmAction}
        confirmingLabel={qb.archiving}
        cancelLabel={qb.cancel}
        destructive
        onConfirm={handleArchiveConfirm}
      />
    </section>
  );
}
