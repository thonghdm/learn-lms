"use client";
import { useId, useState } from "react";
import { Archive, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  FormActions,
  panelClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterpriseState,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  MultiLangInput,
  resolveMultiLang,
  type MultiLangValue,
} from "@/components/admin/shared/MultiLangInput";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError } from "@/lib/admin-enterprise";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CertificateSettings,
  CertificateTemplate,
  CertificateTemplatePayload,
} from "@/types/admin-settings";

function CertificateTemplateModal({
  template,
  onClose,
  onSaved,
}: {
  template?: CertificateTemplate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const c = t.certificatesAdmin;
  const id = useId();
  const [nameI18n, setNameI18n] = useState<MultiLangValue>(
    template?.nameI18n ?? {},
  );
  const [backgroundUrl, setBackgroundUrl] = useState(
    template?.backgroundUrl ?? "",
  );
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasName = Object.values(nameI18n).some((val) =>
      Boolean(val?.trim()),
    );
    if (!hasName) {
      toast.error(t.common.admin.nameRequired);
      return;
    }
    if (backgroundUrl.trim() && !IMAGE_URL_REGEX.test(backgroundUrl.trim())) {
      toast.error(t.courses.modal.validation.imageUrlInvalid);
      return;
    }
    const payload: CertificateTemplatePayload = {
      nameI18n,
      backgroundUrl: backgroundUrl.trim() || null,
    };
    setBusy(true);
    try {
      if (template) {
        await api.patch(`/admin/certificates/templates/${template.id}`, payload);
      } else {
        await api.post("/admin/certificates/templates", payload);
      }
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>
            {template ? c.editTemplate : c.addTemplate}
          </DialogTitle>
          <DialogDescription>{c.templatesHeading}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <fieldset disabled={busy} className="space-y-5">
            <MultiLangInput
              id={`${id}-name`}
              label={c.templateNameLabel}
              required
              value={nameI18n}
              onChange={setNameI18n}
            />

            <div className="space-y-2">
              <Label htmlFor={`${id}-bg`}>{c.backgroundUrlLabel}</Label>
              <CourseCoverInput
                id={`${id}-bg`}
                disabled={busy}
                value={backgroundUrl}
                onValueChange={setBackgroundUrl}
                placeholder={t.courses.modal.fields.imageUrlPlaceholder}
              />
            </div>

            <FormActions busy={busy}>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onClose}
              >
                {t.common.admin.cancel}
              </Button>
            </FormActions>
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CertificateTemplatesPanel() {
  const { t, locale, intlTag } = useLocale();
  const c = t.certificatesAdmin;
  const settings = useAdminResource<CertificateSettings>(
    "/admin/certificates/settings",
  );
  const templates = useAdminResource<CertificateTemplate[]>(
    "/admin/certificates/templates",
  );

  const [toggling, setToggling] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editing, setEditing] = useState<CertificateTemplate | "new" | null>(
    null,
  );
  const [deleting, setDeleting] = useState<CertificateTemplate | null>(null);

  const handleToggleAutoIssue = async (checked: boolean) => {
    setToggling(true);
    try {
      await api.patch("/admin/certificates/settings", {
        autoIssueCertificates: checked,
      });
      toast.success(t.common.admin.saved);
      settings.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setToggling(false);
    }
  };

  const handleSetDefault = async (item: CertificateTemplate) => {
    setBusyId(item.id);
    try {
      await api.patch(`/admin/certificates/templates/${item.id}/set-default`);
      toast.success(t.common.admin.saved);
      templates.reload();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(c.defaultConflict);
      } else {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleArchive = async (item: CertificateTemplate) => {
    setBusyId(item.id);
    try {
      await api.patch(`/admin/certificates/templates/${item.id}/archive`);
      toast.success(t.common.admin.saved);
      templates.reload();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(c.archiveConflict);
      } else {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <EnterpriseState
        loading={settings.loading && !settings.data}
        error={settings.error}
        retry={settings.reload}
      >
        {settings.data ? (
          <section className={`${panelClass} space-y-2`}>
            <ToggleField
              id="cert-auto-issue"
              label={c.autoIssueLabel}
              checked={settings.data.autoIssueCertificates}
              disabled={toggling}
              onChange={(checked) => void handleToggleAutoIssue(checked)}
            />
            <p className="text-xs text-muted-foreground">{c.autoIssueHint}</p>
          </section>
        ) : null}
      </EnterpriseState>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{c.templatesHeading}</h2>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          {c.addTemplate}
        </Button>
      </div>

      <EnterpriseState
        loading={templates.loading}
        error={templates.error}
        empty={templates.data?.length === 0}
        retry={templates.reload}
      >
        {templates.data ? (
          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{c.columns.name}</TableHead>
                  <TableHead>{c.columns.status}</TableHead>
                  <TableHead>{c.columns.updatedAt}</TableHead>
                  <TableHead className="text-right">
                    {c.columns.actions}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.data.map((item) => {
                  const name = resolveMultiLang(item.nameI18n, locale);
                  const rowBusy = busyId === item.id;
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="min-w-52">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{name}</span>
                          {item.isDefault ? (
                            <Badge
                              variant="outline"
                              className="border-primary/30 bg-primary/10 text-primary"
                            >
                              {c.defaultBadge}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={
                            item.status === "ACTIVE"
                              ? "border-success/30 bg-success-soft text-success"
                              : "bg-muted text-muted-foreground"
                          }
                        >
                          {c.statuses[item.status]}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: "medium",
                        }).format(new Date(item.updatedAt))}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {item.status === "ACTIVE" && !item.isDefault ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={rowBusy}
                              onClick={() => void handleSetDefault(item)}
                            >
                              <Star aria-hidden="true" className="size-3.5" />
                              {c.setDefault}
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={rowBusy}
                            aria-label={`${t.common.admin.edit} ${name}`}
                            onClick={() => setEditing(item)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          {item.status === "ACTIVE" && !item.isDefault ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              disabled={rowBusy}
                              aria-label={`${c.archiveAction} ${name}`}
                              onClick={() => void handleArchive(item)}
                            >
                              <Archive aria-hidden="true" />
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={rowBusy || item.isDefault}
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={`${t.common.admin.delete} ${name}`}
                            onClick={() => setDeleting(item)}
                          >
                            <Trash2 aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}
      </EnterpriseState>

      {editing !== null ? (
        <CertificateTemplateModal
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            templates.reload();
          }}
        />
      ) : null}

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={c.deleteTemplateTitle}
        description={c.deleteTemplateHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/certificates/templates/${deleting.id}`);
            toast.success(t.common.admin.deleted);
            templates.reload();
          } catch (error) {
            if (isAxiosError(error) && error.response?.status === 409) {
              toast.error(c.templateConflict);
            } else {
              toast.error(enterpriseError(error, t));
            }
            throw error;
          }
        }}
      />
    </div>
  );
}
