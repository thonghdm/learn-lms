"use client";
import { useState } from "react";
import Link from "next/link";
import { LockKeyhole, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import {
  DragHandleBadge,
  useDragReorder,
} from "@/components/admin/shared/AdminSortable";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAdminResource } from "@/hooks/useAdminResource";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import { cn } from "@/lib/utils";
import api from "@/lib/api";
import { enabledPermissionCount } from "@/lib/admin-role-permissions";
import styles from "@/components/admin/roles/roles.module.css";
import type { EnterpriseRole, RolesResponse } from "@/types/admin-org-rbac";

export default function RolesPage() {
  const { locale, intlTag, t } = useLocale();
  const c = t.common.admin,
    d = t.roles;
  const resource = useAdminResource<RolesResponse>("/admin/roles");
  const [optimistic, setOptimistic] = useState<{
    items: EnterpriseRole[];
    base: RolesResponse | null;
  } | null>(null);
  const roles =
    optimistic && optimistic.base === resource.data
      ? optimistic.items
      : (resource.data?.items ?? []);
  const movable = roles.filter((role) => !role.isSystemAdmin);
  const [action, setAction] = useState<{
    role: EnterpriseRole;
    type: "delete" | "default";
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const reorderMovable = async (fromIndex: number, toIndex: number) => {
    if (
      busy ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      toIndex >= movable.length
    ) {
      return;
    }
    const nextMovable = moveItem(movable, fromIndex, toIndex);
    const systemAdmins = roles.filter((role) => role.isSystemAdmin);
    const reindexed = [
      ...systemAdmins,
      ...nextMovable.map((role, idx) => ({
        ...role,
        level: systemAdmins.length + idx + 1,
      })),
    ];
    setOptimistic({ items: reindexed, base: resource.data });
    setBusy(true);
    try {
      await api.patch("/admin/roles/reorder", {
        orderedIds: nextMovable.map((role) => role.id),
      });
      resource.reload();
    } catch (cause) {
      setOptimistic(null);
      toast.error(enterpriseError(cause, t));
    } finally {
      setBusy(false);
    }
  };

  const { getDragProps } = useDragReorder({
    onReorder: reorderMovable,
    disabled: busy || movable.length <= 1,
  });

  return (
    <div className={`space-y-5 ${styles.theme}`}>
      <AdminPageHeader
        title={d.title}
        description={d.totalDescription(roles.length)}
        action={
          <Button asChild>
            <Link href="/admin/roles/new">
              <Plus aria-hidden />
              {d.add}
            </Link>
          </Button>
        }
      />
      <EnterpriseState
        loading={resource.loading && !roles.length}
        error={resource.error}
        empty={!roles.length}
        retry={resource.reload}
      >
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>{d.level}</TableHead>
                <TableHead>{d.name}</TableHead>
                <TableHead>{d.scope}</TableHead>
                <TableHead>{d.userCount}</TableHead>
                <TableHead className="text-end">{c.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => {
                const name = resolveMultiLang(role.nameI18n, locale);
                const enabledCount = enabledPermissionCount(role.permissions);
                const userCount = role.userCount ?? 0;
                const movableIndex = movable.findIndex(
                  (item) => item.id === role.id,
                );
                const isMovable = !role.isSystemAdmin && movableIndex >= 0;
                const drag = isMovable
                  ? getDragProps(movableIndex, { dataId: role.id })
                  : null;

                return (
                  <TableRow
                    key={role.id}
                    {...(drag ? drag.dragProps : {})}
                    className={cn(
                      role.isSystemAdmin && "bg-indigo-500/[0.03]",
                      drag?.isDragging && "opacity-45",
                      drag?.isDropTarget &&
                        "bg-primary/5 shadow-[inset_0_2px_0_0_var(--primary)]",
                    )}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {role.isSystemAdmin ? (
                          <>
                            <span className="inline-flex size-6 items-center justify-center">
                              <LockKeyhole
                                className={`size-4 ${styles.systemText}`}
                                aria-hidden
                              />
                            </span>
                            <span
                              className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${styles.systemBadge}`}
                            >
                              {role.level.toLocaleString(intlTag)}
                            </span>
                          </>
                        ) : (
                          <DragHandleBadge
                            index={role.level - 1}
                            disabled={busy || movable.length <= 1}
                            label={name}
                            onMoveDelta={(delta) =>
                              void reorderMovable(
                                movableIndex,
                                movableIndex + delta,
                              )
                            }
                          />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{name}</span>
                        {role.isSystemAdmin ? (
                          <Badge
                            variant="outline"
                            className={styles.systemBadge}
                          >
                            {d.systemAdmin}
                          </Badge>
                        ) : null}
                        {role.isDefault ? (
                          <Badge
                            variant="outline"
                            className="border-info/25 bg-info-soft text-info"
                          >
                            {d.default}
                          </Badge>
                        ) : null}
                      </div>
                      <Badge
                        variant="secondary"
                        className="mt-1 bg-muted font-mono text-[11px] text-muted-foreground"
                      >
                        {role.code}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {role.isSystemAdmin ? (
                        <Badge variant="outline" className={styles.systemBadge}>
                          <ShieldCheck aria-hidden className="size-3.5" />
                          {d.fullAccess}
                        </Badge>
                      ) : enabledCount ? (
                        <Badge
                          variant="outline"
                          className="border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        >
                          <ShieldCheck aria-hidden className="size-3.5" />
                          {d.adminPermissions(enabledCount)}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-border bg-muted/70 text-muted-foreground"
                        >
                          {d.learnerOnly}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      {userCount > 0 ? (
                        <Badge
                          variant="secondary"
                          className="bg-primary/10 text-primary tabular-nums"
                        >
                          {userCount.toLocaleString(intlTag)}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground tabular-nums">
                          {(0).toLocaleString(intlTag)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {!role.isDefault && !role.isSystemAdmin ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setAction({ role, type: "default" })}
                          >
                            {d.setDefault}
                          </Button>
                        ) : null}
                        <Button
                          asChild
                          variant="outline"
                          size="icon-sm"
                          className="rounded-full text-muted-foreground hover:text-primary"
                        >
                          <Link
                            href={`/admin/roles/${role.id}`}
                            aria-label={`${c.edit}: ${name}`}
                          >
                            <Pencil aria-hidden className="size-3.5" />
                          </Link>
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="outline"
                          className="rounded-full text-destructive hover:bg-destructive-soft"
                          aria-label={`${c.delete}: ${name}`}
                          disabled={
                            busy ||
                            role.isSystemAdmin ||
                            role.isDefault ||
                            Boolean(role.userCount)
                          }
                          onClick={() => setAction({ role, type: "delete" })}
                        >
                          <Trash2 aria-hidden className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </EnterpriseState>
      <div className="space-y-1 rounded-xl border bg-muted/30 p-3.5 text-xs leading-relaxed text-muted-foreground">
        <p>{d.hierarchyRule}</p>
        <p>{d.defaultRule}</p>
      </div>
      <ConfirmActionDialog
        open={Boolean(action)}
        onOpenChange={(open) => !open && setAction(null)}
        title={action?.type === "delete" ? d.deleteTitle : d.defaultTitle}
        description={`${action ? resolveMultiLang(action.role.nameI18n, locale) : ""}. ${action?.type === "delete" ? d.deleteHint : d.defaultHint}`}
        destructive={action?.type === "delete"}
        confirmLabel={action?.type === "delete" ? c.delete : c.confirm}
        cancelLabel={c.cancel}
        onConfirm={async () => {
          if (!action) return;
          try {
            if (action.type === "delete")
              await api.delete(`/admin/roles/${action.role.id}`);
            else
              await api.patch(`/admin/roles/${action.role.id}/set-default`, {});
            toast.success(c.saved);
            setOptimistic(null);
            resource.reload();
          } catch (cause) {
            toast.error(enterpriseError(cause, t));
            throw cause;
          }
        }}
      />
    </div>
  );
}
