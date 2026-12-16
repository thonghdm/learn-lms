"use client";
import { useRef, useState } from "react";
import {
  ArrowUp,
  CheckSquare,
  Copy,
  Scissors,
  FolderPlus,
  Grid2X2,
  List,
  ClipboardPaste,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { toast } from "sonner";
import { ProgressLoading } from "@/components/ui/loading";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { FolderModal } from "./FolderModal";
import { MediaContents } from "./MediaContents";
import { MediaPreviewModal } from "./MediaPreviewModal";
import { MediaStorageSummary } from "./MediaStorageSummary";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  acceptsMime,
  MAX_UPLOAD_BYTES,
  MEDIA_ACCEPT,
  mediaError,
} from "@/lib/admin-media";
import api from "@/lib/api";
import {
  MEDIA_CATEGORIES,
  type MediaAsset,
  type MediaFolder,
  type MediaResponse,
} from "@/types/admin-tags-media";

export function MediaBrowser({
  accept,
  initialFolderId = null,
  onSelect,
}: {
  accept?: string[];
  initialFolderId?: string | null;
  onSelect?: (asset: MediaAsset) => void;
}) {
  const { t } = useLocale();
  const d = t.media,
    c = t.common.admin;
  const [folderId, setFolderId] = useState<string | null>(initialFolderId);
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search);
  const [category, setCategory] = useState("");
  const params = new URLSearchParams({ search: query });
  if (folderId) params.set("folderId", folderId);
  if (category) params.set("category", category);
  const resource = useAdminResource<MediaResponse>(`/admin/media?${params}`, { keepPreviousData: true });
  const [view, setView] = useState<"list" | "grid">("list");
  const [selection, setSelection] = useState<{
    folderId: string | null;
    ids: string[];
  }>({
    folderId: null,
    ids: [],
  });
  const [clipboard, setClipboard] = useState<{
    ids: string[];
    mode: "move" | "copy";
  } | null>(null);
  const busyLock = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [editingFolder, setEditingFolder] = useState<
    MediaFolder | "new" | null
  >(null);
  const [deletingFolder, setDeletingFolder] = useState<MediaFolder | null>(
    null,
  );
  const [deletingAssets, setDeletingAssets] = useState(false);
  const [preview, setPreview] = useState<MediaAsset | null>(null);
  const assets = (resource.data?.assets ?? []).filter((asset) =>
    acceptsMime(asset.mimeType, accept),
  );
  const selected =
    selection.folderId === folderId
      ? selection.ids.filter((id) => assets.some((asset) => asset.id === id))
      : [];
  const navigate = (id: string | null) => {
    setFolderId(id);
    setSearch("");
    setSelection({ folderId: id, ids: [] });
  };
  const toggle = (id: string) => {
    if (!selected.includes(id) && selected.length >= 100) {
      toast.error(d.selectionLimit);
      return;
    }
    setSelection({
      folderId,
      ids: selected.includes(id)
        ? selected.filter((value) => value !== id)
        : [...selected, id],
    });
  };
  const upload = async (file: File) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(d.tooLarge);
      return;
    }
    if (!MEDIA_ACCEPT.includes(file.type) || !acceptsMime(file.type, accept)) {
      toast.error(d.invalidUpload);
      return;
    }
    const body = new FormData();
    body.append("file", file);
    if (folderId) body.append("folderId", folderId);
    if (category === "MEDIA" || category === "EXPORT") {
      body.append("category", category);
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    setUploading(true);
    setProgress(null);
    try {
      await api.post<MediaAsset>("/admin/media/upload", body, {
        headers: { "Content-Type": undefined },
        onUploadProgress: ({ loaded, total }) => {
          if (total && total > 0) setProgress(Math.round(loaded * 100 / total));
        },
      });
      toast.success(d.uploaded);
      resource.reload();
    } catch (error) {
      toast.error(mediaError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
      setUploading(false);
      setProgress(null);
    }
  };
  const paste = async () => {
    if (!clipboard) return;
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      await api.post(`/admin/media/assets/${clipboard.mode}`, {
        assetIds: clipboard.ids,
        targetFolderId: folderId,
      });
      toast.success(c.saved);
      if (clipboard.mode === "move") setClipboard(null);
      setSelection({ folderId, ids: [] });
      resource.reload();
    } catch (error) {
      toast.error(mediaError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  const current = resource.data?.currentFolder;
  const folders = resource.data?.folders ?? [];
  const iconClass = "rounded-lg";
  return (
    <div className="space-y-4">
      {!onSelect ? (
        <p className="rounded-xl border border-info/20 bg-info-soft px-4 py-3 text-sm text-info">
          {d.cleanupNotice}
        </p>
      ) : null}
      {!onSelect && resource.data ? (
        <MediaStorageSummary summary={resource.data.storageSummary} />
      ) : null}
      <div className="space-y-3 rounded-xl border bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon-sm"
            className={iconClass}
            aria-label={d.up}
            disabled={busy || !folderId || resource.loading}
            onClick={() => navigate(current?.parentId ?? null)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <nav aria-label={d.breadcrumbs} className="min-w-0 flex-1">
            <ol className="flex flex-wrap items-center gap-1 text-sm">
              <li>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigate(null)}
                  disabled={busy}
                >
                  {d.root}
                </Button>
              </li>
              {resource.data?.breadcrumbs.map((crumb) => (
                <li key={crumb.id} className="flex min-w-0 items-center gap-1">
                  <span aria-hidden className="text-muted-foreground">
                    /
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    className="max-w-40 truncate"
                    aria-current={crumb.id === folderId ? "page" : undefined}
                    onClick={() => navigate(crumb.id)}
                  >
                    {crumb.name}
                  </Button>
                </li>
              ))}
            </ol>
          </nav>
          <ButtonLoading loading={resource.loading}
            variant="outline"
            size="icon-sm"
            aria-label={c.refresh}
            disabled={busy || resource.loading}
            onClick={resource.reload}
          >
            <RefreshCw aria-hidden />
          </ButtonLoading>
          {!onSelect ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setEditingFolder("new")}
            >
              <FolderPlus aria-hidden />
              {d.newFolder}
            </Button>
          ) : null}
          <Button
            disabled={busy || resource.loading}
            onClick={() => fileInput.current?.click()}
          >
            <Upload aria-hidden />
            {uploading ? d.uploading : d.upload}
          </Button>
          <input
            type="file"
            ref={fileInput}
            accept={(accept?.length
              ? MEDIA_ACCEPT.filter((mime) => acceptsMime(mime, accept))
              : MEDIA_ACCEPT
            ).join(",")}
            aria-label={d.upload}
            className="sr-only"
            tabIndex={-1}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={d.search}
            aria-label={d.search}
            className="min-w-40 flex-1"
          />
          <EnterpriseSelect
            aria-label={d.category}
            value={category}
            onValueChange={setCategory}
            className="min-w-40"
            options={[
              { value: "", label: d.allCategories },
              ...MEDIA_CATEGORIES.map((value) => ({
                value,
                label: d.categories[value],
              })),
            ]}
          />
          <div className="flex gap-1">
          <SegmentedControl
            size="sm"
            surface="muted"
            ariaLabel={d.list}
            value={view}
            onValueChange={(next) => setView(next as "list" | "grid")}
            options={[
              { value: "list", label: d.list, icon: <List aria-hidden="true" className="size-3.5" /> },
              { value: "grid", label: d.grid, icon: <Grid2X2 aria-hidden="true" className="size-3.5" /> },
            ]}
          />
          </div>
        </div>
        {!onSelect ? (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button
              variant="outline"
              size="sm"
              aria-label={d.selectAll}
              disabled={busy || !assets.length}
              onClick={() =>
                setSelection({
                  folderId,
                  ids:
                    selected.length === Math.min(100, assets.length)
                      ? []
                      : assets.slice(0, 100).map((asset) => asset.id),
                })
              }
            >
              <CheckSquare aria-hidden />
              {d.selectAll}
            </Button>
            <span className="text-xs text-muted-foreground">
              {d.selectedCount(selected.length)}
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !selected.length}
              onClick={() => {
                setClipboard({ ids: [...selected], mode: "move" });
                toast.success(d.clipboardCount(selected.length));
              }}
            >
              <Scissors aria-hidden />
              {d.cut}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !selected.length}
              onClick={() => {
                setClipboard({ ids: [...selected], mode: "copy" });
                toast.success(d.clipboardCount(selected.length));
              }}
            >
              <Copy aria-hidden />
              {d.copy}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !clipboard}
              title={
                clipboard ? d.clipboardCount(clipboard.ids.length) : undefined
              }
              onClick={() => void paste()}
            >
              <ClipboardPaste aria-hidden />
              {d.paste}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={
                busy ||
                !selected.length ||
                selected.some(
                  (id) => assets.find((asset) => asset.id === id)?.inUse,
                )
              }
              title={
                selected.some(
                  (id) => assets.find((asset) => asset.id === id)?.inUse,
                )
                  ? d.inUse
                  : undefined
              }
              onClick={() => setDeletingAssets(true)}
            >
              <Trash2 aria-hidden />
              {d.deleteSelected}
            </Button>
          </div>
        ) : null}
        {uploading ? <ProgressLoading value={progress} label={d.uploading} /> : (
          <p className="text-xs text-muted-foreground">{d.uploadHint}</p>
        )}
      </div>
      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        skeletonVariant={view === "grid" ? "cards" : "list"}
        error={resource.error}
        retry={resource.reload}
        empty={!folders.length && !assets.length}
      >
        <MediaContents
          folders={folders}
          assets={assets}
          view={view}
          selected={selected}
          busy={busy}
          onFolder={navigate}
          onToggle={toggle}
          onRename={setEditingFolder}
          onDeleteFolder={setDeletingFolder}
          onPreview={setPreview}
          onSelect={onSelect}
        />
      </EnterpriseState>
      {editingFolder ? (
        <FolderModal
          folder={editingFolder === "new" ? undefined : editingFolder}
          parentId={folderId}
          onClose={() => setEditingFolder(null)}
          onSaved={resource.reload}
        />
      ) : null}
      {preview ? (
        <MediaPreviewModal
          key={preview.id}
          asset={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
      <ConfirmActionDialog
        open={Boolean(deletingFolder)}
        onOpenChange={(open) => !open && setDeletingFolder(null)}
        title={d.deleteFolder}
        description={`${deletingFolder?.name ?? ""}. ${d.deleteFolderHint}`}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          if (!deletingFolder) return;
          try {
            await api.delete(`/admin/media/folders/${deletingFolder.id}`);
            toast.success(c.deleted);
            resource.reload();
          } catch (error) {
            toast.error(mediaError(error, t));
            throw error;
          }
        }}
      />
      <ConfirmActionDialog
        open={deletingAssets}
        onOpenChange={setDeletingAssets}
        title={d.deleteAssets}
        description={`${d.selectedCount(selected.length)}. ${d.deleteAssetsHint}`}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          if (busyLock.current) return;
          busyLock.current = true;
          setBusy(true);
          try {
            const results = await Promise.allSettled(
              selected.map((id) => api.delete(`/admin/media/assets/${id}`)),
            );
            const failed = results.filter(
              (result) => result.status === "rejected",
            ).length;
            const message = d.deletionResult(results.length - failed, failed);
            if (failed) toast.error(message);
            else toast.success(message);
            setSelection({ folderId, ids: [] });
            resource.reload();
          } finally {
            busyLock.current = false;
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
