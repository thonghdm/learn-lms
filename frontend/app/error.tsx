"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { StatusPage } from "@/components/layout/status-page";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();
  const common = t.learningCenter.common;
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      title={t.common.admin.errorTitle}
      description={
        <>
          {common.loadError}
          {error.digest ? (
            <span className="mt-2 block font-mono text-xs">{t.common.errorReference(error.digest)}</span>
          ) : null}
        </>
      }
    >
      <Button onClick={reset}>
        <RotateCcw aria-hidden="true" />
        {common.retry}
      </Button>
      <Button asChild variant="outline">
        <Link href="/">{t.common.home}</Link>
      </Button>
    </StatusPage>
  );
}
