"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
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
import { LOCALE_SHORT_LABELS, type SurveyVersion } from "../fields";

export function AssessmentPreviewDialog({
  version,
  onClose,
}: {
  version?: SurveyVersion;
  onClose: () => void;
}) {
  const { t, locale } = useLocale();
  const s = t.personality;
  const qb = s.questionBank;
  const ui = s.adminUi.assessments;
  const [previewLocale, setPreviewLocale] = useState<Locale>(locale);
  const [previewValues, setPreviewValues] = useState<Record<string, number>>(
    {},
  );

  return (
    <Dialog
      open={Boolean(version)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {version ? (
        <DialogContent className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span>{version.name[previewLocale]}</span>
              <Badge variant="outline" className="font-mono text-xs">
                v{version.number}
              </Badge>
            </DialogTitle>
            <DialogDescription>{ui.previewDescription}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-3.5" />
                {ui.minutesRange(version.minimumMinutes, version.maximumMinutes)}
              </span>
              <span>·</span>
              <span>{ui.questionCount(version.items.length)}</span>
            </div>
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

          {version.description[previewLocale] ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              {version.description[previewLocale]}
            </p>
          ) : null}

          {version.items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              {s.empty}
            </p>
          ) : (
            <div className="divide-y rounded-xl border bg-card px-4">
              {version.items.map((item, idx) => (
                <LikertRow
                  key={item.id}
                  id={`version-preview-${item.id}`}
                  statement={`${idx + 1}. ${item.prompt[previewLocale]}`}
                  value={previewValues[item.id]}
                  onChange={(score) =>
                    setPreviewValues({ ...previewValues, [item.id]: score })
                  }
                />
              ))}
            </div>
          )}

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
