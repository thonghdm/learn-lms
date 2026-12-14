"use client";

import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Spinner } from "@/components/ui/spinner";
import { ToggleField } from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";
import {
  axes,
  DIMENSION_BADGE_STYLES,
  TranslationFields,
  type PersonalityAxis,
} from "../fields";

export type QuestionFormState = {
  id?: string;
  duplicate?: boolean;
  sourceCode?: string;
  sourcePrompt?: LocalizedPersonality;
  code: string;
  dimension: PersonalityAxis;
  trait: string;
  prompt: LocalizedPersonality;
  active: boolean;
};

export function QuestionFormDialog({
  form,
  saving,
  errorMessage,
  onOpenChange,
  onChange,
  onSubmit,
}: {
  form?: QuestionFormState;
  saving: boolean;
  errorMessage: string | null;
  onOpenChange: (open: boolean) => void;
  onChange: (next: QuestionFormState) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;

  const isDuplicate = Boolean(form?.duplicate);
  const isEdit = Boolean(form?.id && !form?.duplicate);

  const title = isDuplicate
    ? qb.duplicateTitle
    : isEdit
      ? qb.editTitle
      : qb.createTitle;
  const description = isDuplicate
    ? qb.duplicateDescription
    : isEdit
      ? qb.editDescription
      : qb.createDescription;

  return (
    <Dialog
      open={Boolean(form)}
      onOpenChange={(open) => {
        if (!open && !saving) onOpenChange(false);
      }}
    >
      {form ? (
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <form className="space-y-5" onSubmit={onSubmit}>
            {errorMessage ? <FormAlert message={errorMessage} /> : null}

            {isDuplicate && form.sourcePrompt ? (
              <div className="space-y-2 rounded-xl border bg-muted/30 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-muted-foreground">
                    {qb.duplicateSource}
                  </span>
                  {form.sourceCode ? (
                    <Badge variant="outline" className="font-mono text-xs">
                      {form.sourceCode}
                    </Badge>
                  ) : null}
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-medium",
                      DIMENSION_BADGE_STYLES[form.dimension],
                    )}
                  >
                    {form.dimension} · {form.trait}
                  </Badge>
                </div>
                <p className="text-sm leading-relaxed text-foreground">
                  {form.sourcePrompt[locale]}
                </p>
              </div>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="question-code-input">
                <span className="mr-1 text-destructive">*</span>
                {s.code}
              </Label>
              <Input
                id="question-code-input"
                required
                maxLength={32}
                pattern="[A-Z0-9_\-]+"
                placeholder={qb.codePlaceholder}
                className="font-mono uppercase tracking-wide"
                value={form.code}
                onChange={(e) =>
                  onChange({ ...form, code: e.target.value.toUpperCase() })
                }
              />
              <p className="text-xs text-muted-foreground">
                {isDuplicate ? qb.duplicateCodeHint : qb.codeHint}
              </p>
            </div>

            {!isDuplicate ? (
              <>
                <TranslationFields
                  multiline
                  label={qb.translationsLabel}
                  value={form.prompt}
                  onChange={(prompt) => onChange({ ...form, prompt })}
                />

                <div className="space-y-2.5">
                  <Label>{qb.dimensionLabel}</Label>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {axes.map((axis) => {
                      const selected = form.dimension === axis;
                      return (
                        <button
                          key={axis}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            onChange({
                              ...form,
                              dimension: axis,
                              trait: axis[0],
                            })
                          }
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                            selected
                              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                              : "bg-card hover:border-foreground/20 hover:bg-surface-hover",
                          )}
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {qb.dimensionNames[axis]}
                            </p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "shrink-0 font-mono text-xs font-semibold",
                              DIMENSION_BADGE_STYLES[axis],
                            )}
                          >
                            {axis}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <Label>{qb.traitLabel}</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {form.dimension.split("").map((letter) => {
                      const selected = form.trait === letter;
                      const label =
                        qb.traitLabels[letter as keyof typeof qb.traitLabels];
                      return (
                        <button
                          key={letter}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => onChange({ ...form, trait: letter })}
                          className={cn(
                            "flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                            selected
                              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                              : "bg-card hover:border-foreground/20 hover:bg-surface-hover",
                          )}
                        >
                          <span
                            className={cn(
                              "flex size-7 shrink-0 items-center justify-center rounded-lg border font-mono text-sm font-semibold",
                              selected
                                ? "border-primary bg-primary text-primary-foreground"
                                : "bg-muted/50 text-foreground",
                            )}
                          >
                            {letter}
                          </span>
                          <span className="truncate text-sm font-medium text-foreground">
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {s.traitDetails[form.trait] ? (
                    <p className="text-xs text-muted-foreground">
                      {s.traitDetails[form.trait]}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <ToggleField
                    id="question-active-switch"
                    label={s.active}
                    checked={form.active}
                    disabled={saving}
                    onChange={(active) => onChange({ ...form, active })}
                  />
                  <p className="text-xs text-muted-foreground">
                    {qb.activeHint}
                  </p>
                </div>
              </>
            ) : null}

            <DialogFooter className="border-t pt-4">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                {qb.cancel}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? <Spinner /> : null}
                {saving ? s.saving : s.save}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
