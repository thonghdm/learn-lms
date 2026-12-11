"use client";

import { useRef, useState, type ReactElement, type ReactNode } from "react";
import { getLocalizedApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "./alert-dialog";
import { ButtonLoading } from "./button";

export function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  pendingContent,
  confirmLabel,
  confirmingLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
  className,
}: {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: ReactElement;
  title: string;
  description: ReactNode;
  pendingContent?: ReactNode;
  confirmLabel: string;
  confirmingLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => unknown;
  className?: string;
}) {
  const { t } = useLocale();
  const [localOpen, setLocalOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const locked = useRef(false);

  function changeOpen(next: boolean) {
    if (open === undefined) setLocalOpen(next);
    onOpenChange?.(next);
  }

  async function confirm() {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      changeOpen(false);
    } catch (error) {
      setError(error ?? true);
    } finally {
      locked.current = false;
      setPending(false);
    }
  }

  return (
    <AlertDialog
      open={open ?? localOpen}
      onOpenChange={(next) => {
        if (locked.current) return;
        setError(null);
        changeOpen(next);
      }}
    >
      {trigger && <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>}
      <AlertDialogContent
        className={className}
        onEscapeKeyDown={(event) => { if (locked.current) event.preventDefault(); }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {pending && pendingContent}
        {error !== null && (
          <p role="alert" className="text-sm text-destructive">
            {getLocalizedApiError(error, t)}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>
            {cancelLabel ?? t.common.admin.cancel}
          </AlertDialogCancel>
          <ButtonLoading
            type="button"
            variant={destructive ? "destructive" : "default"}
            loading={pending}
            loadingText={confirmingLabel ?? t.common.loading.confirming}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </ButtonLoading>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
