"use client";

import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useState } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  Mail,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { AnnouncementModal } from "@/components/admin/announcements/AnnouncementModal";
import { AnnouncementPreviewDialog } from "@/components/admin/announcements/AnnouncementPreviewDialog";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { stripHtmlToText } from "@/lib/html-text";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ANNOUNCEMENT_STATUSES,
  type AnnouncementItem,
  type AnnouncementStatus,
  type AnnouncementsResponse,
} from "@/types/admin-settings";

const statusClassNames: Record<AnnouncementStatus, string> = {
  DRAFT: "border-border bg-muted/60 text-muted-foreground",
  SCHEDULED:
    "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  PUBLISHED:
    "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  UNPUBLISHED:
    "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

const statClassNames: Record<AnnouncementStatus, string> = {
  DRAFT: "border-border bg-muted/60 text-foreground",
  SCHEDULED:
    "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  PUBLISHED:
    "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  UNPUBLISHED:
    "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

const targetClassNames = {
  unit:
    "border-orange-500/25 bg-orange-500/10 text-orange-800 dark:text-orange-200",
  role:
    "border-violet-500/25 bg-violet-500/10 text-violet-800 dark:text-violet-200",
  user:
    "border-teal-500/25 bg-teal-500/10 text-teal-800 dark:text-teal-200",
};

export default function AdminAnnouncementsPage() {
  const { t, locale, intlTag } = useLocale();
  const a = t.announcementsAdmin;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState<AnnouncementStatus | "ALL">("ALL");
  const [modalItem, setModalItem] = useState<AnnouncementItem | "new" | null>(
    null,
  );
  const [previewItem, setPreviewItem] = useState<AnnouncementItem | null>(null);
  const [publishing, setPublishing] = useState<AnnouncementItem | null>(null);
  const [unpublishing, setUnpublishing] = useState<AnnouncementItem | null>(
    null,
  );
  const [deleting, setDeleting] = useState<AnnouncementItem | null>(null);

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    status,
  });
  const resource = useAdminResource<AnnouncementsResponse>(
    `/admin/announcements?${params}`,
    { keepPreviousData: true },
  );
  const numberFormat = new Intl.NumberFormat(intlTag);
  const dateFormat = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const audienceItems = (item: AnnouncementItem) => [
    ...item.targets.orgUnits.map((unit) => ({
      id: `unit-${unit.id}`,
      label: resolveMultiLang(unit.nameI18n, locale),
      className: targetClassNames.unit,
    })),
    ...item.targets.roles.map((role) => ({
      id: `role-${role.id}`,
      label: resolveMultiLang(role.nameI18n, locale),
      className: targetClassNames.role,
    })),
    ...item.targets.users.map((user) => ({
      id: `user-${user.id}`,
      label: userName(user),
      className: targetClassNames.user,
    })),
  ];

  const publishAnnouncement = async () => {
    if (!publishing) return;
    try {
      await api.post(`/admin/announcements/${publishing.id}/publish`);
      toast.success(a.publishSuccess);
      setPublishing(null);
      resource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      throw error;
    }
  };

  const unpublishAnnouncement = async () => {
    if (!unpublishing) return;
    try {
      await api.post(`/admin/announcements/${unpublishing.id}/unpublish`);
      toast.success(a.unpublishSuccess);
      setUnpublishing(null);
      resource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
      throw error;
    }
  };

  const deleteAnnouncement = async () => {
    if (!deleting) return;
    try {
      await api.delete(`/admin/announcements/${deleting.id}`);
      toast.success(t.common.admin.deleted);
      setDeleting(null);
      if (resource.data?.items.length === 1 && list.page > 1) {
        list.setPage(list.page - 1);
      } else {
        resource.reload();
      }
    } catch (error) {
      toast.error(enterpriseError(error, t));
      throw error;
    }
  };

  const { isBusy, runKeyed } = useKeyedBusy();
  const duplicateAnnouncement = (item: AnnouncementItem) => runKeyed(item.id, async () => {
    try {
      await api.post(`/admin/announcements/${item.id}/duplicate`);
      toast.success(a.duplicateSuccess);
      resource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  });

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow={a.eyebrow}
        title={a.title}
        description={a.description}
        action={
          <>
            {resource.data ? (
              <span className="text-sm text-muted-foreground">
                {a.totalCount(numberFormat.format(resource.data.counts.total))}
              </span>
            ) : null}
            <Button onClick={() => setModalItem("new")}>
              <Plus aria-hidden="true" />
              {a.createButton}
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {ANNOUNCEMENT_STATUSES.map((value) => {
          const active = status === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setStatus(active ? "ALL" : value);
                list.setPage(1);
              }}
              className={`flex min-h-20 items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                statClassNames[value]
              } ${active ? "ring-2 ring-primary/40" : "hover:border-primary/30"}`}
            >
              <span className="text-sm font-medium">{a.statuses[value]}</span>
              <span className="text-2xl font-semibold tabular-nums">
                {numberFormat.format(resource.data?.counts[value] ?? 0)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="pl-9"
            aria-label={a.searchPlaceholder}
            placeholder={a.searchPlaceholder}
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
          />
        </div>
        {status !== "ALL" ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => {
              setStatus("ALL");
              list.setPage(1);
            }}
          >
            {a.allStatuses}
          </Button>
        ) : null}
      </div>

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={6}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{a.columns.title}</TableHead>
                    <TableHead>{a.columns.status}</TableHead>
                    <TableHead>{a.columns.audience}</TableHead>
                    <TableHead>{a.columns.creator}</TableHead>
                    <TableHead>{a.columns.date}</TableHead>
                    <TableHead className="text-right">
                      {a.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((item) => {
                    const timestamp = item.publishedAt ?? item.createdAt;
                    const itemTargets = audienceItems(item);
                    const statusDate =
                      item.status === "SCHEDULED"
                        ? item.scheduledAt
                        : item.expiresAt;
                    const statusDateLabel =
                      item.status === "SCHEDULED"
                        ? a.preview.scheduledAt
                        : a.preview.expiresAt;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="max-w-sm min-w-56">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate font-medium">{item.title}</p>
                            {item.pinned ? (
                              <Badge className="border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                                <Pin aria-hidden="true" />
                                {a.pinnedBadge}
                              </Badge>
                            ) : null}
                            {item.sendEmail ? (
                              <span
                                role="img"
                                aria-label={a.emailBadge}
                                title={a.emailBadge}
                                className="inline-flex text-muted-foreground"
                              >
                                <Mail aria-hidden="true" className="size-3.5" />
                              </span>
                            ) : null}
                          </div>
                          <p className="line-clamp-1 text-xs text-muted-foreground">
                            {stripHtmlToText(item.contentHtml)}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={statusClassNames[item.status]}
                          >
                            {a.statuses[item.status]}
                          </Badge>
                          {statusDate ? (
                            <p className="mt-1 text-xs text-muted-foreground">
                              {statusDateLabel}:{" "}
                              {dateFormat.format(new Date(statusDate))}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {item.targetType === "ALL" ? (
                            <Badge className="border-sky-500/25 bg-sky-500/10 text-sky-800 dark:text-sky-200">
                              {a.targets.allCompany}
                            </Badge>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {itemTargets.slice(0, 3).map((target) => (
                                <Badge
                                  key={target.id}
                                  variant="outline"
                                  className={target.className}
                                >
                                  {target.label}
                                </Badge>
                              ))}
                              {itemTargets.length > 3 ? (
                                <Badge variant="secondary">
                                  {a.targets.moreCount(
                                    numberFormat.format(itemTargets.length - 3),
                                  )}
                                </Badge>
                              ) : null}
                              {!itemTargets.length ? (
                                <Badge variant="secondary">
                                  {a.targets.custom}
                                </Badge>
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {item.creator
                            ? userName(item.creator)
                            : t.common.admin.none}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {dateFormat.format(new Date(timestamp))}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={`${a.actions.preview} ${item.title}`}
                              title={a.actions.preview}
                              onClick={() => setPreviewItem(item)}
                            >
                              <Eye aria-hidden="true" />
                            </Button>
                            {item.status !== "PUBLISHED" ? (
                              <>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={`${a.actions.edit} ${item.title}`}
                                  title={a.actions.edit}
                                  onClick={() => setModalItem(item)}
                                >
                                  <Pencil aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={`${a.publishAction} ${item.title}`}
                                  title={a.publishAction}
                                  onClick={() => setPublishing(item)}
                                >
                                  <Send aria-hidden="true" />
                                </Button>
                              </>
                            ) : (
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                aria-label={`${a.unpublishAction} ${item.title}`}
                                title={a.unpublishAction}
                                onClick={() => setUnpublishing(item)}
                              >
                                <EyeOff aria-hidden="true" />
                              </Button>
                            )}
                            <ButtonLoading
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              aria-label={`${a.actions.duplicate} ${item.title}`}
                              title={a.actions.duplicate}
                              loading={isBusy(item.id)}
                              onClick={() => void duplicateAnnouncement(item)}
                            >
                              <Copy aria-hidden="true" />
                            </ButtonLoading>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                              aria-label={`${t.common.admin.delete} ${item.title}`}
                              title={t.common.admin.delete}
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

            <EnterprisePagination
              disabled={resource.loading}
              pagination={resource.data.pagination}
              onPage={list.setPage}
              onSize={list.setPageSize}
            />
          </>
        ) : null}
      </EnterpriseState>

      {modalItem !== null ? (
        <AnnouncementModal
          key={modalItem === "new" ? "new" : modalItem.id}
          announcement={modalItem === "new" ? undefined : modalItem}
          onClose={() => setModalItem(null)}
          onSaved={() => {
            setModalItem(null);
            resource.reload();
          }}
        />
      ) : null}

      {previewItem ? (
        <AnnouncementPreviewDialog
          announcement={previewItem}
          onClose={() => setPreviewItem(null)}
        />
      ) : null}

      <ConfirmActionDialog
        open={publishing !== null}
        onOpenChange={(open) => !open && setPublishing(null)}
        title={publishing ? a.publishConfirmTitle(publishing.title) : ""}
        description={a.publishConfirmDescription}
        confirmLabel={a.publishAction}
        confirmingLabel={t.common.admin.saving}
        cancelLabel={t.common.admin.cancel}
        onConfirm={publishAnnouncement}
      />

      <ConfirmActionDialog
        open={unpublishing !== null}
        onOpenChange={(open) => !open && setUnpublishing(null)}
        title={
          unpublishing ? a.unpublishConfirmTitle(unpublishing.title) : ""
        }
        description={a.unpublishConfirmDescription}
        confirmLabel={a.unpublishAction}
        confirmingLabel={t.common.admin.saving}
        cancelLabel={t.common.admin.cancel}
        onConfirm={unpublishAnnouncement}
      />

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? a.deleteConfirmTitle(deleting.title) : ""}
        description={a.deleteConfirmDescription}
        destructive
        confirmLabel={t.common.admin.delete}
        confirmingLabel={a.deleting}
        cancelLabel={t.common.admin.cancel}
        onConfirm={deleteAnnouncement}
      />
    </div>
  );
}
