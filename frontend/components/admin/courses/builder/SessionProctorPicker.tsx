"use client";
import { useId, useState } from "react";
import { ChevronRight, Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type { SessionOptions } from "@/types/attendance";

export function SessionProctorPicker({
  options,
  value,
  onChange,
  disabled,
}: {
  options: SessionOptions;
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useLocale();
  const o = t.offlineCourseAdmin;
  const id = useId();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const name = (u: SessionOptions["users"][number]) =>
    [u.firstName, u.lastName].filter(Boolean).join(" ") || u.username;
  const groups = [
    ...options.units.map((u) => ({
      id: u.id,
      label: resolveMultiLang(u.nameI18n, locale) || u.code,
      code: u.code,
    })),
    { id: "", label: o.unassigned, code: "" },
  ]
    .map((group) => ({
      ...group,
      users: options.users.filter(
        (u) =>
          (u.orgUnitId ?? "") === group.id &&
          [name(u), u.username, u.employeeCode, group.label, group.code]
            .join(" ")
            .toLocaleLowerCase()
            .includes(query),
      ),
    }))
    .filter((group) => group.users.length);
  const selected = options.users.find((u) => u.id === value);
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="mb-2 text-sm font-medium">
        {t.attendance.proctor}{" "}
        <span aria-hidden="true" className="text-destructive">
          *
        </span>
      </legend>
      <div className="overflow-hidden rounded-xl border">
        <div className="border-b p-2">
          <Input
            aria-label={o.proctorSearch}
            placeholder={o.proctorSearch}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div
          className="max-h-52 overflow-y-auto overscroll-contain p-1"
          aria-label={t.attendance.proctor}
        >
          {groups.length ? (
            groups.map((group) => (
              <details
                key={`${group.id}-${Boolean(query)}`}
                open={query ? true : undefined}
                className="group rounded-lg"
              >
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2">
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform group-open:rotate-90"
                  />
                  <span className="min-w-0 flex-1 break-words font-medium">
                    {group.label}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {group.users.length} {o.peopleCount}
                  </span>
                </summary>
                <div className="space-y-1 px-2 pb-2">
                  {group.users.map((u) => (
                    <label
                      key={u.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm ${value === u.id ? "border-primary/40 bg-primary/5" : "border-transparent hover:bg-surface-hover"}`}
                    >
                      <input
                        type="radio"
                        name={id}
                        value={u.id}
                        checked={value === u.id}
                        onChange={() => onChange(u.id)}
                        className="size-4 accent-primary"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-medium">
                          {name(u)}
                        </span>
                        <span className="block break-words text-xs text-muted-foreground">
                          {[u.username, u.employeeCode]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                      {value === u.id ? (
                        <Check
                          aria-hidden="true"
                          className="size-4 text-primary"
                        />
                      ) : null}
                    </label>
                  ))}
                </div>
              </details>
            ))
          ) : (
            <p className="p-4 text-center text-sm text-muted-foreground">
              {o.noPeople}
            </p>
          )}
        </div>
      </div>
      {selected ? (
        <p className="text-sm font-medium text-primary">
          {o.selected}: {name(selected)}
        </p>
      ) : null}
      <p className="text-xs leading-5 text-muted-foreground">{o.proctorHint}</p>
    </fieldset>
  );
}
