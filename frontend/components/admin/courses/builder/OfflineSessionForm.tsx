"use client";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleField } from "@/components/admin/shared/EnterpriseUI";
import { localDateTime } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  OfflineSession,
  SessionInput,
  SessionOptions,
} from "@/types/attendance";
import { SessionProctorPicker } from "./SessionProctorPicker";

export function OfflineSessionForm({
  session,
  onSave,
  onCancel,
  busy,
  options,
}: {
  session?: OfflineSession;
  onSave: (value: SessionInput) => void;
  onCancel: () => void;
  busy: boolean;
  options: SessionOptions;
}) {
  const { t } = useLocale();
  const d = t.attendance;
  const o = t.offlineCourseAdmin;
  const id = useId();
  const [value, setValue] = useState({
    title: session?.title ?? "",
    location: session?.location ?? "",
    startsAt: localDateTime(session?.startsAt ?? null),
    endsAt: localDateTime(session?.endsAt ?? null),
    capacity: session?.capacity ? String(session.capacity) : "",
    proctorUserId: session?.proctorUserId ?? "",
    requireLearnerSignature: session?.requireLearnerSignature ?? true,
    requireCheckOut: session?.requireCheckOut ?? true,
    note: session?.note ?? "",
  });
  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.proctorUserId) {
          toast.error(o.proctorRequired);
          return;
        }
        if (
          !value.startsAt ||
          !value.endsAt ||
          new Date(value.endsAt) <= new Date(value.startsAt)
        ) {
          toast.error(o.dateRangeInvalid);
          return;
        }
        onSave({
          ...value,
          title: value.title.trim(),
          location: value.location.trim(),
          note: value.note.trim() || null,
          startsAt: new Date(value.startsAt).toISOString(),
          endsAt: new Date(value.endsAt).toISOString(),
          capacity: value.capacity ? Number(value.capacity) : null,
        });
      }}
    >
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        {(["title", "location", "startsAt", "endsAt", "capacity"] as const).map(
          (key) => (
            <label
              key={key}
              className={`space-y-2 text-sm ${key === "title" || key === "location" ? "sm:col-span-2" : ""}`}
            >
              <span className="font-medium">
                {key === "title" ? d.classTitle : d[key]}
                {!["location", "capacity"].includes(key) ? (
                  <span aria-hidden="true" className="text-destructive">
                    {" "}
                    *
                  </span>
                ) : null}
              </span>
              <Input
                type={
                  key === "startsAt" || key === "endsAt"
                    ? "datetime-local"
                    : key === "capacity"
                      ? "number"
                      : "text"
                }
                min={key === "capacity" ? 1 : undefined}
                step={key === "capacity" ? 1 : undefined}
                maxLength={
                  key === "title" ? 200 : key === "location" ? 500 : undefined
                }
                required={!["location", "capacity"].includes(key)}
                placeholder={
                  key === "title"
                    ? o.titlePlaceholder
                    : key === "location"
                      ? o.locationPlaceholder
                      : undefined
                }
                value={value[key]}
                onChange={(e) =>
                  setValue((v) => ({ ...v, [key]: e.target.value }))
                }
              />
            </label>
          ),
        )}
      </fieldset>
      <SessionProctorPicker
        options={options}
        value={value.proctorUserId}
        disabled={busy}
        onChange={(proctorUserId) => setValue((v) => ({ ...v, proctorUserId }))}
      />
      <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
        <div className="space-y-1.5">
          <ToggleField
            id={`${id}-signature`}
            label={d.requireSignature}
            checked={value.requireLearnerSignature}
            onChange={(requireLearnerSignature) =>
              setValue((v) => ({ ...v, requireLearnerSignature }))
            }
            disabled={busy}
          />
          <p className="text-xs leading-5 text-muted-foreground">
            {o.signatureHint}
          </p>
        </div>
        <div className="space-y-1.5">
          <ToggleField
            id={`${id}-checkout`}
            label={d.requireCheckout}
            checked={value.requireCheckOut}
            onChange={(requireCheckOut) =>
              setValue((v) => ({ ...v, requireCheckOut }))
            }
            disabled={busy}
          />
          <p className="text-xs leading-5 text-muted-foreground">
            {o.checkoutHint}
          </p>
        </div>
      </div>
      <label className="block space-y-2 text-sm">
        <span className="font-medium">{o.sessionNote}</span>
        <Textarea
          maxLength={5000}
          disabled={busy}
          value={value.note}
          placeholder={o.sessionNoteHint}
          onChange={(e) => setValue((v) => ({ ...v, note: e.target.value }))}
        />
      </label>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onCancel}
        >
          {t.common.admin.cancel}
        </Button>
        <Button disabled={busy} type="submit">
          {busy ? t.common.admin.saving : d.save}
        </Button>
      </div>
    </form>
  );
}
