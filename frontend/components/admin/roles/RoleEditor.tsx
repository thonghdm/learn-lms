"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LockKeyhole } from "lucide-react";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PermissionMatrix } from "./PermissionMatrix";
import styles from "./roles.module.css";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import {
  permissionCounts,
  suggestRoleCode,
} from "@/lib/admin-role-permissions";
import api from "@/lib/api";
import type { EnterpriseRole, ModuleMatrix } from "@/types/admin-org-rbac";

export function RoleEditor({
  role,
  modules,
  nextLevel,
}: {
  role?: EnterpriseRole;
  modules: ModuleMatrix;
  nextLevel: number;
}) {
  const { t } = useLocale();
  const d = t.roles,
    c = t.common.admin;
  const router = useRouter();
  const [name, setName] = useState(role?.nameI18n.vi ?? "");
  const [manualCode, setManualCode] = useState<string | null>(null);
  const code = role?.code ?? manualCode ?? suggestRoleCode(name);
  const [permissions, setPermissions] = useState(role?.permissions ?? {});
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = Boolean(role?.isSystemAdmin);
  const counts = permissionCounts(permissions, modules, locked);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (locked || busy) return;
    setError("");
    if (!name.trim()) {
      setError(c.nameRequired);
      return;
    }
    if (!code.trim()) {
      setError(c.required);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    const nameI18n = { ...role?.nameI18n, vi: name.trim() };
    try {
      if (role)
        await api.patch(`/admin/roles/${role.id}`, { nameI18n, permissions });
      else
        await api.post("/admin/roles", {
          code: code.trim(),
          nameI18n,
          level: nextLevel,
          permissions,
        });
      toast.success(c.saved);
      router.push("/admin/roles");
    } catch (cause) {
      setError(enterpriseError(cause, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <form noValidate onSubmit={save} className={`space-y-5 ${styles.theme}`}>
      {locked ? (
        <p
          className={`flex items-center gap-2 rounded-xl border p-4 text-sm ${styles.systemBadge}`}
        >
          <LockKeyhole aria-hidden className="size-4 shrink-0" />
          {d.locked}
        </p>
      ) : null}
      <fieldset disabled={locked || busy} className="min-w-0 space-y-5">
        <Card>
          <CardContent className="grid gap-5 p-5 md:grid-cols-2">
            <div className="space-y-2">
              <TextField
                id="role-name"
                label={d.vietnameseName}
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                aria-describedby="role-name-hint"
              />
              <p id="role-name-hint" className="text-xs text-muted-foreground">
                {d.nameHint}
              </p>
            </div>
            {role ? (
              <div className="space-y-2">
                <p id="role-code-label" className="text-sm font-medium">
                  {d.code}
                </p>
                <div
                  aria-labelledby="role-code-label"
                  className="flex min-h-9 items-center rounded-md border border-border bg-muted/40 px-3"
                >
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {role.code}
                  </Badge>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <TextField
                  id="role-code"
                  label={d.code}
                  value={code}
                  placeholder={d.codePlaceholder}
                  onChange={(event) => setManualCode(event.target.value)}
                  required
                  aria-describedby="role-code-hint"
                />
                <p
                  id="role-code-hint"
                  className="text-xs text-muted-foreground"
                >
                  {d.codeHint}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">{d.matrix}</h2>
            <Badge
              variant="outline"
              aria-live="polite"
              className={
                locked
                  ? `tabular-nums ${styles.systemBadge}`
                  : counts.enabled > 0
                    ? "border-emerald-500/25 bg-emerald-500/10 font-medium text-emerald-700 tabular-nums dark:text-emerald-300"
                    : "border-border bg-muted/70 text-muted-foreground tabular-nums"
              }
            >
              {d.permissionCount(counts.enabled, counts.total)}
            </Badge>
          </div>
          <PermissionMatrix
            modules={modules}
            value={permissions}
            onChange={setPermissions}
            locked={locked}
            disabled={busy}
            fullAccess={locked}
          />
        </section>
      </fieldset>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" asChild>
          <Link href="/admin/roles">{c.cancel}</Link>
        </Button>
        {!locked ? (
          <ButtonLoading type="submit" disabled={busy} loading={busy} loadingText={c.saving}>
            {c.save}
          </ButtonLoading>
        ) : null}
      </div>
    </form>
  );
}
