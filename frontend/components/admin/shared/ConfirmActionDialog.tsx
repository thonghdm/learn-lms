"use client";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  confirmingLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  confirmingLabel?: string;
  cancelLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      confirmingLabel={confirmingLabel ?? confirmLabel}
      cancelLabel={cancelLabel}
      destructive={destructive}
      onConfirm={onConfirm}
      className="admin-console-theme"
    />
  );
}
