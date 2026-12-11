"use client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import {
  normalizeLayout,
  starterLayout,
  type CertificateValues,
} from "@/lib/certificate-layout";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CertificatePreviewResponse } from "@/types/admin-settings";
import { CertificatePreviewModal } from "./designer/CertificatePreviewModal";

export function ApprovalCertificatePreview({
  id,
  onClose,
}: {
  id: string;
  onClose: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.certificateStudio;
  const resource = useAdminResource<CertificatePreviewResponse>(
    `/admin/certificates/approvals/${encodeURIComponent(id)}/preview`,
  );
  if (!resource.data)
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent
          closeLabel={t.common.admin.close}
          className="admin-console-theme"
        >
          <DialogHeader>
            <DialogTitle>{d.preview}</DialogTitle>
            <DialogDescription>{d.printHint}</DialogDescription>
          </DialogHeader>
          <EnterpriseState
            skeletonVariant="detail"
            loading={resource.loading}
            error={resource.error}
            retry={resource.reload}
          >
            {null}
          </EnterpriseState>
        </DialogContent>
      </Dialog>
    );
  const { template, values: actual, approvalStatus } = resource.data;
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(intlTag, { dateStyle: "medium" }).format(
          new Date(value),
        )
      : d.unavailable;
  const values: CertificateValues = {
    studentName: actual.studentName,
    employeeCode: actual.employeeCode || d.unavailable,
    orgUnitName:
      resolveMultiLang(actual.orgUnitNameI18n, locale) || d.unavailable,
    courseTitle: actual.courseTitle,
    courseHours:
      actual.courseHours === null ? d.unavailable : String(actual.courseHours),
    issuedDate: date(actual.issuedAt),
    expiryDate: actual.expiresAt ? date(actual.expiresAt) : d.noExpiry,
    certificateCode: actual.certificateCode,
  };
  return (
    <CertificatePreviewModal
      layout={normalizeLayout(
        template?.configJson ?? {},
        starterLayout("classic", d.starterCopy),
      )}
      backgroundUrl={template?.backgroundUrl}
      values={values}
      onClose={onClose}
      pending={approvalStatus !== "APPROVED"}
    />
  );
}
