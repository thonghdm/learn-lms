"use client";

import { getLocalizedApiError } from "@/lib/api-error";
import type { Messages } from "@/lib/i18n";
import { AlertCircle, Pencil, Trash2 } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useLocale } from "@/lib/i18n/use-locale";
export { TableSkeleton } from "@/components/ui/loading";

export function getErrorMessage(
  error: unknown,
  t: Messages,
  fallback?: string,
): string {
  return getLocalizedApiError(error, t, { fallback });
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-header mb-6">
      <div className="space-y-1.5">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
      </div>
      {action ? (
        <div className="flex shrink-0 items-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}

/**
 * Edit + delete controls for a table row. Icon buttons carry accessible names
 * that include the row's label, and deletion always asks for confirmation.
 */
export function RowActions({
  itemLabel,
  onEdit,
  onDelete,
  deleteDescription,
}: {
  itemType: string;
  itemLabel: string;
  onEdit: () => void;
  onDelete: () => Promise<void> | void;
  deleteDescription: string;
}) {
  const { t } = useLocale();
  const copy = t.common.admin;
  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        onClick={onEdit}
        aria-label={[copy.edit, itemLabel].join(" ")}
        title={copy.edit}
      >
        <Pencil aria-hidden="true" />
      </Button>
      <ConfirmDialog
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
            aria-label={[copy.delete, itemLabel].join(" ")}
            title={copy.delete}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        }
        title={t.courses.confirmations.deleteTitle(itemLabel)}
        description={deleteDescription}
        confirmLabel={copy.delete}
        confirmingLabel={t.common.loading.deleting}
        onConfirm={onDelete}
        className="admin-console-theme"
        destructive
      />
    </div>
  );
}

export function TableSurface({ children }: { children: React.ReactNode }) {
  return (
    <div className="surface overflow-hidden [&_td]:px-4 [&_td]:py-3 [&_th]:h-11 [&_th]:px-4">
      {children}
    </div>
  );
}

type FieldControlProps = {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
};

/** Label + control + hint + error, with ARIA wiring handled for the control. */
export function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  className?: string;
  children: (props: FieldControlProps) => React.ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className ?? "space-y-2"}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          className="flex items-center gap-1.5 text-sm text-destructive"
        >
          <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Form-level error, e.g. when the server rejects a submission. */
export { FormAlert } from "@/components/ui/form-alert";
