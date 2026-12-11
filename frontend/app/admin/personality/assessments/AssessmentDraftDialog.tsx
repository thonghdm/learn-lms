"use client";

import { useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormAlert } from "@/components/ui/form-alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InlineLoading, SectionLoading } from "@/components/ui/loading";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";
import {
  axes,
  DIMENSION_BADGE_STYLES,
  questionEndpoint,
  TranslationFields,
  type BankResponse,
  type PersonalityAxis,
} from "../fields";

export type AssessmentDraftForm = {
  id?: string;
  name: LocalizedPersonality;
  description: LocalizedPersonality;
  minimumMinutes: number;
  maximumMinutes: number;
  questionIds: string[];
};

export function AssessmentDraftDialog({
  draft,
  saving,
  errorMessage,
  onOpenChange,
  onChange,
  onSubmit,
}: {
  draft?: AssessmentDraftForm;
  saving: boolean;
  errorMessage: string | null;
  onOpenChange: (open: boolean) => void;
  onChange: (next: AssessmentDraftForm) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const ui = s.adminUi.assessments;

  const [search, setSearch] = useState("");
  const [axis, setAxis] = useState<"" | PersonalityAxis>("");
  const [page, setPage] = useState(1);

  const debounced = useDebouncedValue(search);
  const query = new URLSearchParams({
    status: "active",
    page: String(page),
    pageSize: "20",
  });
  if (debounced.trim()) query.set("search", debounced.trim());
  if (axis) query.set("dimension", axis);

  const choices = useAdminResource<BankResponse>(
    draft ? `${questionEndpoint}?${query}` : null,
    { keepPreviousData: true },
  );
  const total = choices.data?.pagination.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 20));
  const selectedCount = draft?.questionIds.length ?? 0;

  return (
    <Dialog
      open={Boolean(draft)}
      onOpenChange={(open) => {
        if (!open && !saving) onOpenChange(false);
      }}
    >
      {draft ? (
        <DialogContent
          onEscapeKeyDown={(event) => { if (saving) event.preventDefault(); }}
          onPointerDownOutside={(event) => { if (saving) event.preventDefault(); }}
          className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {draft.id ? ui.editTitle : ui.createTitle}
            </DialogTitle>
            <DialogDescription>
              {draft.id ? ui.editDescription : ui.createDescription}
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-5" onSubmit={onSubmit}>
            {errorMessage ? <FormAlert message={errorMessage} /> : null}

            <TranslationFields
              label={s.name}
              value={draft.name}
              onChange={(name) => onChange({ ...draft, name })}
            />

            <TranslationFields
              multiline
              label={s.description}
              value={draft.description}
              onChange={(description) => onChange({ ...draft, description })}
            />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="assessment-min-minutes">{s.durationFrom}</Label>
                <Input
                  id="assessment-min-minutes"
                  required
                  min={1}
                  max={120}
                  type="number"
                  value={
                    Number.isFinite(draft.minimumMinutes)
                      ? draft.minimumMinutes
                      : ""
                  }
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      minimumMinutes: e.target.valueAsNumber,
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="assessment-max-minutes">{s.durationTo}</Label>
                <Input
                  id="assessment-max-minutes"
                  required
                  min={
                    Number.isFinite(draft.minimumMinutes)
                      ? draft.minimumMinutes
                      : 1
                  }
                  max={120}
                  type="number"
                  value={
                    Number.isFinite(draft.maximumMinutes)
                      ? draft.maximumMinutes
                      : ""
                  }
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      maximumMinutes: e.target.valueAsNumber,
                    })
                  }
                />
              </div>
            </div>

            <fieldset className="space-y-3 rounded-xl border bg-muted/20 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-sm font-semibold text-foreground">
                  {s.questions}
                </legend>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={selectedCount === 28 ? "default" : "secondary"}
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      selectedCount === 28 &&
                        "bg-emerald-600 text-white hover:bg-emerald-600",
                    )}
                  >
                    {ui.selectedQuestions}: {selectedCount}/28
                  </Badge>
                  {selectedCount > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-muted-foreground"
                      onClick={() => onChange({ ...draft, questionIds: [] })}
                    >
                      {ui.clearSelection}
                    </Button>
                  ) : null}
                </div>
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                {s.validation}
              </p>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative flex-1">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    type="search"
                    aria-label={s.search}
                    placeholder={ui.searchQuestions}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    className="bg-background pl-9 pr-8"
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
                <div className="flex flex-wrap items-center gap-1">
                  {(["", ...axes] as const).map((value) => (
                    <Button
                      key={value || "all"}
                      type="button"
                      size="sm"
                      variant={axis === value ? "default" : "outline"}
                      className="h-8 px-2.5 text-xs"
                      onClick={() => {
                        setAxis(value);
                        setPage(1);
                      }}
                    >
                      {value || s.all}
                    </Button>
                  ))}
                </div>
              </div>

              <InlineLoading active={choices.isRefreshing} />
              {choices.isInitialLoading ? (
                <SectionLoading variant="list" />
              ) : choices.error ? (
                <p role="alert" className="py-2 text-sm text-destructive">
                  {s.error}
                </p>
              ) : !choices.isRefreshing && choices.data?.items.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">
                  {s.empty}
                </p>
              ) : (
                <div
                  aria-busy={choices.isRefreshing || undefined}
                  className="max-h-72 space-y-1.5 overflow-y-auto pr-1"
                >
                  {choices.data?.items.map((item) => {
                    const checked = draft.questionIds.includes(item.id);
                    const disabled = !checked && draft.questionIds.length >= 28;
                    const checkboxId = `draft-q-${item.id}`;
                    return (
                      <label
                        key={item.id}
                        htmlFor={checkboxId}
                        className={cn(
                          "flex cursor-pointer items-start gap-3 rounded-lg border bg-card p-2.5 text-sm transition-colors",
                          checked
                            ? "border-primary/50 bg-primary/5"
                            : "hover:bg-muted/40",
                          disabled && "cursor-not-allowed opacity-60",
                        )}
                      >
                        <Checkbox
                          id={checkboxId}
                          checked={checked}
                          disabled={disabled}
                          className="mt-0.5"
                          onCheckedChange={(nextChecked) => {
                            const isChecked = nextChecked === true;
                            onChange({
                              ...draft,
                              questionIds: isChecked
                                ? [...draft.questionIds, item.id]
                                : draft.questionIds.filter(
                                    (id) => id !== item.id,
                                  ),
                            });
                          }}
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className="font-mono text-[11px] font-semibold"
                            >
                              {item.code}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-mono text-[11px] font-semibold",
                                DIMENSION_BADGE_STYLES[item.dimension],
                              )}
                            >
                              {item.dimension} · {item.trait}
                            </Badge>
                          </div>
                          <p className="text-sm leading-snug text-foreground">
                            {item.prompt[locale]}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                <span className="text-xs tabular-nums text-muted-foreground">
                  {ui.pageIndicator(page, totalPages)}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={choices.loading || page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    <ChevronLeft aria-hidden="true" className="size-4" />
                    <span>{s.previous}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={choices.loading || page * 20 >= total}
                    onClick={() => setPage(page + 1)}
                  >
                    <span>{s.next}</span>
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Button>
                </div>
              </div>
            </fieldset>

            <DialogFooter className="border-t pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                {qb.cancel}
              </Button>
              <ButtonLoading type="submit" loading={saving} loadingText={t.common.loading.saving}>
                {s.save}
              </ButtonLoading>
            </DialogFooter>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
