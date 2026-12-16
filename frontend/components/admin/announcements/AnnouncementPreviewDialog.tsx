"use client";

import {
  CalendarClock,
  CalendarDays,
  Clock3,
  Pin,
} from "lucide-react";
import {
  Badge,
} from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { sanitizeRichHtml } from "@/lib/html-text";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AnnouncementItem } from "@/types/admin-settings";

export function AnnouncementPreviewDialog({
  announcement,
  onClose,
}: {
  announcement: AnnouncementItem;
  onClose: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const a = t.announcementsAdmin;
  const dateFormat = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const targets = [
    ...announcement.targets.orgUnits.map((unit) => ({
      id: `unit-${unit.id}`,
      label: resolveMultiLang(unit.nameI18n, locale),
      className:
        "border-warning/30 bg-warning-soft text-warning",
    })),
    ...announcement.targets.roles.map((role) => ({
      id: `role-${role.id}`,
      label: resolveMultiLang(role.nameI18n, locale),
      className:
        "border-accent-foreground/30 bg-accent text-accent-foreground",
    })),
    ...announcement.targets.users.map((user) => ({
      id: `user-${user.id}`,
      label: userName(user),
      className:
        "border-success/30 bg-success-soft text-success",
    })),
  ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="max-h-[88dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{a.preview.title}</DialogTitle>
          <DialogDescription>{announcement.title}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{a.statuses[announcement.status]}</Badge>
            {announcement.pinned ? (
              <Badge variant="warning">
                <Pin aria-hidden="true" />
                {a.pinnedBadge}
              </Badge>
            ) : null}
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">{a.preview.audience}</h3>
            {announcement.targetType === "ALL" ? (
              <Badge variant="info">
                {a.targets.allCompany}
              </Badge>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {targets.map((target) => (
                  <Badge
                    key={target.id}
                    variant="outline"
                    className={target.className}
                  >
                    {target.label}
                  </Badge>
                ))}
                {!targets.length ? (
                  <Badge variant="secondary">{a.targets.custom}</Badge>
                ) : null}
              </div>
            )}
          </section>

          <div className="grid gap-2 text-sm sm:grid-cols-3">
            {announcement.publishedAt ? (
              <p className="flex items-start gap-2 text-muted-foreground">
                <CalendarDays
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    {a.preview.publishedAt}
                  </span>
                  {dateFormat.format(new Date(announcement.publishedAt))}
                </span>
              </p>
            ) : null}
            {announcement.scheduledAt ? (
              <p className="flex items-start gap-2 text-muted-foreground">
                <CalendarClock
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    {a.preview.scheduledAt}
                  </span>
                  {dateFormat.format(new Date(announcement.scheduledAt))}
                </span>
              </p>
            ) : null}
            {announcement.expiresAt ? (
              <p className="flex items-start gap-2 text-muted-foreground">
                <Clock3
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    {a.preview.expiresAt}
                  </span>
                  {dateFormat.format(new Date(announcement.expiresAt))}
                </span>
              </p>
            ) : null}
          </div>

          <section className="space-y-2 border-t pt-4">
            <h3 className="text-sm font-semibold">{a.preview.content}</h3>
            <div
              className="announcement-content min-h-24 break-words text-sm leading-7 [&_blockquote]:border-s-2 [&_blockquote]:border-primary/40 [&_blockquote]:ps-3 [&_h1]:my-3 [&_h1]:text-xl [&_h2]:my-3 [&_h2]:text-lg [&_h3]:my-2 [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:list-decimal [&_p]:my-2 [&_pre]:overflow-x-auto [&_ul]:list-disc"
              dangerouslySetInnerHTML={{
                __html: sanitizeRichHtml(announcement.contentHtml),
              }}
            />
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
