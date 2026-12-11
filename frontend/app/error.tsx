"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { Button, ButtonLoading } from "@/components/ui/button";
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
  const [retrying, startTransition] = useTransition();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      title={t.common.loading.errorTitle}
      description={
        <>
          {common.loadError}
          {error.digest ? (
            <span className="mt-2 block font-mono text-xs">{t.common.errorReference(error.digest)}</span>
          ) : null}
        </>
      }
    >
      <ButtonLoading loading={retrying} loadingText={t.common.loading.refreshing} onClick={() => startTransition(reset)}>
        <RotateCcw aria-hidden="true" />
        {common.retry}
      </ButtonLoading>
      <Button asChild variant="outline">
        <Link href="/">{t.common.home}</Link>
      </Button>
    </StatusPage>
  );
}
