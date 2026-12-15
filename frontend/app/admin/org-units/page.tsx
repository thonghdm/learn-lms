"use client";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import { useSession } from "next-auth/react";
import { Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { OrgUnitModal } from "@/components/admin/org-units/OrgUnitModal";
import { OrgUnitTree } from "@/components/admin/org-units/OrgUnitTree";
import { TransferEmployeeModal } from "@/components/admin/org-units/TransferEmployeeModal";
import { CsvImportModal } from "@/components/admin/shared/CsvImportModal";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError, flattenUnits } from "@/lib/admin-enterprise";
import { moveItem } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import type {
  OrgUnit,
  OrgUnitMember,
  OrgUnitsResponse,
} from "@/types/admin-org-rbac";

function reorderTreeNode(
  nodes: OrgUnit[],
  unitId: string,
  delta: number,
): OrgUnit[] {
  const idx = nodes.findIndex((n) => n.id === unitId);
  if (idx >= 0) {
    const target = Math.max(0, Math.min(nodes.length - 1, idx + delta));
    return moveItem(nodes, idx, target);
  }
  return nodes.map((node) =>
    node.children?.length
      ? { ...node, children: reorderTreeNode(node.children, unitId, delta) }
      : node,
  );
}

export default function OrgUnitsPage() {
  const { data: session } = useSession();
  const accountId = session?.user?.id ?? "anon";
  return <OrgUnitsWorkspace key={accountId} />;
}

function OrgUnitsWorkspace() {
  const { locale, t } = useLocale();
  const c = t.common.admin,
    d = t.orgUnits;
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search);
  const all = useAdminResource<OrgUnitsResponse>(
    "/admin/org-units?pageSize=100",
    { keepPreviousData: true },
  );
  const filtered = useAdminResource<OrgUnitsResponse>(
    debounced
      ? `/admin/org-units?search=${encodeURIComponent(debounced)}&pageSize=100`
      : null,
    { keepPreviousData: true },
  );
  const resource = debounced ? filtered : all;
  const [editing, setEditing] = useState<OrgUnit | "new" | null>(null);
  const [deleting, setDeleting] = useState<OrgUnit | null>(null);
  const [importing, setImporting] = useState(false);
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [membersRevision, setMembersRevision] = useState(0);
  const [transferring, setTransferring] = useState<{
    member: OrgUnitMember;
    unit: OrgUnit;
  } | null>(null);
  const [optimisticTree, setOptimisticTree] = useState<{
    tree: OrgUnit[];
    base: OrgUnitsResponse | null;
  } | null>(null);
  const tree =
    optimisticTree?.base === resource.data
      ? optimisticTree.tree
      : (resource.data?.tree ?? []);
  const total = flattenUnits(tree).length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const reload = () => {
    setOptimisticTree(null);
    resource.reload();
    all.reload();
    setMembersRevision((value) => value + 1);
  };
  const reorder = async (unit: OrgUnit, delta: number) => {
    const steps = Math.abs(delta);
    if (busy || busyLock.current || !steps) return;
    busyLock.current = true;
    const direction = delta < 0 ? "up" : "down";
    setOptimisticTree({
      tree: reorderTreeNode(tree, unit.id, delta),
      base: resource.data,
    });
    setBusy(true);
    try {
      for (let i = 0; i < steps; i++) {
        await api.patch(`/admin/org-units/${unit.id}/reorder`, { direction });
      }
      resource.reload();
      all.reload();
    } catch (error) {
      setOptimisticTree(null);
      resource.reload();
      all.reload();
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={d.title}
        description={d.totalDescription(all.data?.pagination.total ?? total)}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload aria-hidden />
              {d.import}
            </Button>
            <Button className="rounded-xl" onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              {d.add}
            </Button>
          </div>
        }
      />
      <div className="relative max-w-md">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={search}
          onChange={(e) => {
            setOptimisticTree(null);
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder={d.search}
          aria-label={d.search}
          className="ps-9"
        />
      </div>
      <EnterpriseState
        skeletonVariant="list"
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        error={resource.error ?? all.error}
        empty={!tree.length}
        retry={reload}
      >
        <OrgUnitTree
          tree={tree}
          busy={busy}
          page={currentPage}
          pageSize={pageSize}
          membersRevision={membersRevision}
          onTransfer={(member, unit) => setTransferring({ member, unit })}
          onEdit={setEditing}
          onDelete={setDeleting}
          onReorder={(unit, delta) => void reorder(unit, delta)}
          onRefresh={reload}
        />
      </EnterpriseState>
      {total ? (
        <EnterprisePagination
          disabled={resource.loading}
          pagination={{ page: currentPage, pageSize, total, totalPages }}
          onPage={setPage}
          onSize={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}
      {transferring ? (
        <TransferEmployeeModal
          member={transferring.member}
          source={transferring.unit}
          units={all.data?.tree ?? []}
          onClose={() => setTransferring(null)}
          onSaved={reload}
        />
      ) : null}
      {editing ? (
        <OrgUnitModal
          unit={editing === "new" ? undefined : editing}
          units={flattenUnits(all.data?.tree ?? [])}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      ) : null}
      {importing ? (
        <CsvImportModal
          endpoint="/admin/org-units/import"
          hint={d.importHint}
          onClose={() => setImporting(false)}
          onImported={reload}
        />
      ) : null}
      <ConfirmActionDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={d.deleteTitle}
        description={`${deleting ? resolveMultiLang(deleting.nameI18n, locale) : ""}. ${d.deleteHint}`}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/org-units/${deleting.id}`);
            toast.success(c.deleted);
            reload();
          } catch (error) {
            const code = isAxiosError(error)
              ? error.response?.data?.code
              : undefined;
            toast.error(
              code === "ORG_UNIT_IN_USE"
                ? d.unitInUse
                : enterpriseError(error, t),
            );
            throw error;
          }
        }}
      />
    </div>
  );
}
