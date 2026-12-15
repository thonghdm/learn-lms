"use client";

import { useEffect, useRef, useId, useState } from "react";
import { Send } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { pillStyles } from "@/components/ui/pill-styles";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  AnnouncementTargetsPicker,
  fetchAnnouncementTargetOptions,
} from "@/components/admin/announcements/AnnouncementTargetsPicker";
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

const toLocalDateTime = (value: string | null | undefined) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

const toIsoDateTime = (value: string) =>
  value ? new Date(value).toISOString() : null;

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
  const [targets, setTargets] = useState({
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
  const [scheduledAt, setScheduledAt] = useState(
    toLocalDateTime(announcement?.scheduledAt),
  );
  const [expiresAt, setExpiresAt] = useState(
    toLocalDateTime(announcement?.expiresAt),
  );
  const [pinned, setPinned] = useState(announcement?.pinned ?? false);
  const [sendEmail, setSendEmail] = useState(announcement?.sendEmail ?? false);
  const lock = useRef(false);
  const [busyMode, setBusyMode] = useState<"draft" | "publish" | null>(null);
  const [canTargetAll, setCanTargetAll] = useState(true);

  useEffect(() => {
    let active = true;
    void fetchAnnouncementTargetOptions()
      .then((options) => {
        if (!active) return;
        const allowedAll = options.capabilities?.canTargetAll !== false;
        setCanTargetAll(allowedAll);
        if (!allowedAll && !announcement) {
          setTargetType("CUSTOM");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [announcement]);

  const busy = busyMode !== null;
  const selectedTotal =
    targets.orgUnitIds.length + targets.roleIds.length + targets.userIds.length;
  const contentPresent = Boolean(stripHtmlToText(contentHtml));
  const audiencePresent = targetType === "ALL" || selectedTotal > 0;
  const ready =
    Boolean(title.trim()) &&
    contentPresent &&
    contentHtml.length <= ANNOUNCEMENT_MAX_HTML &&
    audiencePresent;

  const submit = async (publishNow: boolean) => {
    if (!title.trim() || !contentPresent) {
      toast.error(t.common.admin.required);
      return;
    }
    if (contentHtml.length > ANNOUNCEMENT_MAX_HTML) {
      toast.error(t.common.admin.invalid);
      return;
    }
    if (!audiencePresent) {
      toast.error(m.customTargetRequired);
      return;
    }

    const now = new Date();
    const scheduledDate =
      publishNow || !scheduledAt ? null : new Date(scheduledAt);
    const expiryDate = expiresAt ? new Date(expiresAt) : null;
    if (scheduledDate && scheduledDate <= now) {
      toast.error(m.scheduleInPast);
      return;
    }
    if (expiryDate && expiryDate <= (scheduledDate ?? now)) {
      toast.error(m.expiryBeforeSchedule);
      return;
    }

    const payload: AnnouncementPayload = {
      title: title.trim(),
      contentHtml,
      targetType,
      targetOrgUnitIds: targetType === "CUSTOM" ? targets.orgUnitIds : [],
      targetRoleIds: targetType === "CUSTOM" ? targets.roleIds : [],
      targetUserIds: targetType === "CUSTOM" ? targets.userIds : [],
      scheduledAt: toIsoDateTime(scheduledDate ? scheduledAt : ""),
      expiresAt: toIsoDateTime(expiresAt),
      pinned,
      sendEmail,
      publishNow,
    };

    if (lock.current) return;
    lock.current = true;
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
      lock.current = false;
      setBusyMode(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !lock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={(event) => {
          if (lock.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (lock.current) event.preventDefault();
        }}
        closeLabel={t.common.admin.close}
        className="max-h-[90dvh] gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <div className="shrink-0 border-b px-6 py-5 pr-14">
          <DialogHeader>
            <DialogTitle>
              {announcement ? m.editTitle : m.createTitle}
            </DialogTitle>
            <DialogDescription>{m.description}</DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <fieldset disabled={busy} className="space-y-5">
            <TextField
              id={`${id}-title`}
              label={m.titleLabel}
              required
              maxLength={300}
              placeholder={m.titlePlaceholder}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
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
                {[
                  ...(canTargetAll
                    ? [{ value: "ALL" as const, label: a.targets.allCompany }]
                    : []),
                  { value: "CUSTOM" as const, label: a.targets.custom },
                ].map((option) => {
                  const active = targetType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setTargetType(option.value)}
                      className={`rounded-lg px-3 py-2 text-sm font-medium ${pillStyles(active)}`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {targetType === "CUSTOM" ? (
                <AnnouncementTargetsPicker
                  value={targets}
                  onChange={setTargets}
                  selectedUsers={announcement?.targets.users ?? []}
                />
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label
                  htmlFor={`${id}-scheduled`}
                  className="text-sm font-medium"
                >
                  {m.scheduleLabel}
                </label>
                <Input
                  id={`${id}-scheduled`}
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(event) => setScheduledAt(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {m.scheduleHint}
                </p>
              </div>
              <div className="space-y-2">
                <label
                  htmlFor={`${id}-expires`}
                  className="text-sm font-medium"
                >
                  {m.expiryLabel}
                </label>
                <Input
                  id={`${id}-expires`}
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(event) => setExpiresAt(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">{m.expiryHint}</p>
              </div>
            </div>

            <div className="grid gap-3 rounded-xl border bg-muted/30 p-4 sm:grid-cols-2">
              <label className="flex items-start gap-3 text-sm">
                <Checkbox
                  checked={pinned}
                  onCheckedChange={(checked) => setPinned(checked === true)}
                  className="mt-0.5"
                />
                <span>{m.pinnedLabel}</span>
              </label>
              <div className="space-y-2">
                <label className="flex items-start gap-3 text-sm">
                  <Checkbox
                    checked={sendEmail}
                    onCheckedChange={(checked) =>
                      setSendEmail(checked === true)
                    }
                    className="mt-0.5"
                  />
                  <span>{m.sendEmailLabel}</span>
                </label>
                <p className="pl-7 text-xs text-muted-foreground">
                  {m.sendEmailHint}
                </p>
              </div>
            </div>
          </fieldset>
        </div>

        <DialogFooter className="shrink-0 border-t bg-card px-6 py-4">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            {t.common.admin.cancel}
          </Button>
          <ButtonLoading
            loading={busyMode === "draft"}
            loadingText={t.common.loading.saving}
            type="button"
            variant="secondary"
            disabled={busy || !ready}
            onClick={() => void submit(false)}
          >
            {scheduledAt ? m.saveScheduled : m.saveDraft}
          </ButtonLoading>
          <div className="space-y-1">
            <ButtonLoading
              loading={busyMode === "publish"}
              loadingText={m.publishing}
              type="button"
              disabled={busy || !ready}
              onClick={() => void submit(true)}
            >
              <Send aria-hidden="true" className="size-4" />
              {m.publishNow}
            </ButtonLoading>
            {!ready ? (
              <p className="text-right text-xs text-warning">
                {m.missingRequired}
              </p>
            ) : null}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
