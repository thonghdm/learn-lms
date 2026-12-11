"use client";

import type { ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  pendingContent,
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
  pendingContent?: ReactNode;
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
      pendingContent={pendingContent}
      confirmLabel={confirmLabel}
      confirmingLabel={confirmingLabel}
      cancelLabel={cancelLabel}
      destructive={destructive}
      onConfirm={onConfirm}
      className="admin-console-theme"
    />
  );
}
