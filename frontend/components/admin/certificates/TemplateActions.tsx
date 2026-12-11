"use client";
import { useRef, useState } from "react";
import { Archive, Copy, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { enterpriseError } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  CertificateTemplate,
  SurveyTemplate,
} from "@/types/admin-settings";

export function TemplateActions({
  item,
  kind,
  reload,
}: {
  item: CertificateTemplate | SurveyTemplate;
  kind: "certificates" | "surveys";
  reload: () => void;
}) {
  const { t, locale } = useLocale();
  const c = t.certificatesAdmin,
    d = t.certificateStudio;
  const busyLock = useRef(false);
  const [activeAction, setActiveAction] = useState<"duplicate" | "default" | "archive" | "delete" | null>(null);
  const busy = activeAction !== null;
  const [deleting, setDeleting] = useState(false);
  const endpoint = `/admin/${kind}/templates`;
  const perform = async (
    action: "duplicate" | "default" | "archive" | "delete",
  ) => {
    if (busyLock.current) return;
    busyLock.current = true;
    setActiveAction(action);
    try {
      if (action === "duplicate") {
        const nameI18n = {
          ...item.nameI18n,
          vi: `${item.nameI18n.vi || resolveMultiLang(item.nameI18n, locale)} (${d.copyName})`,
        };
        const content =
          "configJson" in item
            ? { backgroundUrl: item.backgroundUrl, configJson: item.configJson }
            : { questionsJson: item.questionsJson };
        await api.post(endpoint, { nameI18n, ...content });
      } else if (action === "delete")
        await api.delete(`${endpoint}/${item.id}`);
      else
        await api.patch(
          `${endpoint}/${item.id}/${action === "default" ? "set-default" : "archive"}`,
        );
      toast.success(t.common.admin.saved);
      reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      if (action === "delete") throw error;
    } finally {
      busyLock.current = false;
      setActiveAction(null);
    }
  };
  return (
    <>
      <ButtonLoading loading={activeAction === "duplicate"} loadingText={t.common.loading.saving}
        type="button"
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => void perform("duplicate")}
      >
        <Copy aria-hidden />
        {d.duplicate}
      </ButtonLoading>
      {!item.isDefault && item.status === "ACTIVE" ? (
        <>
          <ButtonLoading loading={activeAction === "default"} loadingText={t.common.loading.saving}
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void perform("default")}
          >
            <Star aria-hidden />
            {c.setDefault}
          </ButtonLoading>
          <ButtonLoading loading={activeAction === "archive"}
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={c.archiveAction}
            disabled={busy}
            onClick={() => void perform("archive")}
          >
            <Archive aria-hidden />
          </ButtonLoading>
        </>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        aria-label={t.common.admin.delete}
        disabled={busy || item.isDefault}
        className="text-destructive"
        onClick={() => setDeleting(true)}
      >
        <Trash2 aria-hidden />
      </Button>
      <ConfirmActionDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={c.deleteTemplateTitle}
        description={c.deleteTemplateHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={() => perform("delete")}
      />
    </>
  );
}
