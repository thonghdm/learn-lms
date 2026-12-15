"use client";

import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { use } from "react";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { ArrowLeft, Award, LogIn, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  Certificate,
  displayDate,
  Organization,
  organizationRequest,
} from "@/lib/organizations";

export default function CertificatePage({
  params,
}: {
  params: Promise<{ id: string; certificateId: string }>;
}) {
  const { id, certificateId } = use(params);
  const { data: session, status } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.organizationWorkspace;
  const token = status === "authenticated" ? session?.accessToken : undefined;
  const { data, error, reload } = useAsyncResource(
    async (signal) => {
      const [certificates, org] = await Promise.all([
        organizationRequest<Certificate[]>(
          token!,
          "/" + id + "/certificates",
          "GET",
          undefined,
          signal,
        ),
        organizationRequest<Organization>(
          token!,
          "/" + id,
          "GET",
          undefined,
          signal,
        ),
      ]);
      return {
        certificate: certificates.find((item) => item.id === certificateId),
        org,
      };
    },
    [token, id, certificateId],
    { enabled: Boolean(token) },
  );
  const certificate = data?.certificate;
  const message =
    status === "authenticated" && !token
      ? t.common.admin.unauthorized
      : error
        ? getLocalizedApiError(error, t)
        : data && !certificate
          ? t.organizationWorkspace.certMissing
          : null;

  if (status === "unauthenticated") {
    return (
      <main id="main-content" className="container-page py-16">
        <EmptyState
          icon={LogIn}
          title={d.certSignIn}
          description={d.certHint}
          action={
            <Button asChild>
              <Link
                href={`/auth/signin?callbackUrl=/organizations/${id}/certificates/${certificateId}`}
              >
                {t.teamCenter.signIn}
              </Link>
            </Button>
          }
        />
      </main>
    );
  }

  return (
    <main
      id="main-content"
      className="mx-auto w-full max-w-4xl space-y-8 px-4 py-8 sm:px-8 print:p-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Button variant="ghost" asChild className="-ml-3 text-muted-foreground">
          <Link href={`/organizations/${id}`}>
            <ArrowLeft aria-hidden="true" />
            {d.back}
          </Link>
        </Button>
        <Button disabled={!certificate} onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          {d.print}
        </Button>
      </div>

      {message ? (
        <ErrorState
          message={message}
          onRetry={token ? reload : undefined}
          action={
            <Button asChild variant="ghost">
              <Link href={`/organizations/${id}`}>{d.back}</Link>
            </Button>
          }
        />
      ) : !data || !certificate ? (
        <LoadingRegion
          label={t.common.loading.section}
          className="flex flex-col items-center gap-6 rounded-xl border-4 border-muted p-6 sm:p-10"
        >
          <Skeleton className="size-16 rounded-full" />
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-10 w-80 max-w-full" />
          <Skeleton className="h-8 w-56 max-w-full" />
          <Skeleton className="h-7 w-72 max-w-full" />
        </LoadingRegion>
      ) : (
        <article className="space-y-8 wrap-anywhere rounded-xl border-4 border-primary/30 bg-card p-8 text-center text-card-foreground sm:p-12 print:rounded-none print:border-primary">
          <Award aria-hidden="true" className="mx-auto size-16 text-primary" />
          <p className="text-sm font-semibold text-muted-foreground">
            {data.org.name}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {d.certTitle}
          </h1>
          <div className="space-y-3">
            <p className="text-muted-foreground">{d.certifies}</p>
            <p className="text-3xl font-medium">{certificate.user?.username}</p>
            <p className="text-muted-foreground">{d.completed}</p>
            <h2 className="text-2xl font-semibold">
              {certificate.courseTitle}
            </h2>
          </div>
          <dl className="mx-auto grid max-w-md gap-2 border-t pt-6 text-sm">
            <div>
              <dt className="sr-only">{d.issued}</dt>
              <dd>
                {certificate.legacy
                  ? d.legacy
                  : `${d.issued} ${displayDate(certificate.issuedAt, data.org.timezone, intlTag)}`}
              </dd>
            </div>
            {certificate.expiresAt && (
              <div>
                <dt className="sr-only">{d.expiry}</dt>
                <dd>
                  {d.expiry}{" "}
                  {displayDate(certificate.expiresAt, data.org.timezone, intlTag)}
                </dd>
              </div>
            )}
            <div>
              <dt className="sr-only">{d.credential}</dt>
              <dd className="break-all font-mono text-xs text-muted-foreground">
                {d.credential} · {certificate.id}
              </dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">{d.record}</p>
        </article>
      )}
    </main>
  );
}
