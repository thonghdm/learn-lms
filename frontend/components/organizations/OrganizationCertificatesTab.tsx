import { useLocale } from "@/lib/i18n/use-locale";
import Link from "next/link";
import { Award } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { displayDate, panel } from "@/lib/organizations";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

export function OrganizationCertificatesTab({
  id,
  data,
  org,
  selectTab,
}: Pick<ReadyOrganizationWorkspace, "id" | "data" | "org" | "selectTab">) {
  const { t, intlTag } = useLocale();
  const copy = t.organizationWorkspaceDetail;
  return data.certificates.length === 0 ? (
    <EmptyState
      icon={Award}
      title={copy.noCertificates}
      description={copy.noCertificatesDescription}
      action={
        <Button variant="outline" onClick={() => selectTab("training")}>
          {copy.goToTraining}
        </Button>
      }
    />
  ) : (
    <ul className="grid gap-4 md:grid-cols-2">
      {data.certificates.map((certificate) => {
        const expired = certificate.expiresAt
          ? new Date(certificate.expiresAt) < new Date()
          : false;
        return (
          <li key={certificate.id}>
            <article className={`${panel} flex h-full flex-col`}>
              <div className="flex items-start justify-between gap-3">
                <span className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                  <Award aria-hidden="true" className="size-5" />
                </span>
                {certificate.legacy ? (
                  <Badge dot variant="secondary">{copy.legacy}</Badge>
                ) : !certificate.expiresAt ? (
                  <Badge dot variant="success">{copy.noExpiry}</Badge>
                ) : expired ? (
                  <Badge dot variant="destructive">{copy.expired}</Badge>
                ) : (
                  <Badge dot variant="success">{copy.valid}</Badge>
                )}
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  {certificate.courseTitle}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {certificate.user?.username}
                </p>
              </div>
              <dl className="space-y-1 text-sm">
                <div>
                  <dt className="sr-only">{copy.issued}</dt>
                  <dd>
                    {certificate.legacy
                      ? copy.legacyIssued
                      : copy.issuedDate(
                          displayDate(certificate.issuedAt, org.timezone, intlTag),
                        )}
                  </dd>
                </div>
                <div>
                  <dt className="sr-only">{copy.validity}</dt>
                  <dd className="text-muted-foreground">
                    {certificate.legacy
                      ? copy.legacyRecord
                      : certificate.expiresAt
                        ? expired
                          ? copy.expiredDate(
                              displayDate(certificate.expiresAt, org.timezone, intlTag),
                            )
                          : copy.validUntilDate(
                              displayDate(certificate.expiresAt, org.timezone, intlTag),
                            )
                        : copy.noExpiry}
                  </dd>
                </div>
                <div>
                  <dt className="sr-only">{copy.credentialId}</dt>
                  <dd className="break-all font-mono text-xs text-muted-foreground">
                    {copy.credentialIdPrefix}
                    {certificate.id}
                  </dd>
                </div>
              </dl>
              <Button variant="outline" asChild className="mt-auto w-fit">
                <Link
                  href={`/organizations/${id}/certificates/${certificate.id}`}
                  aria-label={copy.viewCertificateLabel(
                    certificate.courseTitle,
                  )}
                >
                  {copy.viewCertificate}
                </Link>
              </Button>
            </article>
          </li>
        );
      })}
    </ul>
  );
}
