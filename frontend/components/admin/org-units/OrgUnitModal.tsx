"use client";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import {
  MultiLangInput,
  type MultiLangValue,
  resolveMultiLang,
} from "@/components/admin/shared/MultiLangInput";
import {
  EnterpriseSelect,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import api from "@/lib/api";
import type { OrgUnit } from "@/types/admin-org-rbac";

export function OrgUnitModal({
  unit,
  units,
  onClose,
  onSaved,
}: {
  unit?: OrgUnit;
  units: OrgUnit[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { locale, t } = useLocale();
  const d = t.orgUnits,
    c = t.common.admin;
  const [name, setName] = useState<MultiLangValue>(unit?.nameI18n ?? {});
  const [form, setForm] = useState({
    code: unit?.code ?? "",
    type: unit?.type ?? "DEPARTMENT",
    parentId: unit?.parentId ?? "",
    address: unit?.address ?? "",
    phone: unit?.phone ?? "",
    active: unit?.active ?? true,
  });
  const [managerEnabled, setManagerEnabled] = useState(false);
  const [manager, setManager] = useState({
    fullName: "",
    username: "",
    jobTitle: "",
    email: "",
    password: "",
  });
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const excluded = new Set<string>();
  if (unit) {
    excluded.add(unit.id);
    let previous = 0;
    while (previous !== excluded.size) {
      previous = excluded.size;
      units.forEach((item) => {
        if (item.parentId && excluded.has(item.parentId)) excluded.add(item.id);
      });
    }
  }
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!Object.values(name).some((value) => value?.trim())) {
      setError(c.nameRequired);
      return;
    }
    if (
      !form.code.trim() ||
      (managerEnabled &&
        Object.entries(manager).some(
          ([key, value]) => key !== "email" && !value.trim(),
        ))
    ) {
      setError(c.required);
      return;
    }
    if (
      managerEnabled &&
      (manager.password.length < 8 || manager.password.length > 72)
    ) {
      setError(c.passwordInvalid);
      return;
    }
    if (
      managerEnabled &&
      manager.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(manager.email)
    ) {
      setError(c.emailInvalid);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    const payload = {
      ...form,
      code: form.code.trim(),
      nameI18n: name,
      parentId: form.parentId || null,
      ...(!unit && managerEnabled
        ? { managerAccount: { ...manager, email: manager.email || undefined } }
        : {}),
    };
    try {
      if (unit) await api.patch(`/admin/org-units/${unit.id}`, payload);
      else await api.post("/admin/org-units", payload);
      toast.success(c.saved);
      onSaved();
      onClose();
    } catch (cause) {
      if (classifyApiError(cause).isUncertainOutcome) {
        setError(
          getLocalizedApiError(cause, t, { isCriticalNonIdempotent: true }),
        );
        onSaved();
      } else {
        const code = isAxiosError(cause)
          ? cause.response?.data?.code
          : undefined;
        const mapped: Record<string, string> = {
          ORG_UNIT_ARCHIVE_BLOCKED: d.archiveBlocked,
          ORG_UNIT_INVALID_MANAGER: d.invalidRetainedManager,
          ORG_UNIT_IN_USE: d.unitInUse,
        };
        setError(mapped[code] ?? enterpriseError(cause, t));
      }
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !busyLock.current && onClose()}
    >
      <DialogContent
        onEscapeKeyDown={(event) => {
          if (busyLock.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (busyLock.current) event.preventDefault();
        }}
        closeLabel={c.close}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{unit ? d.editTitle : d.createTitle}</DialogTitle>
          <DialogDescription>{d.description}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={save} className="space-y-5">
          <fieldset disabled={busy} className="space-y-5">
            <MultiLangInput
              id="unit-name"
              label={d.name}
              value={name}
              onChange={setName}
              required
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="unit-code"
                label={d.code}
                value={form.code}
                required
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
              <EnterpriseSelect
                label={d.type}
                value={form.type}
                onValueChange={(value) =>
                  setForm({ ...form, type: value as OrgUnit["type"] })
                }
                options={[
                  { value: "DEPARTMENT", label: d.department },
                  { value: "BRANCH", label: d.branch },
                ]}
              />
            </div>
            <EnterpriseSelect
              label={d.parent}
              value={form.parentId}
              onValueChange={(value) => setForm({ ...form, parentId: value })}
              options={[
                { value: "", label: d.root },
                ...units
                  .filter((item) => !excluded.has(item.id))
                  .map((item) => ({
                    value: item.id,
                    label: `${resolveMultiLang(item.nameI18n, locale)} (${item.code})`,
                  })),
              ]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="unit-address"
                label={d.address}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
              <TextField
                id="unit-phone"
                label={d.phone}
                value={form.phone}
                type="tel"
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <ToggleField
              id="unit-active"
              label={c.active}
              checked={form.active}
              onChange={(active) => setForm({ ...form, active })}
            />
            {!unit ? (
              <section className="space-y-4 rounded-xl border p-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox
                    checked={managerEnabled}
                    onCheckedChange={(value) =>
                      setManagerEnabled(value === true)
                    }
                    aria-controls="manager-fields"
                  />
                  {d.createManager}
                </label>
                {managerEnabled ? (
                  <div id="manager-fields" className="space-y-4">
                    <p className="text-sm text-muted-foreground">
                      {d.managerHint}
                    </p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {(
                        [
                          "fullName",
                          "username",
                          "jobTitle",
                          "email",
                          "password",
                        ] as const
                      ).map((key) => (
                        <TextField
                          key={key}
                          id={`manager-${key}`}
                          label={d[key]}
                          type={
                            key === "password"
                              ? "password"
                              : key === "email"
                                ? "email"
                                : "text"
                          }
                          autoComplete={
                            key === "password" ? "new-password" : undefined
                          }
                          value={manager[key]}
                          onChange={(e) =>
                            setManager({ ...manager, [key]: e.target.value })
                          }
                          required={key !== "email"}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}
          </fieldset>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {c.cancel}
            </Button>
            <ButtonLoading
              disabled={busy}
              loading={busy}
              loadingText={c.saving}
            >
              {c.save}
            </ButtonLoading>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
