"use client";
import { useId, useState } from "react";
import { Send } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import {
  AssignmentTargetsPicker,
  type AssignmentTargetsSelection,
} from "@/components/admin/courses/AssignmentTargetsPicker";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import { enterpriseError } from "@/lib/admin-enterprise";
import { stripHtmlToText } from "@/lib/html-text";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ANNOUNCEMENT_MAX_HTML,
  type AnnouncementItem,
  type AnnouncementPayload,
  type AnnouncementTargetType,
} from "@/types/admin-settings";

export function AnnouncementModal({
  announcement,
  onClose,
  onSaved,
}: {
  announcement?: AnnouncementItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const a = t.announcementsAdmin;
  const m = a.modal;
  const id = useId();

  const [title, setTitle] = useState(announcement?.title ?? "");
  const [contentHtml, setContentHtml] = useState(
    announcement?.contentHtml ?? "",
  );
  const [targetType, setTargetType] = useState<AnnouncementTargetType>(
    announcement?.targetType ?? "ALL",
  );
  const [targets, setTargets] = useState<AssignmentTargetsSelection>({
    targetType: "GROUP",
    orgUnitIds: Array.isArray(announcement?.targetOrgUnitIds)
      ? announcement.targetOrgUnitIds
      : [],
    roleIds: Array.isArray(announcement?.targetRoleIds)
      ? announcement.targetRoleIds
      : [],
    userIds: Array.isArray(announcement?.targetUserIds)
      ? announcement.targetUserIds
      : [],
  });
  const [busyMode, setBusyMode] = useState<"draft" | "publish" | null>(null);

  const busy = busyMode !== null;

  const submit = async (publishNow: boolean) => {
    if (!title.trim() || !stripHtmlToText(contentHtml)) {
      toast.error(t.common.admin.required);
      return;
    }
    if (contentHtml.length > ANNOUNCEMENT_MAX_HTML) {
      toast.error(t.common.admin.invalid);
      return;
    }
    if (
      targetType === "CUSTOM" &&
      targets.orgUnitIds.length === 0 &&
      targets.roleIds.length === 0 &&
      targets.userIds.length === 0
    ) {
      toast.error(m.customTargetRequired);
      return;
    }

    const payload: AnnouncementPayload = {
      title: title.trim(),
      contentHtml: contentHtml.slice(0, ANNOUNCEMENT_MAX_HTML),
      targetType,
      targetOrgUnitIds: targetType === "CUSTOM" ? targets.orgUnitIds : [],
      targetRoleIds: targetType === "CUSTOM" ? targets.roleIds : [],
      targetUserIds: targetType === "CUSTOM" ? targets.userIds : [],
      publishNow,
    };

    setBusyMode(publishNow ? "publish" : "draft");
    try {
      if (announcement) {
        await api.patch(`/admin/announcements/${announcement.id}`, payload);
      } else {
        await api.post("/admin/announcements", payload);
      }
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(a.publishedCannotEdit);
      } else {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>
            {announcement ? m.editTitle : m.createTitle}
          </DialogTitle>
          <DialogDescription>{m.description}</DialogDescription>
        </DialogHeader>

        <fieldset disabled={busy} className="space-y-5">
          <TextField
            id={`${id}-title`}
            label={m.titleLabel}
            required
            maxLength={300}
            placeholder={m.titlePlaceholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <AdminRichTextEditor
            id={`${id}-content`}
            label={m.contentLabel}
            required
            disabled={busy}
            placeholder={m.contentPlaceholder}
            hint={m.safeHtmlHint}
            maxLength={ANNOUNCEMENT_MAX_HTML}
            countMode="html"
            editorClassName="min-h-44 max-h-72"
            value={contentHtml}
            onChange={setContentHtml}
          />

          <div className="space-y-3">
            <p className="text-sm font-medium">{m.audienceLabel}</p>
            <div
              role="radiogroup"
              aria-label={m.audienceLabel}
              className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1"
            >
              {(
                [
                  { value: "ALL", label: a.targets.allCompany },
                  { value: "CUSTOM", label: a.targets.custom },
                ] as const
              ).map((option) => {
                const active = targetType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTargetType(option.value)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {targetType === "CUSTOM" ? (
              <AssignmentTargetsPicker value={targets} onChange={setTargets} />
            ) : null}
          </div>
        </fieldset>

        <DialogFooter className="border-t pt-4">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            {t.common.admin.cancel}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => void submit(false)}
          >
            {busyMode === "draft" ? <Spinner /> : null}
            {busyMode === "draft" ? t.common.admin.saving : m.saveDraft}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void submit(true)}
          >
            {busyMode === "publish" ? (
              <Spinner />
            ) : (
              <Send aria-hidden="true" className="size-4" />
            )}
            {busyMode === "publish" ? m.publishing : m.publishNow}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
