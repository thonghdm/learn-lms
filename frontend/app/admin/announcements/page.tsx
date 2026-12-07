"use client";
import { useState } from "react";
import { Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ANNOUNCEMENT_STATUSES,
  type AnnouncementItem,
  type AnnouncementsResponse,
} from "@/types/admin-settings";

export default function AdminAnnouncementsPage() {
  const { t, locale, intlTag } = useLocale();
  const a = t.announcementsAdmin;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState("ALL");
  const [modalItem, setModalItem] = useState<AnnouncementItem | "new" | null>(
    null,
  );
  const [publishing, setPublishing] = useState<AnnouncementItem | null>(null);
  const [deleting, setDeleting] = useState<AnnouncementItem | null>(null);

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    status,
  });
  const resource = useAdminResource<AnnouncementsResponse>(
    `/admin/announcements?${params}`,
  );

  return (
    <div className="space-y-5">
      <AdminPageHeader
        eyebrow={a.eyebrow}
        title={a.title}
        description={a.description}
        action={
          <Button onClick={() => setModalItem("new")}>
            <Plus aria-hidden="true" />
            {a.createButton}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          className="min-w-52 flex-1"
          aria-label={a.searchPlaceholder}
          placeholder={a.searchPlaceholder}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={a.columns.status}
          className="w-44"
          value={status}
          onValueChange={(next) => {
            setStatus(next);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: a.allStatuses },
            ...ANNOUNCEMENT_STATUSES.map((value) => ({
              value,
              label: a.statuses[value],
            })),
          ]}
        />
      </div>

      <EnterpriseState
        loading={resource.loading}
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
                    const isDraft = item.status === "DRAFT";
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="max-w-xs min-w-52">
                          <p className="truncate font-medium">{item.title}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={
                              item.status === "PUBLISHED"
                                ? "border-success/30 bg-success-soft text-success"
                                : "border-warning/30 bg-warning-soft text-warning"
                            }
                          >
                            {a.statuses[item.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {item.targetType === "ALL" ? (
                            <Badge variant="secondary">
                              {a.targets.allCompany}
                            </Badge>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {item.targets.orgUnits.map((unit) => (
                                <Badge key={unit.id} variant="outline">
                                  {resolveMultiLang(unit.nameI18n, locale)}
                                </Badge>
                              ))}
                              {item.targets.roles.map((role) => (
                                <Badge key={role.id} variant="outline">
                                  {resolveMultiLang(role.nameI18n, locale)}
                                </Badge>
                              ))}
                              {item.targets.users.map((user) => (
                                <Badge key={user.id} variant="outline">
                                  {userName(user)}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {item.creator
                            ? userName(item.creator)
                            : t.common.admin.none}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {new Intl.DateTimeFormat(intlTag, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(new Date(timestamp))}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center gap-1">
                            {isDraft ? (
                              <>
                                <Button
                                  type="button"
                                  size="icon-sm"
                                  variant="outline"
                                  aria-label={`${t.common.admin.edit} ${item.title}`}
                                  onClick={() => setModalItem(item)}
                                >
                                  <Pencil aria-hidden="true" />
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setPublishing(item)}
                                >
                                  <Send
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                  {a.publishAction}
                                </Button>
                              </>
                            ) : null}
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                              aria-label={`${t.common.admin.delete} ${item.title}`}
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

      <ConfirmActionDialog
        open={publishing !== null}
        onOpenChange={(open) => !open && setPublishing(null)}
        title={publishing ? a.publishConfirmTitle(publishing.title) : ""}
        description={a.publishConfirmDescription}
        confirmLabel={a.publishAction}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!publishing) return;
          try {
            await api.post(`/admin/announcements/${publishing.id}/publish`);
            toast.success(t.common.admin.saved);
            resource.reload();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? a.deleteConfirmTitle(deleting.title) : ""}
        description={a.deleteConfirmDescription}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/announcements/${deleting.id}`);
            toast.success(t.common.admin.deleted);
            if (resource.data?.items.length === 1 && list.page > 1) {
              list.setPage(list.page - 1);
            } else {
              resource.reload();
            }
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </div>
  );
}
