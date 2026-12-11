"use client";
import { useRef, useState } from "react";
import { Eye, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import { normalizeLayout, starterLayout } from "@/lib/certificate-layout";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CertificateSettings,
  CertificateTemplate,
} from "@/types/admin-settings";
import { CertificateRenderer } from "./designer/CertificateRenderer";
import { CertificateStudio } from "./designer/CertificateStudio";
import { CertificatePreviewModal } from "./designer/CertificatePreviewModal";
import { TemplateActions } from "./TemplateActions";

export function CertificateTemplatesPanel() {
  const { t, locale } = useLocale();
  const c = t.certificatesAdmin,
    d = t.certificateStudio;
  const settings = useAdminResource<CertificateSettings>(
    "/admin/certificates/settings",
  );
  const templates = useAdminResource<CertificateTemplate[]>(
    "/admin/certificates/templates",
  );
  const [auto, setAuto] = useState<boolean | null>(null);
  const toggleLock = useRef(false);
  const [toggling, setToggling] = useState(false);
  const [editing, setEditing] = useState<CertificateTemplate | "new" | null>(
    null,
  );
  const [viewing, setViewing] = useState<CertificateTemplate | null>(null);
  const checked = auto ?? settings.data?.autoIssueCertificates ?? true;
  if (editing)
    return (
      <CertificateStudio
        key={editing === "new" ? "new" : editing.id}
        template={editing === "new" ? undefined : editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          templates.reload();
        }}
      />
    );
  return (
    <div className="space-y-5">
      <EnterpriseState
        skeletonVariant="form"
        loading={settings.loading && !settings.data}
        error={settings.error}
        retry={settings.reload}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
          <div className="min-w-0 flex-1 space-y-1">
            <Label htmlFor="certificate-auto-issue">{c.autoIssueLabel}</Label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {c.autoIssueHint}
            </p>
          </div>
          <Badge variant={checked ? "success" : "secondary"}>
            {checked ? d.enabled : d.disabled}
          </Badge>
          <Switch
            id="certificate-auto-issue"
            checked={checked}
            disabled={toggling || !settings.data}
            onCheckedChange={async (next) => {
              if (toggleLock.current) return;
              toggleLock.current = true;
              setAuto(next);
              setToggling(true);
              try {
                await api.patch("/admin/certificates/settings", {
                  autoIssueCertificates: next,
                });
                settings.reload();
                toast.success(t.common.admin.saved);
              } catch (error) {
                setAuto(null);
                toast.error(enterpriseError(error, t));
              } finally {
                toggleLock.current = false;
                setToggling(false);
              }
            }}
          />
        </div>
      </EnterpriseState>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{c.templatesHeading}</h2>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          {c.addTemplate}
        </Button>
      </div>
      <EnterpriseState
        skeletonVariant="cards"
        loading={templates.loading && !templates.data}
        error={templates.error}
        empty={templates.data?.length === 0}
        retry={templates.reload}
      >
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {templates.data?.map((item) => {
            const layout = normalizeLayout(
              item.configJson,
              starterLayout("classic", d.starterCopy),
            );
            const name = resolveMultiLang(item.nameI18n, locale);
            return (
              <article
                key={item.id}
                className="overflow-hidden rounded-xl border bg-card"
              >
                <button
                  type="button"
                  aria-label={`${d.preview}: ${name}`}
                  className="block w-full border-b p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => setViewing(item)}
                >
                  <div className="overflow-hidden rounded-md border shadow-sm">
                    <CertificateRenderer
                      layout={layout}
                      backgroundUrl={item.backgroundUrl}
                      values={d.sampleValues}
                    />
                  </div>
                </button>
                <div className="space-y-3 p-4">
                  <div>
                    <h3 className="font-semibold">{name}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {layout.validityMonths
                        ? d.months(layout.validityMonths)
                        : d.noExpiry}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {item.isDefault ? (
                      <Badge variant="info">{c.defaultBadge}</Badge>
                    ) : null}
                    <Badge
                      variant={
                        item.status === "ACTIVE" ? "success" : "secondary"
                      }
                    >
                      {c.statuses[item.status]}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setEditing(item)}
                    >
                      {d.design}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon-sm"
                      aria-label={d.preview}
                      onClick={() => setViewing(item)}
                    >
                      <Eye aria-hidden />
                    </Button>
                    <TemplateActions
                      item={item}
                      kind="certificates"
                      reload={templates.reload}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </EnterpriseState>
      {viewing ? (
        <CertificatePreviewModal
          layout={normalizeLayout(
            viewing.configJson,
            starterLayout("classic", d.starterCopy),
          )}
          backgroundUrl={viewing.backgroundUrl}
          values={d.sampleValues}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </div>
  );
}
