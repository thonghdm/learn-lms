"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/types";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";

export const languages: LocalizedPersonality = { vi: "", en: "", "zh-TW": "" };
export const axes = ["EI", "SN", "TF", "JP"] as const;
export type PersonalityAxis = (typeof axes)[number];

export const settingsEndpoint = "/admin/personality/settings";
export const questionEndpoint = "/admin/personality/questions";
export const assessmentEndpoint = "/admin/personality/assessments";

export const LOCALE_SHORT_LABELS: Record<Locale, string> = {
  vi: "VI",
  en: "EN",
  "zh-TW": "ZH-TW",
};

export const DIMENSION_BADGE_STYLES: Record<string, string> = {
  EI: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/50 dark:text-sky-300",
  SN: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300",
  TF: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800/60 dark:bg-violet-950/50 dark:text-violet-300",
  JP: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300",
};

export type BankQuestion = {
  id: string;
  code: string;
  dimension: string;
  trait: string;
  prompt: LocalizedPersonality;
  active: boolean;
  updatedAt: string;
};

export type BankResponse = {
  items: BankQuestion[];
  pagination: { page: number; pageSize: number; total: number };
  counts: { dimension: string; _count: { _all: number } }[];
};

export type SurveyVersion = {
  isDefault?: boolean;
  id: string;
  number: number;
  name: LocalizedPersonality;
  description: LocalizedPersonality;
  minimumMinutes: number;
  maximumMinutes: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  items: { id: string; questionId: string; prompt: LocalizedPersonality }[];
};

export function TranslationFields({
  label,
  value,
  onChange,
  multiline = false,
}: {
  label: string;
  value: LocalizedPersonality;
  onChange: (value: LocalizedPersonality) => void;
  multiline?: boolean;
}) {
  const baseId = useId();
  return (
    <fieldset className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <legend className="px-1 text-sm font-semibold text-foreground">
        {label}
      </legend>
      <div className="space-y-3">
        {SUPPORTED_LOCALES.map(({ value: key, label: language }) => {
          const inputId = `${baseId}-${key}`;
          const filled = Boolean(value[key]?.trim());
          return (
            <div key={key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label
                  htmlFor={inputId}
                  className="inline-flex items-center gap-2 text-xs font-medium text-foreground"
                >
                  <span className="inline-flex items-center rounded border bg-background px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide text-muted-foreground">
                    {LOCALE_SHORT_LABELS[key]}
                  </span>
                  <span>{language}</span>
                </Label>
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full transition-colors",
                    filled ? "bg-emerald-500" : "bg-slate-300",
                  )}
                />
              </div>
              {multiline ? (
                <Textarea
                  id={inputId}
                  required
                  rows={2}
                  className="min-h-18 bg-background"
                  value={value[key]}
                  onChange={(e) =>
                    onChange({ ...value, [key]: e.target.value })
                  }
                />
              ) : (
                <Input
                  id={inputId}
                  required
                  className="bg-background"
                  value={value[key]}
                  onChange={(e) =>
                    onChange({ ...value, [key]: e.target.value })
                  }
                />
              )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
