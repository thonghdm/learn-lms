"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Eye,
  ImagePlus,
  Plus,
  Redo2,
  Save,
  Sparkles,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { CompactMediaPicker } from "@/components/admin/settings/CompactMediaPicker";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import { useCertificateHistory } from "@/hooks/useCertificateHistory";
import {
  CERTIFICATE_FIELDS,
  clamp,
  createElement,
  duplicateElement,
  normalizeLayout,
  patchElement,
  starterLayout,
  STARTER_TYPES,
  type CertificateBorder,
  type CertificateElement,
  type CertificateField,
  type StarterType,
} from "@/lib/certificate-layout";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { enterpriseError } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { CertificateTemplate } from "@/types/admin-settings";
import { CertificateCanvas } from "./CertificateCanvas";
import { CertificateInspector } from "./CertificateInspector";
import { CertificateLayers } from "./CertificateLayers";
import { CertificatePreviewModal } from "./CertificatePreviewModal";

export function CertificateStudio({
  template,
  onClose,
  onSaved,
}: {
  template?: CertificateTemplate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const [initial] = useState(() =>
    normalizeLayout(
      {
        ...template?.configJson,
        backgroundUrl: template?.backgroundUrl ?? null,
      },
      starterLayout("classic", d.starterCopy),
    ),
  );
  const { layout, preview, commit, undo, redo, canUndo, canRedo } =
    useCertificateHistory(initial);
  const [name, setName] = useState(template?.nameI18n.vi ?? "");
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify({ name: template?.nameI18n.vi ?? "", layout: initial }),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = layout.elements.find((item) => item.id === selectedId);
  const savingLock = useRef(false);
  const [saving, setSaving] = useState(false);
  const [customValidity, setCustomValidity] = useState(
    Boolean(
      initial.validityMonths &&
      ![6, 12, 24, 36].includes(initial.validityMonths),
    ),
  );
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<"new" | "replace" | null>(
    null,
  );
  const [preset, setPreset] = useState<StarterType | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const clipboard = useRef<CertificateElement | null>(null);
  const dirty = baseline !== JSON.stringify({ name, layout });
  const add = (element: CertificateElement) => {
    if (layout.elements.length >= 100) {
      toast.error(d.maxElements);
      return;
    }
    commit({ ...layout, elements: [...layout.elements, element] });
    setSelectedId(element.id);
  };
  const update = (patch: Partial<CertificateElement>) => {
    if (!selected || selected.locked) return;
    const next = { ...selected, ...patch };
    next.x = clamp(next.x, 0, 100 - next.width);
    next.y = clamp(next.y, 0, 100 - next.height);
    commit(patchElement(layout, selected.id, next));
  };
  const elementAction = (
    action: "centerX" | "centerY" | "front" | "back" | "duplicate",
  ) => {
    if (!selected || selected.locked) return;
    if (action === "centerX") update({ x: (100 - selected.width) / 2 });
    else if (action === "centerY") update({ y: (100 - selected.height) / 2 });
    else if (action === "duplicate") add(duplicateElement(selected));
    else {
      const others = layout.elements.filter((item) => item.id !== selected.id);
      commit({
        ...layout,
        elements:
          action === "front" ? [...others, selected] : [selected, ...others],
      });
    }
  };
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        saving ||
        backgroundOpen ||
        previewOpen ||
        mediaTarget ||
        preset ||
        leaveOpen ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            "input, textarea, select, [contenteditable=true], [role=dialog]",
          ))
      )
        return;
      const modifier = event.ctrlKey || event.metaKey,
        key = event.key.toLowerCase();
      if (modifier && key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (modifier && key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (modifier && key === "c" && selected) {
        event.preventDefault();
        clipboard.current = { ...selected };
        return;
      }
      if (
        modifier &&
        key === "v" &&
        clipboard.current &&
        layout.elements.length < 100
      ) {
        event.preventDefault();
        const element = duplicateElement(clipboard.current);
        commit({ ...layout, elements: [...layout.elements, element] });
        clipboard.current = element;
        setSelectedId(element.id);
        return;
      }
      if (!selected || selected.locked) return;
      if (["Delete", "Backspace"].includes(event.key)) {
        event.preventDefault();
        commit({
          ...layout,
          elements: layout.elements.filter((item) => item.id !== selected.id),
        });
        setSelectedId(null);
        return;
      }
      const directions: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const direction = directions[event.key];
      if (direction) {
        event.preventDefault();
        const step = event.shiftKey ? 1.5 : 0.25;
        commit(
          patchElement(layout, selected.id, {
            x: clamp(selected.x + direction[0] * step, 0, 100 - selected.width),
            y: clamp(
              selected.y + direction[1] * step,
              0,
              100 - selected.height,
            ),
          }),
        );
      }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [
    layout,
    selected,
    commit,
    undo,
    redo,
    saving,
    backgroundOpen,
    previewOpen,
    mediaTarget,
    preset,
    leaveOpen,
  ]);
  const save = async () => {
    if (savingLock.current) return;
    if (!name.trim()) {
      toast.error(t.common.admin.nameRequired);
      return;
    }
    const { backgroundUrl, ...configJson } = layout;
    if (
      backgroundUrl &&
      (typeof backgroundUrl !== "string" ||
        !IMAGE_URL_REGEX.test(backgroundUrl))
    ) {
      toast.error(t.courses.modal.validation.imageUrlInvalid);
      return;
    }
    savingLock.current = true;
    setSaving(true);
    try {
      const payload = {
        nameI18n: { ...template?.nameI18n, vi: name.trim() },
        backgroundUrl: backgroundUrl || null,
        configJson,
      };
      if (template)
        await api.patch(
          `/admin/certificates/templates/${template.id}`,
          payload,
        );
      else await api.post("/admin/certificates/templates", payload);
      setName(name.trim());
      setBaseline(JSON.stringify({ name: name.trim(), layout }));
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  };
  const applyStarter = (type: StarterType) => {
    const next = starterLayout(type, d.starterCopy);
    commit({ ...layout, ...next, validityMonths: layout.validityMonths });
    setSelectedId(null);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border bg-card p-4">
        <div className="min-w-0 flex-1 space-y-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={saving}
            onClick={() => (dirty ? setLeaveOpen(true) : onClose())}
          >
            <ArrowLeft aria-hidden />
            {d.back}
          </Button>
          <div className="grid items-end gap-3 sm:grid-cols-2">
            <TextField
              id="certificate-name"
              label={d.nameVi}
              value={name}
              maxLength={200}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="space-y-2">
              <EnterpriseSelect
                label={d.validity}
                value={
                  customValidity ? "custom" : String(layout.validityMonths ?? 0)
                }
                onValueChange={(value) => {
                  if (value === "custom") {
                    setCustomValidity(true);
                    commit({
                      ...layout,
                      validityMonths: layout.validityMonths ?? 1,
                    });
                  } else {
                    setCustomValidity(false);
                    commit({
                      ...layout,
                      validityMonths: Number(value) || null,
                    });
                  }
                }}
                options={[
                  { value: "0", label: d.noExpiry },
                  ...[6, 12, 24, 36].map((value) => ({
                    value: String(value),
                    label: d.months(value),
                  })),
                  { value: "custom", label: d.customMonths },
                ]}
                disabled={saving}
              />
              {customValidity ? (
                <Input
                  type="number"
                  aria-label={d.customMonths}
                  min={1}
                  max={1200}
                  disabled={saving}
                  value={layout.validityMonths ?? 1}
                  onChange={(event) =>
                    commit({
                      ...layout,
                      validityMonths: clamp(
                        Number(event.target.value) || 1,
                        1,
                        1200,
                      ),
                    })
                  }
                />
              ) : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? <Badge variant="warning">{d.dirty}</Badge> : null}
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={d.undo}
            title={d.undo}
            disabled={!canUndo || saving}
            onClick={undo}
          >
            <Undo2 aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={d.redo}
            title={d.redo}
            disabled={!canRedo || saving}
            onClick={redo}
          >
            <Redo2 aria-hidden />
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => setBackgroundOpen(true)}
          >
            <ImagePlus aria-hidden />
            {d.background}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye aria-hidden className="size-4" />
            {d.printPreview}
          </Button>
          <ButtonLoading
            type="button"
            disabled={saving || !dirty}
            loading={saving} loadingText={t.common.admin.saving}
            onClick={() => void save()}
          >
            <Save aria-hidden />
            {d.saveLayout}
          </ButtonLoading>
        </div>
      </div>
      <fieldset disabled={saving} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Sparkles aria-hidden className="size-3.5 text-primary" />
            {d.starters}
          </span>
          {STARTER_TYPES.map((type) => {
            const tone =
              type === "classic"
                ? "border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                : type === "modern"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300"
                  : "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300";
            return (
              <Button
                key={type}
                type="button"
                variant="outline"
                size="xs"
                className={`rounded-full font-medium shadow-none ${tone}`}
                onClick={() =>
                  layout.elements.length ? setPreset(type) : applyStarter(type)
                }
              >
                {d.starterNames[type]}
              </Button>
            );
          })}
        </div>
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-3 rounded-xl border bg-card p-3.5">
            <div className="flex flex-wrap items-center gap-2 border-b pb-3">
              <EnterpriseSelect
                aria-label={d.addField}
                placeholder={d.addField}
                className="w-52"
                disabled={saving}
                value=""
                onValueChange={(field) =>
                  add(
                    createElement("field", {
                      field: field as CertificateField,
                    }),
                  )
                }
                options={CERTIFICATE_FIELDS.map((value) => ({
                  value,
                  label: `{${d.fieldNames[value]}}`,
                }))}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => add(createElement("text", { text: d.newText }))}
              >
                <Plus aria-hidden className="size-3.5" />
                {d.addText}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => setMediaTarget("new")}
              >
                <ImagePlus aria-hidden className="size-3.5" />
                {d.addImage}
              </Button>
            </div>
            <CertificateCanvas
              layout={layout}
              values={d.sampleValues}
              selectedId={selectedId}
              select={setSelectedId}
              preview={preview}
              commit={commit}
            />
          </div>
          <aside className="min-w-0 space-y-4">
            <CertificateInspector
              element={selected}
              patch={update}
              pickImage={() => setMediaTarget("replace")}
              action={elementAction}
            />
            <CertificateLayers
              layout={layout}
              selectedId={selectedId}
              select={setSelectedId}
              commit={commit}
            />
          </aside>
        </div>
      </fieldset>
      <MediaPickerModal
        open={mediaTarget !== null}
        onClose={() => setMediaTarget(null)}
        accept={["image/*"]}
        onSelect={(asset) => {
          if (mediaTarget === "replace") update({ url: asset.url });
          else
            add(
              createElement("image", { url: asset.url, width: 20, height: 20 }),
            );
          setMediaTarget(null);
        }}
      />
      <Dialog open={backgroundOpen} onOpenChange={setBackgroundOpen}>
        <DialogContent
          closeLabel={t.common.admin.close}
          className="admin-console-theme"
        >
          <DialogHeader>
            <DialogTitle>{d.background}</DialogTitle>
            <DialogDescription>{d.backgroundHint}</DialogDescription>
          </DialogHeader>
          <CompactMediaPicker
            id="certificate-background"
            label={d.background}
            value={
              typeof layout.backgroundUrl === "string"
                ? layout.backgroundUrl
                : ""
            }
            onChange={(backgroundUrl) =>
              commit({ ...layout, backgroundUrl: backgroundUrl || null })
            }
            disabled={saving}
          />
          {!layout.backgroundUrl ? (
            <EnterpriseSelect
              label={d.border}
              disabled={saving}
              value={layout.border}
              onValueChange={(border) =>
                commit({ ...layout, border: border as CertificateBorder })
              }
              options={(["none", "classic", "modern"] as const).map((value) => ({
                value,
                label: d.borderNames[value],
              }))}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      {previewOpen ? (
        <CertificatePreviewModal
          layout={layout}
          backgroundUrl={
            typeof layout.backgroundUrl === "string"
              ? layout.backgroundUrl
              : null
          }
          values={{
            ...d.sampleValues,
            expiryDate: layout.validityMonths
              ? d.sampleValues.expiryDate
              : d.noExpiry,
          }}
          onClose={() => setPreviewOpen(false)}
        />
      ) : null}
      <ConfirmActionDialog
        open={preset !== null}
        onOpenChange={(open) => {
          if (!open) setPreset(null);
        }}
        title={d.replaceTitle}
        description={d.replaceHint}
        confirmLabel={t.common.admin.confirm}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (preset) applyStarter(preset);
        }}
      />
      <ConfirmActionDialog
        open={leaveOpen}
        onOpenChange={setLeaveOpen}
        title={d.leaveTitle}
        description={d.leaveHint}
        confirmLabel={t.common.admin.confirm}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => onClose()}
      />
    </div>
  );
}
