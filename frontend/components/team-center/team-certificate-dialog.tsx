"use client";
import { BUSINESS_TIMEZONE } from "@/lib/business-timezone";
import { usePolling } from "@/hooks/usePolling";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import type { TeamQuery } from "@/types/team-center";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CertificateRenderer } from "@/components/admin/certificates/designer/CertificateRenderer";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import {
  normalizeLayout,
  starterLayout,
  type CertificateValues,
} from "@/lib/certificate-layout";
import {
  fetchTeamCertificatePreview,
  reviewTeamCertificate,
} from "@/lib/team-center";
import { useLocale } from "@/lib/i18n/use-locale";
import type { TeamCertificateItem } from "@/types/team-center";
import { useTeamResource } from "./use-team-resource";
import { TeamState } from "./team-shared";

export function TeamCertificateDialog({
  token,
  item,
  onClose,
  onReviewed,
}: {
  token: string;
  item: TeamCertificateItem;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.teamCenter;
  const load = useCallback(
    (accessToken: string, _query: TeamQuery, signal: AbortSignal) =>
      fetchTeamCertificatePreview(accessToken, item.id, signal),
    [item.id],
  );
  const resource = useTeamResource(token, {}, load);
  const [note, setNote] = useState("");
  const [action, setAction] = useState<"approve" | "reject" | null>(null);
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(intlTag, {
          timeZone: BUSINESS_TIMEZONE,
          dateStyle: "medium",
        }).format(new Date(value))
      : d.unknown;
  const actual = resource.data?.values;
  const values: CertificateValues | null = actual
    ? {
        studentName: actual.studentName,
        employeeCode: actual.employeeCode || d.unknown,
        orgUnitName:
          resolveMultiLang(actual.orgUnitNameI18n, locale) || d.unknown,
        courseTitle: actual.courseTitle,
        courseHours:
          actual.courseHours === null ? d.unknown : String(actual.courseHours),
        issuedDate: date(actual.issuedAt),
        expiryDate: date(actual.expiresAt),
        certificateCode: actual.certificateCode,
      }
    : null;
  const config = resource.data?.template?.configJson;
  const layoutConfig =
    config && typeof config === "object" && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : {};
  const canReview =
    item.canReview &&
    !resource.backgroundError &&
    resource.data?.approvalStatus === "PENDING";
  const review = useSafeMutation(async (next: "approve" | "reject") => {
    setAction(next);
    try {
      await reviewTeamCertificate(token, item.id, next, note);
      toast.success(d.reviewSuccess);
      onReviewed();
    } catch (error) {
      const { kind } = classifyApiError(error);
      if (kind === "timeout" || kind === "network") {
        toast.error(t.common.loading.ambiguousOutcome);
        resource.reload();
      } else {
        toast.error(
          getLocalizedApiError(error, t, { fallback: d.reviewError }),
        );
        if (kind === "forbidden" || kind === "not_found") onReviewed();
        if (kind === "conflict") resource.reload();
      }
    } finally {
      setAction(null);
    }
  });
  const busy = review.pending;
  usePolling(
    () => {
      if (!busy && !resource.loading) resource.reload();
    },
    30_000,
    { enabled: Boolean(resource.data), refetchOnFocus: true },
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        closeLabel={d.close}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (busy) event.preventDefault();
        }}
        className="viewport-dialog min-w-0 p-4 sm:p-6 sm:max-w-5xl"
      >
        <DialogHeader>
          <DialogTitle>{item.canReview ? d.review : d.preview}</DialogTitle>
          <DialogDescription>{d.certificateHint}</DialogDescription>
        </DialogHeader>
        <TeamState {...resource} retry={resource.reload}>
          {resource.data && values ? (
            <div className="space-y-4">
              {resource.data.approvalStatus === "PENDING" ? (
                <Badge dot variant="warning">
                  {d.pending}
                </Badge>
              ) : null}
              {!resource.data.template ? (
                <p className="text-sm text-muted-foreground">{d.noTemplate}</p>
              ) : null}
              <div className="overflow-hidden rounded-lg border">
                <CertificateRenderer
                  layout={normalizeLayout(
                    layoutConfig,
                    starterLayout("classic", t.certificateStudio.starterCopy),
                  )}
                  backgroundUrl={resource.data.template?.backgroundUrl}
                  values={values}
                />
              </div>
              {item.isSelf && resource.data.approvalStatus === "PENDING" ? (
                <p className="text-sm text-warning">{d.cannotSelfReview}</p>
              ) : null}
              {canReview ? (
                <div className="space-y-2">
                  <Label htmlFor="team-review-note">{d.reviewNote}</Label>
                  <Textarea
                    id="team-review-note"
                    maxLength={10000}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={busy}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </TeamState>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {d.close}
          </Button>
          {canReview ? (
            <>
              <ButtonLoading
                variant="destructive"
                disabled={busy || resource.loading}
                loading={action === "reject"}
                loadingText={t.common.loading.confirming}
                onClick={() => void review.run("reject")}
              >
                {d.reject}
              </ButtonLoading>
              <ButtonLoading
                disabled={
                  busy ||
                  resource.loading ||
                  resource.data?.certificationsEnabled === false
                }
                loading={action === "approve"}
                loadingText={t.common.loading.confirming}
                onClick={() => void review.run("approve")}
              >
                {d.approve}
              </ButtonLoading>
            </>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
