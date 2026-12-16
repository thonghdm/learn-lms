"use client";
import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";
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
    { keepPreviousData: true },
  );
  const total = resource.data?.pagination.total ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {d.title}
          </h1>
          <p className="text-sm text-muted-foreground tabular-nums">
            {resource.data ? d.totalCount(total) : d.description}
          </p>
        </div>
        <Button
          disabled={!resource.data?.capabilities?.create}
          onClick={() => setEditing("new")}
          className="h-10 rounded-xl px-4 font-medium"
        >
          <Plus aria-hidden="true" className="size-4" />
          {d.add}
        </Button>
      </div>

      <div className="relative max-w-xs">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          className="h-10 rounded-xl bg-card pl-9"
          value={search}
          placeholder={d.search}
          aria-label={d.search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </div>

      <EnterpriseState
        skeletonVariant="list"
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        error={resource.error}
        empty={!resource.data?.items.length}
        retry={resource.reload}
      >
        <TagTable
          tags={resource.data?.items ?? []}
          onEdit={resource.data?.capabilities?.update ? setEditing : undefined}
          onDelete={resource.data?.capabilities?.delete ? setDeleting : undefined}
        />
      </EnterpriseState>

      {resource.data ? (
        <EnterprisePagination
          disabled={resource.loading}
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
