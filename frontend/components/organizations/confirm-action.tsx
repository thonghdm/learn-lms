"use client";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

export function ConfirmAction({
  trigger,
  triggerLabel,
  title,
  description,
  confirmLabel,
  onConfirm,
  disabled,
  destructive = true,
  size = "sm",
}: {
  trigger: React.ReactNode;
  /** Accessible name for the trigger when its visible text is ambiguous out of context. */
  triggerLabel?: string;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
  disabled?: boolean;
  destructive?: boolean;
  size?: "sm" | "default";
}) {
  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="outline"
          size={size}
          disabled={disabled}
          aria-label={triggerLabel}
        >
          {trigger}
        </Button>
      }
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      destructive={destructive}
      onConfirm={onConfirm}
    />
  );
}
