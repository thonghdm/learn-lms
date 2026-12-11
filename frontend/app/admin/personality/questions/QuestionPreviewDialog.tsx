"use client";

import { useState } from "react";
import { ActiveBadge } from "@/components/admin/shared/EnterpriseUI";
import { LikertRow } from "@/components/personality/likert-row";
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
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/types";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import {
  DIMENSION_BADGE_STYLES,
  LOCALE_SHORT_LABELS,
  type BankQuestion,
  type PersonalityAxis,
} from "../fields";

export function QuestionPreviewDialog({
  question,
  onClose,
}: {
  question?: BankQuestion;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const [previewLocale, setPreviewLocale] = useState<Locale>(locale);
  const [previewScore, setPreviewScore] = useState<number>();

  return (
    <Dialog
      open={Boolean(question)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {question ? (
        <DialogContent className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{s.preview}</DialogTitle>
            <DialogDescription>{qb.previewDescription}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="font-mono text-xs">
              {question.code}
            </Badge>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-medium",
                DIMENSION_BADGE_STYLES[question.dimension],
              )}
            >
              {question.dimension} ·{" "}
              {qb.dimensionNames[question.dimension as PersonalityAxis]}
            </Badge>
            <Badge variant="secondary" className="text-xs">
              {question.trait} ·{" "}
              {qb.traitLabels[question.trait as keyof typeof qb.traitLabels]}
            </Badge>
            <ActiveBadge active={question.active} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2">
            <span className="text-xs font-medium text-muted-foreground">
              {qb.previewLocaleLabel}
            </span>
            <div className="flex items-center gap-1">
              {SUPPORTED_LOCALES.map(({ value }) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={previewLocale === value ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs font-semibold"
                  onClick={() => setPreviewLocale(value)}
                >
                  {LOCALE_SHORT_LABELS[value]}
                </Button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border bg-card px-4">
            <LikertRow
              id={`preview-${question.id}`}
              statement={question.prompt[previewLocale]}
              value={previewScore}
              onChange={setPreviewScore}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {qb.close}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
