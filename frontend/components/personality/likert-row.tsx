"use client";

import { Check } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

const levels = [3, 2, 1, 0, -1, -2, -3];
const colors = [
  "#10B981",
  "#10B981",
  "#10B981",
  "#9CA3AF",
  "#8B5CF6",
  "#8B5CF6",
  "#8B5CF6",
];
const sizes = [38, 32, 26, 20, 26, 32, 38];

export function LikertRow({
  id,
  statement,
  value,
  missing,
  onChange,
}: {
  id: string;
  statement: string;
  value?: number;
  missing?: boolean;
  onChange: (value: number) => void;
}) {
  const { t } = useLocale();
  return (
    <fieldset
      className={cn(
        "min-w-0 border-b py-6 transition-colors last:border-0",
        missing && "rounded-xl bg-destructive-soft",
      )}
    >
      <legend className="mx-auto max-w-xl px-1 text-center text-base font-semibold leading-relaxed text-foreground sm:text-lg">
        {statement}
      </legend>

      <div className="max-md:@container mx-auto mt-5 max-md:mt-4 max-w-lg">
        <div className="grid grid-cols-7 items-center gap-2 max-md:@max-[356px]:grid-cols-1">
          {levels.map((level, index) => {
            const selected = value === level;
            const ringColor = level === 0 ? "#6B7280" : colors[index];
            return (
              <label
                key={level}
                className="group relative grid min-h-12 min-w-0 cursor-pointer place-items-center max-md:flex max-md:min-h-11 max-md:gap-3 max-md:@min-[356px]:justify-center"
              >
                <input
                  className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                  type="radio"
                  name={id}
                  checked={selected}
                  onChange={() => onChange(level)}
                  aria-label={t.personality.likert[index]}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex items-center justify-center rounded-full border-2 transition-colors",
                    "peer-focus-visible:outline-solid peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                    selected && "ring-2 ring-foreground/30",
                  )}
                  style={{
                    width: sizes[index],
                    height: sizes[index],
                    borderColor: ringColor,
                    backgroundColor: selected ? colors[index] : "transparent",
                  }}
                >
                  {selected ? (
                    <Check
                      aria-hidden="true"
                      className="size-3.5 stroke-[3] text-cover-foreground"
                    />
                  ) : null}
                </span>
                <span className="hidden text-sm font-semibold max-md:@max-[356px]:inline">{t.personality.likert[index]}</span>
              </label>
            );
          })}
        </div>

        <div
          aria-hidden="true"
          className="mt-2.5 flex max-md:@max-[356px]:hidden items-center justify-between gap-3 text-xs font-medium"
        >
          <span className="text-foreground">
            {t.personality.likert[0]}
          </span>
          <span className="text-right text-foreground">
            {t.personality.likert[6]}
          </span>
        </div>
      </div>

      {missing ? (
        <p className="mt-3 text-center text-sm font-medium text-destructive">
          {t.personality.missing}
        </p>
      ) : null}
    </fieldset>
  );
}
