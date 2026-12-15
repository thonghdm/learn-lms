import { buildOpenPreset, toLocalDateTimeInput } from "@/lib/date-presets";
import { Calendar, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { HomeworkAssignmentEditorState } from "./useHomeworkAssignmentEditor";

export function HomeworkAssignmentSchedule({
  b,
  hw,
  presets,
  isLegacyDefault,
  structureProtected,
  value,
  dueReason,
  setDueReason,
  dueAtChangedWithSubmissions,
  set,
}: Pick<
  HomeworkAssignmentEditorState,
  | "b"
  | "hw"
  | "presets"
  | "isLegacyDefault"
  | "value"
  | "dueReason"
  | "setDueReason"
  | "dueAtChangedWithSubmissions"
  | "set"
> & { structureProtected?: boolean }) {
  return (
    <section className="space-y-4 rounded-xl border bg-card p-5">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
        >
          2
        </span>
        <h3 className="text-sm font-semibold">{hw.settings.step2Title}</h3>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="homework-available-from"
          className="block text-sm font-medium"
        >
          {hw.schedule.label}
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Calendar
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="homework-available-from"
              type="datetime-local"
              className="h-10 pl-9"
              value={value.availableFrom}
              onChange={(event) => set("availableFrom", event.target.value)}
            />
          </div>
          {value.availableFrom ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 shrink-0"
              onClick={() => set("availableFrom", "")}
            >
              <X aria-hidden="true" className="size-3.5" />
              {hw.schedule.clear}
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => set("availableFrom", buildOpenPreset("tomorrow"))}
            className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
          >
            {hw.schedule.presetTomorrow}
          </button>
          <button
            type="button"
            onClick={() => set("availableFrom", buildOpenPreset("nextMonday"))}
            className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
          >
            {hw.schedule.presetNextMonday}
          </button>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          {hw.schedule.homeworkHint}
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor="homework-due" className="block text-sm font-medium">
          {hw.settings.dueAtLabel}
        </label>
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Calendar
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="homework-due"
              type="datetime-local"
              className="h-10 pl-9"
              value={value.dueAt}
              onChange={(event) => set("dueAt", event.target.value)}
            />
          </div>
          {value.dueAt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-10 shrink-0"
              onClick={() => set("dueAt", "")}
            >
              <X aria-hidden="true" className="size-3.5" />
              {presets.clearDueAt}
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          {(
            [
              { key: "7d", label: presets.preset7d },
              { key: "14d", label: presets.preset14d },
              { key: "30d", label: presets.preset30d },
              { key: "eom", label: presets.presetEndOfMonth },
            ] as const
          ).map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => set("dueAt", buildDuePreset(preset.key))}
              className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          {hw.settings.dueAtHint}
        </p>
        {dueAtChangedWithSubmissions ? (
          <div className="pt-1.5">
            <Input
              className="h-9"
              placeholder={hw.multi.dueReasonPlaceholder}
              value={dueReason}
              onChange={(event) => setDueReason(event.target.value)}
            />
          </div>
        ) : null}
      </div>

      <div className="space-y-2.5">
        <div
          className={`flex items-start justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
            value.requiredForCompletion
              ? "border-primary/35 bg-primary/5"
              : "bg-background"
          }`}
        >
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{b.homeworkRequired}</p>
            <p className="text-xs leading-5 text-muted-foreground">
              {value.requiredForCompletion
                ? hw.settings.requiredOnHint
                : hw.settings.requiredOffHint}
            </p>
          </div>
          <Switch
            aria-label={b.homeworkRequired}
            checked={value.requiredForCompletion}
            disabled={structureProtected}
            onCheckedChange={(checked) => set("requiredForCompletion", checked)}
          />
        </div>

        <div
          className={`flex items-start justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
            value.allowResubmitBeforeReview
              ? "border-primary/35 bg-primary/5"
              : "bg-background"
          }`}
        >
          <div className="space-y-0.5">
            <p className="text-sm font-medium">{b.allowResubmit}</p>
            <p className="text-xs leading-5 text-muted-foreground">
              {hw.settings.allowResubmitHint}
            </p>
          </div>
          <Switch
            aria-label={b.allowResubmit}
            checked={value.allowResubmitBeforeReview}
            onCheckedChange={(checked) =>
              set("allowResubmitBeforeReview", checked)
            }
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="homework-days" className="block text-sm font-medium">
            {b.resubmitDays}
          </label>
          <div className="flex items-center gap-2">
            <Input
              id="homework-days"
              type="number"
              min={0}
              max={3650}
              step={1}
              required
              className="h-10 w-28 tabular-nums"
              value={value.resubmitDays}
              onChange={(event) =>
                set("resubmitDays", Number(event.target.value))
              }
            />
            <span className="text-sm text-muted-foreground">
              {hw.settings.daysUnit}
            </span>
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            {hw.settings.resubmitDaysHint(value.resubmitDays)}
          </p>
        </div>

        {!isLegacyDefault ? (
          <div className="space-y-1.5">
            <label
              htmlFor="homework-max-attempts"
              className="block text-sm font-medium"
            >
              {hw.multi.maxAttemptsLabel}
            </label>
            <Input
              id="homework-max-attempts"
              type="number"
              min={1}
              max={100}
              step={1}
              className="h-10 w-40 tabular-nums"
              placeholder={hw.multi.unlimitedPlaceholder}
              value={value.maxAttempts}
              onChange={(event) => set("maxAttempts", event.target.value)}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              {hw.multi.maxAttemptsHint}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function buildDuePreset(preset: "7d" | "14d" | "30d" | "eom") {
  const target = new Date();
  if (preset === "eom") {
    target.setMonth(target.getMonth() + 1, 0);
  } else {
    const days = preset === "7d" ? 7 : preset === "14d" ? 14 : 30;
    target.setDate(target.getDate() + days);
  }
  target.setHours(23, 59, 0, 0);
  return toLocalDateTimeInput(target);
}
