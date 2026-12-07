"use client";
import { useId, useRef, useState } from "react";
import {
  Bold,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Send,
  Underline,
} from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import {
  AssignmentTargetsPicker,
  type AssignmentTargetsSelection,
} from "@/components/admin/courses/AssignmentTargetsPicker";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ANNOUNCEMENT_MAX_HTML,
  type AnnouncementItem,
  type AnnouncementPayload,
  type AnnouncementTargetType,
} from "@/types/admin-settings";

function safeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/[^\s<>"]+$/i.test(trimmed)) return trimmed;
  return null;
}

export function AnnouncementModal({
  announcement,
  onClose,
  onSaved,
}: {
  announcement?: AnnouncementItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, intlTag } = useLocale();
  const a = t.announcementsAdmin;
  const m = a.modal;
  const id = useId();
  const contentRef = useRef<HTMLTextAreaElement>(null);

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
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [busyMode, setBusyMode] = useState<"draft" | "publish" | null>(null);

  const busy = busyMode !== null;
  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);

  const wrapSelection = (before: string, after: string) => {
    const el = contentRef.current;
    if (!el) {
      setContentHtml((prev) =>
        `${prev}${before}${after}`.slice(0, ANNOUNCEMENT_MAX_HTML),
      );
      return;
    }
    const start = el.selectionStart ?? contentHtml.length;
    const end = el.selectionEnd ?? contentHtml.length;
    const selected = contentHtml.slice(start, end);
    const next = `${contentHtml.slice(0, start)}${before}${selected}${after}${contentHtml.slice(end)}`.slice(
      0,
      ANNOUNCEMENT_MAX_HTML,
    );
    setContentHtml(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = Math.min(
        next.length,
        start + before.length + selected.length,
      );
      el.setSelectionRange(cursor, cursor);
    });
  };

  const insertLink = () => {
    const href = safeHref(linkUrl);
    if (!href) {
      toast.error(t.common.admin.invalid);
      return;
    }
    wrapSelection(`<a href="${href}">`, "</a>");
    setLinkUrl("");
    setLinkOpen(false);
  };

  const submit = async (publishNow: boolean) => {
    if (!title.trim() || !contentHtml.trim()) {
      toast.error(t.common.admin.required);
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

  const toolbarButtons = [
    {
      label: m.toolbar.bold,
      Icon: Bold,
      before: "<strong>",
      after: "</strong>",
    },
    {
      label: m.toolbar.italic,
      Icon: Italic,
      before: "<em>",
      after: "</em>",
    },
    {
      label: m.toolbar.underline,
      Icon: Underline,
      before: "<u>",
      after: "</u>",
    },
    {
      label: m.toolbar.heading,
      Icon: Heading2,
      before: "<h2>",
      after: "</h2>",
    },
    {
      label: m.toolbar.bulletList,
      Icon: List,
      before: "<ul>\n  <li>",
      after: "</li>\n</ul>",
    },
    {
      label: m.toolbar.numberedList,
      Icon: ListOrdered,
      before: "<ol>\n  <li>",
      after: "</li>\n</ol>",
    },
    {
      label: m.toolbar.quote,
      Icon: Quote,
      before: "<blockquote>",
      after: "</blockquote>",
    },
  ];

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

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor={`${id}-content`}>{m.contentLabel}</Label>
              <span className="text-xs tabular-nums text-muted-foreground">
                {m.charCounter(
                  formatNum(contentHtml.length),
                  formatNum(ANNOUNCEMENT_MAX_HTML),
                )}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl border bg-card">
              <div
                role="toolbar"
                aria-label={m.contentLabel}
                className="flex flex-wrap items-center gap-1 border-b bg-muted/40 p-1.5"
              >
                {toolbarButtons.map(({ label, Icon, before, after }) => (
                  <Button
                    key={label}
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={label}
                    title={label}
                    onClick={() => wrapSelection(before, after)}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                  </Button>
                ))}
                <Button
                  type="button"
                  size="icon-sm"
                  variant={linkOpen ? "secondary" : "ghost"}
                  aria-label={m.toolbar.link}
                  title={m.toolbar.link}
                  onClick={() => setLinkOpen((prev) => !prev)}
                >
                  <Link2 aria-hidden="true" className="size-4" />
                </Button>
              </div>

              {linkOpen ? (
                <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2">
                  <Input
                    type="url"
                    className="min-w-48 flex-1"
                    aria-label={m.linkPrompt}
                    placeholder={m.linkPrompt}
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        insertLink();
                      }
                    }}
                  />
                  <Button type="button" size="sm" onClick={insertLink}>
                    {t.common.admin.confirm}
                  </Button>
                </div>
              ) : null}

              <Textarea
                ref={contentRef}
                id={`${id}-content`}
                rows={8}
                maxLength={ANNOUNCEMENT_MAX_HTML}
                placeholder={m.contentPlaceholder}
                value={contentHtml}
                onChange={(e) =>
                  setContentHtml(
                    e.target.value.slice(0, ANNOUNCEMENT_MAX_HTML),
                  )
                }
                className="rounded-none border-0 shadow-none focus-visible:ring-0"
              />
            </div>

            <p className="text-xs text-muted-foreground">{m.safeHtmlHint}</p>
          </div>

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
