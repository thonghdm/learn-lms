"use client";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CertificateLayout,
  CertificateValues,
} from "@/lib/certificate-layout";
import { CertificateRenderer } from "./CertificateRenderer";
import styles from "./certificate.module.css";

export function CertificatePreviewModal({
  layout,
  backgroundUrl,
  values,
  onClose,
  pending = false,
}: {
  layout: CertificateLayout;
  backgroundUrl?: string | null;
  values: CertificateValues;
  onClose: () => void;
  pending?: boolean;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const printable = useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = useState(false);
  const print = async () => {
    setPrinting(true);
    try {
      await document.fonts.ready;
      await Promise.race([
        Promise.all(
          Array.from(printable.current?.querySelectorAll("img") ?? []).map(
            (image) => image.decode().catch(() => {}),
          ),
        ),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
      window.print();
    } finally {
      setPrinting(false);
    }
  };
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !printing) onClose();
        }}
      >
        <DialogContent
          closeLabel={t.common.admin.close}
          className="admin-console-theme max-h-[95dvh] overflow-y-auto sm:max-w-5xl"
        >
          <DialogHeader>
            <DialogTitle>{d.printPreview}</DialogTitle>
            <DialogDescription>{d.printHint}</DialogDescription>
          </DialogHeader>
          {pending ? <Badge variant="warning">{d.pendingPreview}</Badge> : null}
          <div className="overflow-hidden rounded-lg border shadow-sm">
            <CertificateRenderer
              layout={layout}
              backgroundUrl={backgroundUrl}
              values={values}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={printing}
              onClick={onClose}
            >
              {t.common.admin.close}
            </Button>
            <Button
              type="button"
              disabled={printing}
              onClick={() => void print()}
            >
              <Printer aria-hidden />
              {d.print}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {createPortal(
        <div ref={printable} className={styles.printRoot}>
          <CertificateRenderer
            layout={layout}
            backgroundUrl={backgroundUrl}
            values={values}
          />
        </div>,
        document.body,
      )}
    </>
  );
}
