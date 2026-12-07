"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { TagModal } from "@/components/admin/tags/TagModal";
import { TagTable } from "@/components/admin/tags/TagTable";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import type { Tag, TagsResponse } from "@/types/admin-tags-media";

export default function TagsPage() {
  const { t, locale, intlTag } = useLocale();
  const d = t.tags,
    c = t.common.admin;
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editing, setEditing] = useState<Tag | "new" | null>(null);
  const [deleting, setDeleting] = useState<Tag | null>(null);
  const resource = useAdminResource<TagsResponse>(
    `/admin/tags?${new URLSearchParams({ search: query, page: String(page), pageSize: String(pageSize) })}`,
  );
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={d.title}
        description={d.description}
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus aria-hidden />
            {d.add}
          </Button>
        }
      />
      <Input
        className="max-w-md"
        value={search}
        placeholder={d.search}
        aria-label={d.search}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        empty={!resource.data?.items.length}
        retry={resource.reload}
      >
        <TagTable
          tags={resource.data?.items ?? []}
          onEdit={setEditing}
          onDelete={setDeleting}
        />
      </EnterpriseState>
      {resource.data ? (
        <EnterprisePagination
          pagination={resource.data.pagination}
          onPage={setPage}
          onSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}
      {editing ? (
        <TagModal
          tag={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={resource.reload}
        />
      ) : null}
      <ConfirmActionDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={d.deleteTitle}
        description={`${deleting ? resolveMultiLang(deleting.nameI18n, locale) : ""}. ${d.courses}: ${deleting?.courseCount.toLocaleString(intlTag) ?? 0} · ${d.questions}: ${deleting?.questionCount.toLocaleString(intlTag) ?? 0}. ${d.deleteHint}`}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/tags/${deleting.id}`);
            toast.success(c.deleted);
            if (resource.data?.items.length === 1 && page > 1)
              setPage(page - 1);
            else resource.reload();
          } catch (cause) {
            toast.error(enterpriseError(cause, t));
            throw cause;
          }
        }}
      />
    </div>
  );
}
